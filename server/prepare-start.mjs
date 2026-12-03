import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const run = promisify(execFile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function stopPreviousServer({ port = 8787, workspace = process.cwd(), command = run, signal = process.kill, wait = pause } = {}) {
  let output;
  try { output = (await command('lsof', [`-nP`, `-tiTCP:${port}`, '-sTCP:LISTEN'])).stdout.trim(); }
  catch (error) { if (error.code === 1) return false; throw error; }
  if (!output) return false;
  const pids = output.split(/\s+/).map(Number);
  if (pids.length !== 1 || !Number.isSafeInteger(pids[0])) throw new Error(`端口 ${port} 上有多个服务，请先手动关闭`);
  const pid = pids[0];
  const [cwd, processInfo] = await Promise.all([
    command('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']),
    command('ps', ['-p', String(pid), '-o', 'command=']),
  ]);
  const runningDirectory = cwd.stdout.split('\n').find(line => line.startsWith('n'))?.slice(1);
  if (runningDirectory !== workspace || !/(?:^|\/)node\s+server\/start\.mjs\s*$/.test(processInfo.stdout.trim())) {
    throw new Error(`端口 ${port} 已被其他进程占用，请先关闭该进程`);
  }
  signal(pid, 'SIGTERM');
  for (let attempt = 0; attempt < 50; attempt++) {
    await wait(100);
    try {
      const current = (await command('lsof', ['-nP', `-tiTCP:${port}`, '-sTCP:LISTEN'])).stdout.trim();
      if (!current) return true;
    } catch (error) { if (error.code === 1) return true; throw error; }
  }
  throw new Error('旧服务未能正常停止，请关闭其终端窗口后重试');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const stopped = await stopPreviousServer();
    if (stopped) console.log('已停止旧版报价服务，正在启动新版本…');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
