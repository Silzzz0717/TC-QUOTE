import { describe, expect, it } from 'vitest';
import { cadUsdRate, canonicalAgentName, normalizeCadUsdRate, totals, usdCadRate } from '../src/domain.mjs';

it('代理名称忽略大小写和前后空格，沿用已有写法', () => {
  expect(canonicalAgentName('  Star  ', ['STAR', 'Other'])).toBe('STAR');
  expect(canonicalAgentName('New Agent  ', ['STAR'])).toBe('New Agent');
});

describe('报价金额', () => {
  it('将旧汇率快照显示成 CAD→USD，并把手动汇率换回兼容的存储值', () => {
    expect(cadUsdRate('1.25')).toBe('0.80');
    expect(cadUsdRate('1.38')).toBe('0.72');
    expect(normalizeCadUsdRate('0.725')).toBe('0.73');
    expect(normalizeCadUsdRate('0.8')).toBe('0.80');
    expect(usdCadRate('0.8')).toBe('1.25');
    expect(cadUsdRate('')).toBe('');
    expect(usdCadRate('0')).toBe('');
    const quote = { name: 'Agent', quoteDate: '2026-12-01', mode: '海运', origin: 'YVR', destination: 'LAX', validUntil: '', notes: '', currency: 'USD', outcome: null,
      rate: { usdCad: usdCadRate('0.8'), date: '2026-12-01', source: '手动' },
      costs: [{ category: '成本', currency: 'CAD', amount: '100.00' }],
      prices: [{ category: '售价', currency: 'USD', amount: '200.00' }] };
    expect(totals(quote)).toEqual({ cost: '80.00', price: '200.00', profit: '120.00', margin: '60.0' });
  });
  it('按汇率快照计算，并在报价币种最小单位舍入', () => {
    const quote = { name: 'Agent', quoteDate: '2026-12-01', mode: '空运', origin: 'YVR', destination: 'LAX', validUntil: '', notes: '', currency: 'CAD', outcome: null,
      rate: { usdCad: '1.385', date: '2026-12-01', source: '手动' },
      costs: [{ category: '成本', currency: 'USD', amount: '10.01' }],
      prices: [{ category: '售价', currency: 'CAD', amount: '20.00' }] };
    expect(totals(quote)).toEqual({ cost: '13.86', price: '20.00', profit: '6.14', margin: '30.7' });
  });
});
