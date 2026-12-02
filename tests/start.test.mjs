import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

test('本机启动脚本不依赖终端中的 pnpm 命令即可构建网页', () => {
  const result = spawnSync('./start.command', { env: { ...process.env, PATH: '/usr/bin:/bin', QUOTE_STUDIO_CHECK_ONLY: '1' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync('dist/web/index.html'));
});
