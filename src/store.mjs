import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { DATABASE_VERSION, SCHEMA_VERSION, canonicalAgentName, lineAmount, lineQuantity, lineUnitPrice, quoteCode, totals, validateQuote } from './domain.mjs';

export class QuoteStore {
  constructor(path) {
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    const version = this.db.pragma('user_version', { simple: true });
    if (version > DATABASE_VERSION) throw new Error('数据库版本比当前应用新，请升级应用');
    if (version === 0) {
      this.db.exec(`CREATE TABLE quotes (
        id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
        operator TEXT NOT NULL DEFAULT '',
        quote_date TEXT NOT NULL, mode TEXT NOT NULL, origin TEXT NOT NULL,
        destination TEXT NOT NULL, valid_until TEXT NOT NULL, notes TEXT NOT NULL,
        currency TEXT NOT NULL, outcome TEXT, rate TEXT NOT NULL, rate_date TEXT NOT NULL,
        rate_source TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE lines (
        id TEXT PRIMARY KEY, quote_id TEXT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
        side TEXT NOT NULL, position INTEGER NOT NULL, category TEXT NOT NULL,
        currency TEXT NOT NULL, amount TEXT NOT NULL,
        quantity TEXT NOT NULL, unit_price TEXT NOT NULL
      );
      CREATE INDEX lines_quote ON lines(quote_id);
      PRAGMA user_version = 4;`);
    } else if (version === 1) {
      const backupPath = `${path}.before-code-migration-v1.sqlite`;
      if (path !== ':memory:' && !existsSync(backupPath)) this.db.prepare('VACUUM INTO ?').run(backupPath);
      this.db.transaction(() => {
        const rows = this.db.prepare('SELECT id, code, quote_date FROM quotes ORDER BY quote_date, created_at, id').all();
        const codes = new Set(rows.map(row => row.code));
        const update = this.db.prepare('UPDATE quotes SET code = ? WHERE id = ?');
        for (const row of rows) {
          if (/^\d{10,}$/.test(row.code)) continue;
          const code = quoteCode({ quoteDate: row.quote_date }, [...codes]);
          update.run(code, row.id);
          codes.delete(row.code);
          codes.add(code);
        }
        this.db.pragma('user_version = 2');
      })();
    }
    if (version === 1 || version === 2) {
      this.db.transaction(() => {
        this.db.exec("ALTER TABLE quotes ADD COLUMN operator TEXT NOT NULL DEFAULT ''");
        this.db.pragma('user_version = 3');
      })();
    }
    if (version > 0 && version < 4) {
      this.db.transaction(() => {
        this.db.exec("ALTER TABLE lines ADD COLUMN quantity TEXT NOT NULL DEFAULT '1'; ALTER TABLE lines ADD COLUMN unit_price TEXT NOT NULL DEFAULT '0'; UPDATE lines SET unit_price = amount");
        this.db.pragma('user_version = 4');
      })();
    }
    this.db.exec('CREATE TABLE IF NOT EXISTS retired_quote_codes (code TEXT PRIMARY KEY)');
  }

  close() { this.db.close(); }

  list() {
    return this.db.prepare('SELECT id FROM quotes ORDER BY quote_date DESC, created_at DESC').all().map(row => this.get(row.id));
  }

  get(id) {
    const q = this.db.prepare('SELECT * FROM quotes WHERE id = ?').get(id);
    if (!q) return null;
    const lines = this.db.prepare('SELECT id, side, category, currency, amount, quantity, unit_price AS unitPrice FROM lines WHERE quote_id = ? ORDER BY position').all(id);
    return { id: q.id, code: q.code, name: q.name, operator: q.operator, quoteDate: q.quote_date, mode: q.mode,
      origin: q.origin, destination: q.destination, validUntil: q.valid_until,
      notes: q.notes, currency: q.currency, outcome: q.outcome,
      rate: { usdCad: q.rate, date: q.rate_date, source: q.rate_source },
      costs: lines.filter(line => line.side === 'costs').map(({ side, ...line }) => line),
      prices: lines.filter(line => line.side === 'prices').map(({ side, ...line }) => line) };
  }

  save(input) {
    validateQuote(input);
    return this.db.transaction(() => {
      const current = input.id ? this.get(input.id) : null;
      if (input.id && !current) throw new Error('要编辑的报价不存在');
      const id = current?.id ?? randomUUID();
      const code = current?.code ?? quoteCode(input, this.db.prepare('SELECT code FROM quotes UNION SELECT code FROM retired_quote_codes').all().map(x => x.code));
      const name = canonicalAgentName(input.name, this.db.prepare('SELECT name FROM quotes ORDER BY quote_date DESC, created_at DESC, id').all().map(row => row.name));
      const now = new Date().toISOString();
      this.db.prepare(`INSERT INTO quotes (id, code, name, operator, quote_date, mode, origin, destination, valid_until, notes, currency, outcome, rate, rate_date, rate_source, created_at, updated_at)
        VALUES (@id, @code, @name, @operator, @quoteDate, @mode, @origin, @destination, @validUntil, @notes, @currency, @outcome, @rate, @rateDate, @rateSource, @createdAt, @updatedAt)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name, operator=excluded.operator, quote_date=excluded.quote_date, mode=excluded.mode, origin=excluded.origin,
        destination=excluded.destination, valid_until=excluded.valid_until, notes=excluded.notes, currency=excluded.currency,
        outcome=excluded.outcome, rate=excluded.rate, rate_date=excluded.rate_date, rate_source=excluded.rate_source, updated_at=excluded.updated_at`).run({
        id, code, name, operator: input.operator || '', quoteDate: input.quoteDate, mode: input.mode,
        origin: input.origin.trim(), destination: input.destination.trim(), validUntil: input.validUntil || '',
        notes: input.notes || '', currency: input.currency, outcome: input.outcome ?? null,
        rate: String(input.rate.usdCad), rateDate: input.rate.date, rateSource: input.rate.source,
        createdAt: now, updatedAt: now,
      });
      this.db.prepare('DELETE FROM lines WHERE quote_id = ?').run(id);
      const insert = this.db.prepare('INSERT INTO lines (id, quote_id, side, position, category, currency, amount, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const side of ['costs', 'prices']) input[side].forEach((line, position) =>
        insert.run(randomUUID(), id, side, position, line.category.trim(), line.currency, lineAmount(line), String(lineQuantity(line)), String(lineUnitPrice(line))));
      return this.get(id);
    })();
  }

  setOutcome(id, outcome) {
    if (![null, 'won', 'lost'].includes(outcome)) throw new Error('成交结果无效');
    const result = this.db.prepare('UPDATE quotes SET outcome = ?, updated_at = ? WHERE id = ?').run(outcome, new Date().toISOString(), id);
    if (!result.changes) throw new Error('报价不存在');
    return this.get(id);
  }

  delete(id) {
    const quote = this.get(id);
    if (!quote) return false;
    this.db.transaction(() => {
      this.db.prepare('INSERT OR IGNORE INTO retired_quote_codes (code) VALUES (?)').run(quote.code);
      this.db.prepare('DELETE FROM quotes WHERE id = ?').run(id);
    })();
    return true;
  }

  exportBackup() { return { format: 'freight-quotes-backup', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), quotes: this.list() }; }

  validateBackup(data) {
    if (!data || data.format !== 'freight-quotes-backup' || ![1, SCHEMA_VERSION].includes(data.version) || !Array.isArray(data.quotes)) throw new Error('备份格式或版本不受支持');
    const codes = new Set(), ids = new Set();
    for (const q of data.quotes) {
      validateQuote(q);
      if (!q.id || !q.code || ids.has(q.id) || codes.has(q.code)) throw new Error('备份中存在无效或重复的报价编号');
      ids.add(q.id); codes.add(q.code);
      totals(q);
    }
  }

  restoreBackup(data) {
    this.validateBackup(data);
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM quotes').run();
      const codes = new Set(data.quotes.map(q => q.code));
      for (const q of [...data.quotes].reverse()) {
        const code = /^\d{10,}$/.test(q.code)
          ? q.code : quoteCode(q, [...codes]);
        codes.delete(q.code);
        codes.add(code);
        const now = new Date().toISOString();
        this.db.prepare(`INSERT INTO quotes (id, code, name, operator, quote_date, mode, origin, destination, valid_until, notes, currency, outcome, rate, rate_date, rate_source, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          q.id, code, q.name, q.operator || '', q.quoteDate, q.mode, q.origin, q.destination,
          q.validUntil || '', q.notes || '', q.currency, q.outcome ?? null,
          String(q.rate.usdCad), q.rate.date, q.rate.source, now, now);
        const insert = this.db.prepare('INSERT INTO lines (id, quote_id, side, position, category, currency, amount, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        for (const side of ['costs', 'prices']) q[side].forEach((line, position) =>
          insert.run(randomUUID(), q.id, side, position, line.category, line.currency, lineAmount(line), String(lineQuantity(line)), String(lineUnitPrice(line))));
      }
    })();
    return data.quotes.length;
  }
}
