import { describe, expect, it } from 'vitest';
import { totals } from '../src/domain.mjs';

describe('报价金额', () => {
  it('按汇率快照计算，并在报价币种最小单位舍入', () => {
    const quote = { name: 'Agent', quoteDate: '2026-12-01', mode: '空运', origin: 'YVR', destination: 'LAX', validUntil: '', notes: '', currency: 'CAD', outcome: null,
      rate: { usdCad: '1.385', date: '2026-12-01', source: '手动' },
      costs: [{ category: '成本', currency: 'USD', amount: '10.01' }],
      prices: [{ category: '售价', currency: 'CAD', amount: '20.00' }] };
    expect(totals(quote)).toEqual({ cost: '13.86', price: '20.00', profit: '6.14', margin: '30.7' });
  });
});
