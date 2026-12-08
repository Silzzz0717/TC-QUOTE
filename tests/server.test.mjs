import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createServer, publicOriginFromEnv } from '../server/app.mjs';
import { savePdfWithDialog } from '../server/save-pdf.mjs';

const host = { host: '127.0.0.1:8787', origin: 'http://127.0.0.1:8787' };
const quote = { name: 'Test Agent', operator: 'Aaron', quoteDate: '2026-12-01', mode: '海运', origin: 'YVR', destination: 'LAX', validUntil: '', notes: '', currency: 'USD', outcome: null,
  rate: { usdCad: '1.38', date: '2026-12-01', source: '手动' },
  costs: [{ category: '运费', currency: 'CAD', amount: '138.00' }], prices: [{ category: '运费', currency: 'USD', amount: '200.00' }] };

test('Render 公开网址覆盖错误的手动地址', () => {
  assert.equal(publicOriginFromEnv({ RENDER_EXTERNAL_URL: 'https://tc-quote-80yz.onrender.com', QUOTE_STUDIO_PUBLIC_ORIGIN: 'https://tc-quote.onrender.com' }), 'https://tc-quote-80yz.onrender.com');
  assert.equal(publicOriginFromEnv({ QUOTE_STUDIO_PUBLIC_ORIGIN: 'https://example.com' }), 'https://example.com');
});

test('本机网页 API 保存、重启、筛选数据源及备份恢复', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'quote-web-'));
  const suggestedNames = [];
  const options = { dataDir, distDir: join(process.cwd(), 'dist/web'), rateFetcher: async () => ({ usdCad: '1.40', date: '2026-12-01', source: 'Valet' }), pdfSaver: (pdf, savedQuote) => savePdfWithDialog(pdf, savedQuote, async name => { suggestedNames.push(name); return join(dataDir, 'Custom Quote'); }) };
  let app;
  const call = (method, url, payload, headers = host) => app.inject({ method, url, headers, payload });
  try {
    app = await createServer(options);
    assert.equal((await call('GET', '/')).statusCode, 200);
    assert.match((await call('GET', '/')).body, /TC International Logistics/);
    const logoFile = readdirSync(join(options.distDir, 'assets')).find(name => /^tc-international-logo-.*\.png$/.test(name));
    assert.ok(logoFile, '构建产物包含公司 logo');
    assert.equal((await call('GET', `/assets/${logoFile}`)).statusCode, 200);
    assert.equal((await call('GET', '/api/rate')).json().usdCad, '1.40');
    assert.equal((await call('POST', '/api/quotes', { ...quote, name: '' })).statusCode, 400);
    const saved = (await call('POST', '/api/quotes', quote)).json();
    assert.equal(saved.code, '2026120101');
    assert.equal(saved.operator, 'Aaron');
    const pdf = await call('GET', `/api/quotes/${saved.id}/pdf`);
    assert.equal(pdf.statusCode, 200);
    assert.match(pdf.headers['content-type'], /application\/pdf/);
    assert.match(pdf.headers['content-disposition'], /attachment; filename="2026120101.pdf"/);
    assert.match(pdf.headers['content-disposition'], /filename\*=UTF-8''2026120101_Test%20Agent_YVR-LAX\.pdf/);
    assert.equal(pdf.rawPayload.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.rawPayload.length > 1000);
    assert.ok(pdf.rawPayload.includes(Buffer.from('NotoSansSC')), 'PDF 使用仓库自带的跨平台中文字体');
    const savedPdf = (await call('POST', `/api/quotes/${saved.id}/pdf/save`)).json();
    assert.deepEqual(savedPdf, { saved: true, path: join(dataDir, 'Custom Quote.pdf') });
    assert.equal(suggestedNames.at(-1), '2026120101_Test Agent_YVR-LAX.pdf');
    assert.equal(readFileSync(savedPdf.path).subarray(0, 5).toString(), '%PDF-');
    assert.equal((await call('POST', '/api/quotes/missing/pdf/save')).statusCode, 404);
    assert.equal((await call('GET', '/api/quotes/missing/pdf')).statusCode, 404);
    assert.equal((await call('POST', '/api/quotes', quote)).json().code, '2026120102');
    assert.equal((await call('PATCH', `/api/quotes/${saved.id}/outcome`, {})).statusCode, 400);
    assert.equal((await call('PATCH', `/api/quotes/${saved.id}/outcome`, { outcome: 'won' })).json().outcome, 'won');
    assert.equal((await call('POST', '/api/quotes', { ...saved, name: 'Renamed' })).json().code, saved.code);
    assert.equal((await call('GET', '/api/quotes', undefined, { host: 'evil.example' })).statusCode, 403);
    assert.equal((await call('POST', '/api/quotes', quote, { ...host, origin: 'http://evil.example' })).statusCode, 403);
    const backup = (await call('GET', '/api/backup')).json();
    assert.equal(backup.quotes.length, 2);
    assert.equal((await call('POST', '/api/backup/restore', { ...backup, version: 999 })).statusCode, 400);
    assert.equal((await call('POST', '/api/backup/restore', backup)).json().count, 2);
    await app.close();
    app = await createServer(options);
    const restored = (await call('GET', '/api/quotes')).json();
    assert.equal(restored.length, 2);
    assert.equal(restored.find(q => q.id === saved.id).name, 'Renamed');
    assert.equal(restored.find(q => q.id === saved.id).rate.usdCad, '1.38');
    assert.equal(restored.find(q => q.id === saved.id).operator, 'Aaron');
    const oldQuotePdf = (await call('POST', `/api/quotes/${saved.id}/pdf/save`)).json();
    assert.equal(oldQuotePdf.saved, true);
    assert.equal(suggestedNames.at(-1), '2026120101_Renamed_YVR-LAX.pdf');
    assert.equal(readFileSync(oldQuotePdf.path).subarray(0, 5).toString(), '%PDF-');
  } finally { await app?.close(); rmSync(dataDir, { recursive: true, force: true }); }
});

test('公网模式要求 HTTPS 和强密码，保护网页与 API，并在持久目录共享报价', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'quote-public-'));
  const origin = 'https://tc-quote.onrender.com';
  const options = { dataDir, distDir: join(process.cwd(), 'dist/web'), publicOrigin: origin, accessPassword: 'correct-horse-battery-staple' };
  const headers = { host: 'tc-quote.onrender.com', origin, authorization: `Basic ${Buffer.from('tcintlog:correct-horse-battery-staple').toString('base64')}` };
  let app;
  try {
    await assert.rejects(createServer({ ...options, accessPassword: 'short' }), /至少 16 个字符/);
    await assert.rejects(createServer({ ...options, publicOrigin: 'http://tc-quote.onrender.com' }), /HTTPS/);
    app = await createServer(options);
    assert.equal((await app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
    const unauthenticated = await app.inject({ method: 'GET', url: '/', headers: { host: headers.host } });
    assert.equal(unauthenticated.statusCode, 401);
    assert.match(unauthenticated.headers['www-authenticate'], /Basic/);
    assert.equal((await app.inject({ method: 'GET', url: '/api/quotes', headers: { ...headers, authorization: `Basic ${Buffer.from('team:correct-horse-battery-staple').toString('base64')}` } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/quotes', headers: { ...headers, authorization: 'Basic dGVhbTp3cm9uZw==' } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/quotes', headers: { ...headers, host: 'evil.example' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: '/api/quotes', headers: { ...headers, origin: 'https://evil.example' }, payload: quote })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: '/api/quotes', headers: { host: headers.host, authorization: headers.authorization }, payload: quote })).statusCode, 403);
    assert.equal((await app.inject({ method: 'GET', url: '/', headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/', headers })).headers['cache-control'], 'no-store');
    const saved = (await app.inject({ method: 'POST', url: '/api/quotes', headers, payload: quote })).json();
    assert.equal(saved.code, '2026120101');
    assert.equal((await app.inject({ method: 'GET', url: `/api/quotes/${saved.id}/pdf`, headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: `/api/quotes/${saved.id}/pdf/save`, headers })).statusCode, 404);
    await app.close();
    app = await createServer(options);
    assert.equal((await app.inject({ method: 'GET', url: '/api/quotes', headers })).json()[0].id, saved.id);
  } finally { await app?.close(); rmSync(dataDir, { recursive: true, force: true }); }
});

test('API 保存数量与单价，忽略客户端传入的错误总金额', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'quote-quantity-'));
  const app = await createServer({ dataDir, distDir: join(process.cwd(), 'dist/web') });
  try {
    const payload = { ...quote, costs: [{ category: '运费', currency: 'CAD', quantity: '2', unitPrice: '138.00', amount: '1.00' }], prices: [{ category: '运费', currency: 'USD', quantity: '3', unitPrice: '200.00', amount: '1.00' }] };
    const saved = (await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload })).json();
    assert.equal(saved.costs[0].amount, '276.00');
    assert.equal(saved.prices[0].amount, '600.00');
    assert.deepEqual([saved.costs[0].quantity, saved.costs[0].unitPrice], ['2', '138.00']);
    assert.equal((await app.inject({ method: 'GET', url: `/api/quotes/${saved.id}/pdf`, headers: host })).statusCode, 200);
  } finally { await app.close(); rmSync(dataDir, { recursive: true, force: true }); }
});

test('保存报价时同名代理忽略大小写并沿用首次录入的名称', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'quote-agent-name-'));
  const app = await createServer({ dataDir, distDir: join(process.cwd(), 'dist/web') });
  try {
    const first = await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: { ...quote, name: 'STAR' } });
    assert.equal(first.statusCode, 200);
    const second = await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: { ...quote, name: '  Star  ' } });
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().name, 'STAR');
    const third = await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: { ...quote, name: 'Another Agent' } });
    assert.equal(third.json().name, 'Another Agent');
  } finally { await app.close(); rmSync(dataDir, { recursive: true, force: true }); }
});

test('删除报价及费用明细，重启后新报价不复用已删除编号', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'quote-delete-'));
  const options = { dataDir, distDir: join(process.cwd(), 'dist/web') };
  let app;
  try {
    app = await createServer(options);
    const first = (await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: quote })).json();
    const second = (await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: quote })).json();
    assert.equal(first.code, '2026120101');
    assert.equal(second.code, '2026120102');
    const deleted = await app.inject({ method: 'DELETE', url: `/api/quotes/${second.id}`, headers: host });
    assert.equal(deleted.statusCode, 200);
    assert.deepEqual(deleted.json(), { deleted: true });
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/quotes/${second.id}`, headers: host })).statusCode, 404);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/quotes', headers: host })).json().map(q => q.id), [first.id]);
    assert.equal((await app.inject({ method: 'GET', url: `/api/quotes/${second.id}/pdf`, headers: host })).statusCode, 404);
    await app.close();
    app = undefined;
    const db = new Database(join(dataDir, 'quotes.sqlite'), { readonly: true });
    try { assert.equal(db.prepare('SELECT COUNT(*) AS count FROM lines WHERE quote_id = ?').get(second.id).count, 0); }
    finally { db.close(); }
    app = await createServer(options);
    const third = (await app.inject({ method: 'POST', url: '/api/quotes', headers: host, payload: quote })).json();
    assert.equal(third.code, '2026120103');
  } finally { await app?.close(); rmSync(dataDir, { recursive: true, force: true }); }
});
