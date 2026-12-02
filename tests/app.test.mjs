import test from 'node:test';
import assert from 'node:assert/strict';

test('演示流程可新建、保存、编辑、查看并导出存档', async () => {
  const listeners = {};
  const values = new Map();
  const root = { innerHTML: '' };
  let printCount = 0;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  globalThis.document = {
    title: '货代报价 Demo',
    querySelector: () => root,
    addEventListener: (type, handler) => { listeners[type] = handler; },
    getElementById: () => ({ textContent: '' }),
  };
  globalThis.window = { scrollTo() {}, print() { printCount += 1; }, confirm: () => true, addEventListener() {} };

  await import('../app.js?ui-test');
  assert.match(root.innerHTML, /报价记录/);
  const click = (action, extra = {}) => listeners.click({ target: { closest: () => ({ dataset: { action, ...extra } }) } });
  const field = (name, value) => listeners.input({ target: { dataset: { field: name }, value } });
  const line = (side, id, prop, value) => listeners.input({ target: { dataset: { side, lineId: id, prop }, value } });

  click('new');
  assert.match(root.innerHTML, /新建报价/);
  const costId = root.innerHTML.match(/data-side="costs" data-line-id="([^"]+)" data-prop="category"/)[1];
  const priceId = root.innerHTML.match(/data-side="prices" data-line-id="([^"]+)" data-prop="category"/)[1];
  field('name', 'Demo Agent');
  field('origin', 'YVR');
  field('destination', 'GRU');
  line('costs', costId, 'category', '海运费');
  line('costs', costId, 'amount', '100');
  line('prices', priceId, 'category', '海运费');
  line('prices', priceId, 'amount', '200');
  click('save');

  const saved = JSON.parse(values.get('freight-quote-demo-v1'));
  const quote = saved.find(item => item.name === 'Demo Agent');
  assert.ok(quote);
  assert.match(quote.code, /^\d{8}_Demo Agent_YVR_GRU$/);
  assert.match(root.innerHTML, /内部报价存档/);
  assert.match(root.innerHTML, /公司 LOGO 预留位置/);
  assert.match(root.innerHTML, /预计利润/);
  click('print');
  assert.equal(printCount, 1);
  assert.equal(document.title, quote.code);

  click('edit', { id: quote.id });
  field('name', 'Renamed Agent');
  click('save');
  const edited = JSON.parse(values.get('freight-quote-demo-v1')).find(item => item.id === quote.id);
  assert.equal(edited.name, 'Renamed Agent');
  assert.equal(edited.code, quote.code);
});
