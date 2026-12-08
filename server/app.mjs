import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir, platform } from 'node:os';
import { timingSafeEqual } from 'node:crypto';
import { QuoteStore } from '../src/store.mjs';
import { fetchUsdCad } from '../src/rate.mjs';
import { quotePdf } from './pdf.mjs';
import { pdfFilename, savePdfWithDialog } from './save-pdf.mjs';

export function defaultDataDir() {
  if (platform() === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Quote Studio Web');
  if (platform() === 'win32') return join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Quote Studio Web');
  return join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'quote-studio-web');
}

export function publicOriginFromEnv(env) {
  return env.RENDER_EXTERNAL_URL || env.QUOTE_STUDIO_PUBLIC_ORIGIN;
}

function validCredentials(header, password) {
  if (!header?.startsWith('Basic ')) return false;
  let decoded;
  try { decoded = Buffer.from(header.slice(6), 'base64').toString('utf8'); }
  catch { return false; }
  const separator = decoded.indexOf(':');
  if (separator < 0 || decoded.slice(0, separator) !== 'tcintlog') return false;
  const given = Buffer.from(decoded.slice(separator + 1));
  const expected = Buffer.from(password);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function createServer({ dataDir = defaultDataDir(), distDir = join(process.cwd(), 'dist', 'web'), rateFetcher = fetchUsdCad, pdfSaver = savePdfWithDialog, port = 8787, publicOrigin, accessPassword } = {}) {
  if (Boolean(publicOrigin) !== Boolean(accessPassword)) throw new Error('公网部署必须同时配置访问网址和访问密码');
  if (publicOrigin && (!/^https:\/\/[^/]+$/.test(publicOrigin) || accessPassword.length < 16)) throw new Error('公网网址必须使用 HTTPS，访问密码至少 16 个字符');
  await mkdir(dataDir, { recursive: true });
  const store = new QuoteStore(join(dataDir, 'quotes.sqlite'));
  const server = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 });
  server.addHook('onRequest', async (request, reply) => {
    if (request.url === '/health') return;
    const host = request.headers.host;
    const origin = request.headers.origin;
    if (publicOrigin) {
      if (host !== new URL(publicOrigin).host) return reply.code(403).send({ error: '请求地址无效' });
      if (origin && origin !== publicOrigin) return reply.code(403).send({ error: '请求来源无效' });
      if (!origin && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return reply.code(403).send({ error: '缺少请求来源' });
      if (!validCredentials(request.headers.authorization, accessPassword)) return reply.code(401).header('WWW-Authenticate', 'Basic realm="Quote Studio", charset="UTF-8"').send({ error: '需要访问密码' });
    } else {
      if (host && host !== `127.0.0.1:${port}` && host !== '127.0.0.1' && host !== 'localhost' && host !== `localhost:${port}`) return reply.code(403).send({ error: '只允许本机访问' });
      if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return reply.code(403).send({ error: '请求来源无效' });
    }
  });
  server.setErrorHandler((error, request, reply) => {
    const status = error.validation || error.statusCode === 400 ? 400 : error.statusCode || 400;
    reply.code(status).send({ error: status >= 500 ? '服务暂时不可用' : error.message });
  });
  if (publicOrigin) server.addHook('onSend', async (request, reply, payload) => {
    if (request.url !== '/health') reply.header('Cache-Control', 'no-store');
    return payload;
  });
  server.get('/health', () => ({ ok: true }));
  server.get('/api/quotes', () => store.list());
  server.post('/api/quotes', request => store.save(request.body));
  server.delete('/api/quotes/:id', (request, reply) => {
    if (!store.delete(request.params.id)) return reply.code(404).send({ error: '报价不存在' });
    return { deleted: true };
  });
  server.patch('/api/quotes/:id/outcome', request => {
    if (!request.body || !Object.hasOwn(request.body, 'outcome')) throw new Error('缺少成交结果');
    return store.setOutcome(request.params.id, request.body.outcome);
  });
  server.get('/api/rate', () => rateFetcher());
  server.get('/api/quotes/:id/pdf', async (request, reply) => {
    const quote = store.get(request.params.id);
    if (!quote) return reply.code(404).send({ error: '报价不存在' });
    const pdf = await quotePdf(quote);
    return reply.type('application/pdf').header('Content-Disposition', `attachment; filename="${quote.code}.pdf"; filename*=UTF-8''${encodeURIComponent(pdfFilename(quote))}`).send(pdf);
  });
  server.post('/api/quotes/:id/pdf/save', async (request, reply) => {
    if (publicOrigin) return reply.code(404).send({ error: '请使用 PDF 下载接口' });
    const quote = store.get(request.params.id);
    if (!quote) return reply.code(404).send({ error: '报价不存在' });
    return pdfSaver(await quotePdf(quote), quote);
  });
  server.get('/api/backup', () => store.exportBackup());
  server.post('/api/backup/restore', async request => {
    store.validateBackup(request.body);
    const safetyBackup = join(dataDir, `quotes-before-restore-${Date.now()}.sqlite`);
    await store.db.backup(safetyBackup);
    return { count: store.restoreBackup(request.body), safetyBackup };
  });
  await server.register(fastifyStatic, { root: distDir, prefix: '/', decorateReply: false });
  server.addHook('onClose', async () => store.close());
  return server;
}
