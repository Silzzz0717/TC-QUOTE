import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QuoteStore } from '../src/store.mjs';
import { quoteCode, totals } from '../src/domain.mjs';
import { fetchUsdCad } from '../src/rate.mjs';

const quote = (name = 'Sea Express') => ({ name, quoteDate: '2026-12-01', mode: '海运', origin: 'YVR', destination: 'GRU', validUntil: '', notes: '', currency: 'USD', outcome: null,
  rate: { usdCad: '1.38', date: '2026-12-01', source: '手动' },
  costs: [{ category: '运费', currency: 'CAD', amount: '138.00' }],
  prices: [{ category: '运费', currency: 'USD', amount: '200.00' }] });

test('编号按报价日期递增、编辑固定编号与重启持久化', () => {
  const dir = mkdtempSync(join(tmpdir(), 'freight-test-'));
  const path = join(dir, 'data.sqlite');
  try {
    let db = new QuoteStore(path);
    const first = db.save({ ...quote(), operator: 'Aaron' });
    const second = db.save(quote());
    assert.equal(first.code, '2026120101');
    assert.equal(second.code, '2026120102');
    assert.equal(db.save(quote('Other')).code, '2026120103');
    assert.equal(db.save({ ...quote(), quoteDate: '2026-12-02' }).code, '2026120201');
    assert.equal(db.save({ ...first, name: 'New Agent', operator: 'Cole' }).code, first.code);
    db.setOutcome(first.id, 'won');
    db.close();
    db = new QuoteStore(path);
    assert.equal(db.get(first.id).name, 'New Agent');
    assert.equal(db.get(first.id).operator, 'Cole');
    assert.equal(db.get(first.id).outcome, 'won');
    assert.equal(db.list().length, 4);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('十进制换算、舍入、零售价及汇率快照', () => {
  const q = quote();
  assert.deepEqual(totals(q), { cost: '100.00', price: '200.00', profit: '100.00', margin: '50.0' });
  const p = { ...q, costs: [{ category: '费', currency: 'USD', amount: '0.01' }], prices: [{ category: '费', currency: 'CAD', amount: '0.00' }], currency: 'CAD' };
  assert.deepEqual(totals(p), { cost: '0.01', price: '0.00', profit: '-0.01', margin: null });
  assert.throws(() => totals({ ...q, rate: { ...q.rate, usdCad: '0' } }), /汇率/);
  assert.throws(() => totals({ ...q, quoteDate: '2026-02-31' }), /日期/);
  assert.throws(() => totals({ ...q, prices: [{ category: '费', currency: 'CAD', amount: '1.00' }] }), /费用币种/);
  assert.throws(() => totals({ ...q, operator: 'Unknown' }), /操作/);
  assert.equal(quoteCode(q, []), '2026120101');
  assert.equal(quoteCode(q, ['2026120102', '2026120101', '20261201_old']), '2026120103');
  assert.equal(quoteCode(q, ['2026120199']), '20261201100');
});

test('旧数据库编号按创建顺序升级，后续编号接着递增', () => {
  const dir = mkdtempSync(join(tmpdir(), 'freight-migrate-'));
  const path = join(dir, 'data.sqlite');
  try {
    let db = new QuoteStore(path);
    const first = db.save(quote());
    const second = db.save(quote('Other'));
    db.db.prepare('UPDATE quotes SET code = ? WHERE id = ?').run('20261201_Sea Express_YVR_GRU', first.id);
    db.db.prepare('UPDATE quotes SET code = ? WHERE id = ?').run('20261201_Other_YVR_GRU', second.id);
    db.db.prepare('UPDATE quotes SET created_at = ? WHERE id = ?').run('2026-12-01T01:00:00Z', first.id);
    db.db.prepare('UPDATE quotes SET created_at = ? WHERE id = ?').run('2026-12-01T02:00:00Z', second.id);
    db.db.exec('ALTER TABLE quotes DROP COLUMN operator');
    db.db.pragma('user_version = 1');
    db.close();
    db = new QuoteStore(path);
    assert.ok(existsSync(`${path}.before-code-migration-v1.sqlite`));
    assert.equal(db.get(first.id).code, '2026120101');
    assert.equal(db.get(first.id).operator, '');
    assert.equal(db.get(second.id).code, '2026120102');
    assert.equal(db.save(quote()).code, '2026120103');
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('旧版数据库升级后可保存操作人员，原报价保持可读', () => {
  const dir = mkdtempSync(join(tmpdir(), 'freight-operator-migrate-'));
  const path = join(dir, 'data.sqlite');
  try {
    let db = new QuoteStore(path);
    const saved = db.save(quote());
    db.db.exec('ALTER TABLE quotes DROP COLUMN operator');
    db.db.pragma('user_version = 2');
    db.close();
    db = new QuoteStore(path);
    assert.equal(db.db.pragma('user_version', { simple: true }), 3);
    assert.equal(db.get(saved.id).operator, '');
    assert.equal(db.save({ ...db.get(saved.id), operator: 'Aaron' }).operator, 'Aaron');
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('备份恢复保留编号、汇率和成交结果，并拒绝坏数据', () => {
  const dir = mkdtempSync(join(tmpdir(), 'freight-backup-'));
  try {
    const db = new QuoteStore(join(dir, 'data.sqlite'));
    const saved = db.save({ ...quote(), operator: 'Cole' });
    db.setOutcome(saved.id, 'lost');
    const backup = db.exportBackup();
    db.save(quote('Other'));
    assert.equal(db.restoreBackup(backup), 1);
    assert.equal(db.list().length, 1);
    assert.equal(db.get(saved.id).rate.usdCad, '1.38');
    assert.equal(db.get(saved.id).operator, 'Cole');
    assert.equal(db.get(saved.id).outcome, 'lost');
    const oldBackup = { ...backup, quotes: backup.quotes.map(q => ({ ...q, code: '20261201_Sea Express_YVR_GRU' })) };
    assert.equal(db.restoreBackup(oldBackup), 1);
    assert.equal(db.get(saved.id).code, '2026120101');
    const legacyBackup = { ...backup, quotes: backup.quotes.map(({ operator, ...q }) => q) };
    assert.equal(db.restoreBackup(legacyBackup), 1);
    assert.equal(db.get(saved.id).operator, '');
    assert.throws(() => db.restoreBackup({ ...backup, version: 999 }), /版本/);
    assert.equal(db.list().length, 1);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('央行汇率解析', async () => {
  const rate = await fetchUsdCad(async () => ({ ok: true, json: async () => ({ observations: [{ d: '2026-12-01', FXUSDCAD: { v: '1.3812' } }] }) }));
  assert.deepEqual(rate, { usdCad: '1.3812', date: '2026-12-01', source: 'Valet' });
});
