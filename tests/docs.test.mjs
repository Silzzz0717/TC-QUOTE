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

test('产品和技术方案描述当前本机报价流程', () => {
  const product = readFileSync('PRODUCT_DESIGN.md', 'utf8');
  const technical = readFileSync('docs/TECHNICAL_DESIGN.md', 'utf8');
  for (const [label, pattern] of [
    ['操作人员', /Aaron.*Cole/],
    ['代理名称复用', /大小写.*已有代理/],
    ['组合筛选', /筛选可以组合使用/],
    ['删除后编号不复用', /删除后.*不复用/],
    ['本地 PDF 保存', /浏览器会弹出保存窗口/],
    ['JSON 备份', /JSON 备份/],
    ['CAD 至 USD 展示', /CAD→USD/],
  ]) assert.match(product, pattern, `产品文档缺少${label}`);
  for (const [label, pattern] of [
    ['数据库版本', /数据库版本为 \*\*4\*\*/],
    ['数量单价', /每项保存数量、单价和计算后的总金额/],
    ['操作人员筛选', /操作人员（含“未指定”）/],
    ['已停用编号', /retired_quote_codes/],
    ['PDF 保存 API', /POST \/api\/quotes\/:id\/pdf\/save/],
    ['备份恢复 API', /POST \/api\/backup\/restore/],
    ['汇率存储兼容', /数据库继续保存 USD\/CAD/],
  ]) assert.match(technical, pattern, `技术文档缺少${label}`);
  assert.doesNotMatch(product, /当前 Demo|正式 MVP 方向/);
});

test('团队部署配置包含持久化磁盘、认证变量和运行检查', () => {
  const blueprint = readFileSync('render.yaml', 'utf8');
  const readme = readFileSync('README.md', 'utf8');
  assert.match(blueprint, /type: web/);
  assert.match(blueprint, /healthCheckPath: \/health/);
  assert.match(blueprint, /QUOTE_STUDIO_PASSWORD/);
  assert.doesNotMatch(blueprint, /QUOTE_STUDIO_PUBLIC_ORIGIN/);
  assert.match(blueprint, /mountPath: \/var\/data/);
  assert.match(blueprint, /QUOTE_STUDIO_DATA_DIR\n\s+value: \/var\/data/);
  assert.match(readme, /Render Web Service/);
  assert.match(readme, /RENDER_EXTERNAL_URL/);
  assert.match(readme, /持久化磁盘/);
});
