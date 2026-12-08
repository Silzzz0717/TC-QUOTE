import Decimal from 'decimal.js';

export const SCHEMA_VERSION = 2;
export const DATABASE_VERSION = 4;
export const CURRENCIES = ['USD', 'CAD'];
export const MODES = ['海运', '空运', '陆运'];
export const OPERATORS = ['Aaron', 'Cole'];
export const OUTCOMES = [null, 'won', 'lost'];

export const agentNameKey = name => name.trim().toLocaleLowerCase();

export function canonicalAgentName(name, knownNames) {
  const trimmed = name.trim();
  return knownNames.find(known => agentNameKey(known) === agentNameKey(trimmed))?.trim() ?? trimmed;
}

export function localDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function quoteCode(quote, existing) {
  const date = quote.quoteDate.replaceAll('-', '');
  const last = existing.reduce((max, code) => /^\d{10,}$/.test(code) && code.startsWith(date)
    ? Math.max(max, Number(code.slice(8))) : max, 0);
  return `${date}${String(last + 1).padStart(2, '0')}`;
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const amountPattern = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const quantityPattern = /^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/;
const ratePattern = /^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/;
const reciprocalRate = (value, decimals = 8) => {
  if (!ratePattern.test(String(value))) return '';
  const rate = new Decimal(value);
  return rate.gt(0) ? new Decimal(1).div(rate).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toString() : '';
};
// Keep the persisted USD/CAD snapshot compatible with existing quotes and backups.
export const cadUsdRate = usdCad => {
  const value = reciprocalRate(usdCad, 2);
  return value ? new Decimal(value).toFixed(2) : '';
};
export const usdCadRate = cadUsd => reciprocalRate(cadUsd);
export const normalizeCadUsdRate = cadUsd => {
  if (!ratePattern.test(String(cadUsd))) return '';
  const value = new Decimal(cadUsd).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return value.gt(0) ? value.toFixed(2) : '';
};
const required = (value, label) => { if (!String(value ?? '').trim()) throw new Error(`${label}不能为空`); };
const validDate = value => {
  if (!datePattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const lineQuantity = line => line.quantity ?? '1';
export const lineUnitPrice = line => line.unitPrice ?? line.amount;
export function lineAmount(line) {
  const quantity = String(lineQuantity(line));
  const unitPrice = String(lineUnitPrice(line) ?? '');
  if (!quantityPattern.test(quantity) || new Decimal(quantity).lte(0) || !amountPattern.test(unitPrice)) return '';
  return new Decimal(quantity).mul(unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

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
  if (q.operator != null && q.operator !== '' && !OPERATORS.includes(q.operator)) throw new Error('操作无效');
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
      if (!quantityPattern.test(String(lineQuantity(line))) || new Decimal(lineQuantity(line)).lte(0)) throw new Error('数量必须大于零，最多四位小数');
      if (!amountPattern.test(String(lineUnitPrice(line) ?? ''))) throw new Error('单价应为非负数，最多两位小数');
      if (!lineAmount(line)) throw new Error('费用总金额无效');
    }
  }
}

export function totals(q) {
  validateQuote(q);
  const rate = new Decimal(q.rate.usdCad);
  const convert = line => {
    const value = new Decimal(lineAmount(line));
    if (line.currency === q.currency) return value;
    return q.currency === 'CAD' ? value.mul(rate) : value.div(rate);
  };
  const sum = lines => lines.reduce((n, line) => n.plus(convert(line)), new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const cost = sum(q.costs), price = sum(q.prices), profit = price.minus(cost);
  return { cost: cost.toFixed(2), price: price.toFixed(2), profit: profit.toFixed(2), margin: price.isZero() ? null : profit.div(price).mul(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1) };
}
