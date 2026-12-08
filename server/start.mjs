import { createServer, publicOriginFromEnv } from './app.mjs';
import { spawn } from 'node:child_process';
import { platform } from 'node:os';

const publicOrigin = publicOriginFromEnv(process.env);
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须是有效端口');
const server = await createServer({ dataDir: process.env.QUOTE_STUDIO_DATA_DIR, port, publicOrigin, accessPassword: process.env.QUOTE_STUDIO_PASSWORD });
await server.listen({ host: publicOrigin ? '0.0.0.0' : '127.0.0.1', port });
console.log(`Quote Studio 已启动：${publicOrigin || `http://127.0.0.1:${port}`}`);
if (!publicOrigin && process.env.QUOTE_STUDIO_OPEN_BROWSER === '1' && platform() === 'darwin') {
  const browser = spawn('open', [`http://127.0.0.1:${port}`], { stdio: 'ignore', detached: true });
  browser.unref();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void server.close().then(() => process.exit(0)); });
