import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENCIES, blankQuote, convert, makeQuoteCode, normalizeCodePart, outcomeLabel, quoteTotals, todayVancouver } from '../model.mjs';

test('编号包含创建日期、名称和路线，重复时添加序号', () => {
  const fields = { name: ' Sea   Express ', origin: 'yvr', destination: 'gru' };
  const first = makeQuoteCode(fields, '2026-12-01');
  assert.equal(first, '20261201_Sea Express_YVR_GRU');
  assert.equal(makeQuoteCode(fields, '2026-12-01', [first]), `${first}_02`);
  assert.equal(makeQuoteCode(fields, '2026-12-01', [first, `${first}_02`]), `${first}_03`);
  assert.equal(makeQuoteCode(fields, '2026-12-02', [first]), '20261202_Sea Express_YVR_GRU');
  assert.equal(normalizeCodePart(' A/B_C '), 'A-B-C');
});

test('报价币种可以是 USD，成本按演示汇率换算', () => {
  const quote = {
    currency: 'USD',
    costs: [{ amount: 100, currency: 'CAD' }, { amount: 50, currency: 'EUR' }],
    prices: [{ amount: 200, currency: 'USD' }],
  };
  const totals = quoteTotals(quote, { CAD: 1, USD: 2, EUR: 4 });
  assert.equal(totals.cost, 150);
  assert.equal(totals.price, 200);
  assert.equal(totals.profit, 50);
  assert.equal(totals.margin, 0.25);
  assert.equal(convert(10, 'USD', 'CAD', { CAD: 1, USD: 2 }), 20);
});

test('售价为零时不计算利润率；缺少汇率会报错', () => {
  const totals = quoteTotals({ currency: 'CAD', costs: [{ amount: 10, currency: 'CAD' }], prices: [{ amount: 0, currency: 'CAD' }] });
  assert.equal(totals.profit, -10);
  assert.equal(totals.margin, null);
  assert.throws(() => convert(10, 'XYZ', 'CAD'), /缺少演示汇率/);
});

test('编号日期使用温哥华当地日期', () => {
  assert.equal(todayVancouver(new Date('2026-12-02T06:30:00Z')), '2026-12-01');
});

test('新报价为代理且默认 USD，只有 USD 和 CAD 可供选择', () => {
  const quote = blankQuote();
  assert.deepEqual(CURRENCIES, ['USD', 'CAD']);
  assert.equal(quote.type, '代理');
  assert.equal(quote.currency, 'USD');
  assert.equal(quote.costs[0].currency, 'USD');
  assert.equal(quote.prices[0].currency, 'USD');
});

test('成交结果标签只含两种已标记状态', () => {
  assert.equal(outcomeLabel('won'), '已成交');
  assert.equal(outcomeLabel('lost'), '未成交');
  assert.equal(outcomeLabel(null), '待标记');
});
