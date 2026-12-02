export const CURRENCIES = ['CAD', 'USD', 'EUR', 'CNY', 'GBP'];
export const MODES = ['海运', '空运', '陆运'];
export const OUTCOMES = Object.freeze({ won: '已成交', lost: '未成交' });

// Fixed example rates: CAD received for one unit of currency. Never label these live rates.
export const DEMO_RATES = Object.freeze({ CAD: 1, USD: 1.38, EUR: 1.50, CNY: 0.19, GBP: 1.76 });

export function todayVancouver(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function timeVancouver(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Vancouver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date);
}

export function outcomeLabel(outcome) {
  return OUTCOMES[outcome] || '待标记';
}

export function normalizeCodePart(value, upper = false) {
  const clean = String(value ?? '').trim().replace(/\s+/g, ' ').replace(/[\\/_:*?"<>|#%]/g, '-');
  return upper ? clean.toUpperCase() : clean;
}

export function makeQuoteCode({ name, origin, destination }, date, existingCodes = []) {
  const day = String(date).replaceAll('-', '');
  const base = `${day}_${normalizeCodePart(name)}_${normalizeCodePart(origin, true)}_${normalizeCodePart(destination, true)}`;
  const used = new Set(existingCodes);
  if (!used.has(base)) return base;
  let sequence = 2;
  while (used.has(`${base}_${String(sequence).padStart(2, '0')}`)) sequence += 1;
  return `${base}_${String(sequence).padStart(2, '0')}`;
}

export function convert(amount, from, to, rates = DEMO_RATES) {
  const source = rates[from];
  const target = rates[to];
  if (!Number.isFinite(source) || !Number.isFinite(target) || source <= 0 || target <= 0) {
    throw new Error('缺少演示汇率');
  }
  return Number(amount) * source / target;
}

export function quoteTotals(quote, rates = DEMO_RATES) {
  const currency = quote.currency;
  const costs = (quote.costs || []).map(item => convert(item.amount, item.currency, currency, rates));
  const prices = (quote.prices || []).map(item => convert(item.amount, item.currency, currency, rates));
  const cost = costs.reduce((sum, value) => sum + value, 0);
  const price = prices.reduce((sum, value) => sum + value, 0);
  const profit = price - cost;
  return { cost, price, profit, margin: price > 0 ? profit / price : null, costs, prices };
}

export function money(value, currency = 'CAD') {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function percent(value) {
  return value === null ? '无法计算' : `${(value * 100).toFixed(1)}%`;
}

export function blankQuote() {
  const date = todayVancouver();
  return {
    id: '', code: '', type: '客户', name: '', quoteDate: date, mode: '海运',
    origin: '', destination: '', validUntil: '', currency: 'CAD', notes: '', outcome: null,
    costs: [{ id: crypto.randomUUID(), category: '', currency: 'USD', amount: '' }],
    prices: [{ id: crypto.randomUUID(), category: '', currency: 'CAD', amount: '' }],
  };
}

export function sampleQuotes() {
  return [
    {
      id: 'sample-1', code: '20261201_Sea Express_YVR_GRU', type: '代理', name: 'Sea Express',
      quoteDate: '2026-12-01', mode: '海运', origin: 'YVR', destination: 'GRU', validUntil: '2026-12-15',
      currency: 'USD', notes: '40HQ，门到港。报价仅供演示。', outcome: 'won',
      costs: [
        { id: 'c11', category: '海运费', currency: 'USD', amount: 2450 },
        { id: 'c12', category: '起运港杂费', currency: 'CAD', amount: 430 },
      ],
      prices: [
        { id: 'p11', category: '海运费', currency: 'USD', amount: 3000 },
        { id: 'p12', category: '起运港杂费', currency: 'USD', amount: 380 },
      ],
    },
    {
      id: 'sample-2', code: '20261128_Northstar Imports_YYZ_LAX', type: '客户', name: 'Northstar Imports',
      quoteDate: '2026-11-28', mode: '空运', origin: 'YYZ', destination: 'LAX', validUntil: '2026-12-12',
      currency: 'CAD', notes: '普通货物；不含关税。', outcome: 'lost',
      costs: [{ id: 'c21', category: '空运费', currency: 'USD', amount: 950 }, { id: 'c22', category: '提货费', currency: 'CAD', amount: 180 }],
      prices: [{ id: 'p21', category: '空运费', currency: 'CAD', amount: 1650 }, { id: 'p22', category: '提货费', currency: 'CAD', amount: 280 }],
    },
    {
      id: 'sample-3', code: '20261125_Pacific Link_YVR_SFO', type: '客户', name: 'Pacific Link',
      quoteDate: '2026-11-25', mode: '陆运', origin: 'YVR', destination: 'SFO', validUntil: '2026-12-10',
      currency: 'CAD', notes: '整车运输，预计 3-4 个工作日。', outcome: null,
      costs: [{ id: 'c31', category: '干线运费', currency: 'USD', amount: 1075 }],
      prices: [{ id: 'p31', category: '干线运费', currency: 'CAD', amount: 1900 }],
    },
  ];
}
