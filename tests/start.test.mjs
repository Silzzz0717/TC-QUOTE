import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stopPreviousServer } from '../server/prepare-start.mjs';

test('本机启动脚本不依赖终端中的 pnpm 命令即可构建网页', () => {
  const result = spawnSync('./start.command', { env: { ...process.env, PATH: '/usr/bin:/bin', QUOTE_STUDIO_CHECK_ONLY: '1' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync('dist/web/index.html'));
});

test('开发启动脚本可双击运行且不依赖 pnpm', () => {
  const syntax = spawnSync('/bin/zsh', ['-n', './dev.command'], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);
  const result = spawnSync('./dev.command', { env: { ...process.env, PATH: '/usr/bin:/bin', QUOTE_STUDIO_CHECK_ONLY: '1' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('安装本机 Node.js 后启动脚本不依赖 Codex 缓存', () => {
  if (!existsSync('/opt/homebrew/bin/node')) return;
  const home = mkdtempSync(join(tmpdir(), 'quote-node-home-'));
  try {
    const result = spawnSync('./start.command', { env: { ...process.env, HOME: home, PATH: '/usr/bin:/bin', QUOTE_STUDIO_CHECK_ONLY: '1' }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('重复启动时先停止本项目旧服务，再启动新版本', async () => {
  let running = true, stopped = false;
  const command = async (name, args) => {
    if (name === 'lsof' && args.includes('-d')) return { stdout: 'p123\nfcwd\nn/workspace\n' };
    if (name === 'lsof') return { stdout: running ? '123\n' : '' };
    return { stdout: 'node server/start.mjs\n' };
  };
  assert.equal(await stopPreviousServer({ workspace: '/workspace', command, signal: () => { running = false; stopped = true; }, wait: async () => {} }), true);
  assert.equal(stopped, true);
  running = true; stopped = false;
  await assert.rejects(stopPreviousServer({ workspace: '/other', command, signal: () => { stopped = true; } }), /其他进程/);
  assert.equal(stopped, false);
});
