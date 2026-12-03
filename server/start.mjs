import { createServer } from './app.mjs';
import { spawn } from 'node:child_process';
import { platform } from 'node:os';

const server = await createServer();
await server.listen({ host: '127.0.0.1', port: 8787 });
console.log('Quote Studio 已启动：http://127.0.0.1:8787');
if (process.env.QUOTE_STUDIO_OPEN_BROWSER === '1' && platform() === 'darwin') {
  const browser = spawn('open', ['http://127.0.0.1:8787'], { stdio: 'ignore', detached: true });
  browser.unref();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void server.close().then(() => process.exit(0)); });
