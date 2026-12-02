import { createServer } from './app.mjs';

const server = await createServer();
await server.listen({ host: '127.0.0.1', port: 8787 });
console.log('Quote Studio 已启动：http://127.0.0.1:8787');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void server.close().then(() => process.exit(0)); });
