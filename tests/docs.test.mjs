import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

test('产品、技术方案和 README 的本地文档链接有效', () => {
  for (const file of ['README.md', 'PRODUCT_DESIGN.md', 'docs/TECHNICAL_DESIGN.md']) {
    const text = readFileSync(file, 'utf8');
    for (const [, target] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(?:https?:|#)/.test(target)) continue;
      assert.ok(existsSync(resolve(dirname(file), decodeURIComponent(target.split('#')[0]))), `${file}: ${target}`);
    }
  }
});
