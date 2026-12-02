import Decimal from 'decimal.js';

export const SCHEMA_VERSION = 1;
export const CURRENCIES = ['USD', 'CAD'];
export const MODES = ['海运', '空运', '陆运'];
export const OUTCOMES = [null, 'won', 'lost'];

export function localDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function codePart(value, uppercase = false) {
  const part = String(value).trim().replace(/\s+/g, ' ').replace(/[\\/_:*?"<>|#%]/g, '-');
  return uppercase ? part.toUpperCase() : part;
}

export function quoteCode(quote, existing) {
  const base = `${quote.quoteDate.replaceAll('-', '')}_${codePart(quote.name)}_${codePart(quote.origin, true)}_${codePart(quote.destination, true)}`;
  const used = new Set(existing);
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${String(suffix).padStart(2, '0')}`)) suffix++;
  return `${base}_${String(suffix).padStart(2, '0')}`;
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const amountPattern = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const ratePattern = /^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/;
const required = (value, label) => { if (!String(value ?? '').trim()) throw new Error(`${label}不能为空`); };
const validDate = value => {
  if (!datePattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export function validateQuote(q) {
  if (!q || typeof q !== 'object') throw new Error('报价格式无效');
  for (const [key, label] of [['name', '代理'], ['origin', '起运地'], ['destination', '目的地']]) {
    if (typeof q[key] !== 'string' || q[key].length > 120) throw new Error(`${label}无效`);
    required(q[key], label);
  }
  if (typeof q.notes !== 'string' || q.notes.length > 10000) throw new Error('备注无效');
  if (!validDate(q.quoteDate)) throw new Error('报价日期无效');
  if (q.validUntil && !validDate(q.validUntil)) throw new Error('有效期无效');
  if (!MODES.includes(q.mode)) throw new Error('运输方式无效');
  if (!CURRENCIES.includes(q.currency)) throw new Error('报价币种无效');
  if (!OUTCOMES.includes(q.outcome ?? null)) throw new Error('成交结果无效');
  if (!q.rate || !ratePattern.test(String(q.rate.usdCad)) || new Decimal(q.rate.usdCad).lte(0)) throw new Error('USD/CAD 汇率无效');
  if (!validDate(q.rate.date || '') || !['Valet', '手动'].includes(q.rate.source)) throw new Error('汇率日期或来源无效');
  for (const side of ['costs', 'prices']) {
    if (!Array.isArray(q[side]) || !q[side].length) throw new Error('请至少填写一项费用');
    for (const line of q[side]) {
      if (typeof line.category !== 'string' || line.category.length > 100) throw new Error('费用类目无效');
      required(line.category, '费用类目');
      if (!CURRENCIES.includes(line.currency) || (side === 'prices' && line.currency !== q.currency)) throw new Error('费用币种无效');
      if (!amountPattern.test(String(line.amount))) throw new Error('金额应为非负数，最多两位小数');
    }
  }
}

export function totals(q) {
  validateQuote(q);
  const rate = new Decimal(q.rate.usdCad);
  const convert = line => {
    const value = new Decimal(line.amount);
    if (line.currency === q.currency) return value;
    return q.currency === 'CAD' ? value.mul(rate) : value.div(rate);
  };
  const sum = lines => lines.reduce((n, line) => n.plus(convert(line)), new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const cost = sum(q.costs), price = sum(q.prices), profit = price.minus(cost);
  return { cost: cost.toFixed(2), price: price.toFixed(2), profit: profit.toFixed(2), margin: price.isZero() ? null : profit.div(price).mul(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1) };
}
