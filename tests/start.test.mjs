import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

test('普通启动脚本在服务已运行时直接打开网页', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quote-launch-'));
  try {
    const curl = join(dir, 'curl');
    const open = join(dir, 'open');
    const marker = join(dir, 'opened');
    writeFileSync(curl, '#!/bin/sh\nprintf "TC International Logistics"\n');
    writeFileSync(open, '#!/bin/sh\nprintf "%s" "$1" > "$QUOTE_STUDIO_OPEN_MARKER"\n');
    chmodSync(curl, 0o755);
    chmodSync(open, 0o755);
    const result = spawnSync('./start.command', { env: { ...process.env, PATH: `${dir}:/usr/bin:/bin`, QUOTE_STUDIO_OPEN_MARKER: marker }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(marker, 'utf8'), 'http://127.0.0.1:8787/');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
