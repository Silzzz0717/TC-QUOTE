import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import App from '../web/App.vue';

afterEach(() => vi.restoreAllMocks());

it('网页可新建报价、查看内部存档、标记成交并打开 PDF 打印', async () => {
  const quotes: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    let body: any;
    if (path === '/api/rate') body = { usdCad: '1.38', date: '2026-12-01', source: 'Valet' };
    else if (path === '/api/quotes' && options.method === 'POST') {
      body = { ...JSON.parse(options.body), id: 'q1', code: '2026120101' };
      quotes.splice(0, quotes.length, body);
    } else if (path === '/api/quotes') body = quotes;
    else if (path.endsWith('/outcome')) { quotes[0].outcome = JSON.parse(options.body).outcome; body = quotes[0]; }
    else throw new Error(`Unexpected request: ${path}`);
    return { ok: true, json: async () => body };
  }));
  const print = vi.fn();
  vi.stubGlobal('print', print);
  const wrapper = mount(App);
  await flushPromises();
  expect(wrapper.find('.topbar').text()).toBe('工作台 › 报价记录');
  expect(wrapper.find('th').text()).toBe('报价编号');
  expect(wrapper.findAll('th').some(cell => cell.text() === '报价日期')).toBe(true);
  expect(wrapper.find('.brand-logo').attributes('src')).toContain('tc-international-logo.png');
  expect(wrapper.find('.brand-logo').attributes('alt')).toBe('TC International Logistics');
  await wrapper.find('.page-heading .primary').trigger('click');
  await flushPromises();
  expect(wrapper.find('.rate-source').exists()).toBe(false);
  expect(wrapper.find('.summary-card p').exists()).toBe(false);
  expect(wrapper.find('.summary-margin strong').exists()).toBe(true);
  const fields = wrapper.findAll('.form-grid input');
  await fields[0].setValue('Test Agent');
  await fields[2].setValue('YVR');
  await fields[3].setValue('LAX');
  const lines = wrapper.findAll('.charges-grid input');
  await lines[0].setValue('运费');
  await lines[1].setValue('138');
  await lines[2].setValue('运费');
  await lines[3].setValue('200');
  await wrapper.find('.form-actions .primary').trigger('click');
  await flushPromises();
  expect(wrapper.text()).toContain('内部报价存档');
  expect(wrapper.find('.document-logo').attributes('src')).toBe(wrapper.find('.brand-logo').attributes('src'));
  expect(wrapper.text()).not.toContain('预留位置');
  expect(wrapper.find('.document-title p').exists()).toBe(false);
  expect(wrapper.find('.outcome-toolbar p').exists()).toBe(false);
  expect(wrapper.find('.document-code-number small').text()).toBe('报价编号');
  expect(wrapper.find('.document-code-number strong').text()).toBe('2026120101');
  expect(wrapper.findAll('.document-charges > .detail-block').map(block => block.find('h3').text())).toEqual(['成本明细', '报出价格明细']);
  expect(wrapper.find('.document-route').text()).toBe('YVR→LAX');
  expect(wrapper.find('.document-totals .margin-highlight').text()).toContain('利润率');
  expect(wrapper.find('.document-totals .total-highlight').text()).toContain('预计利润');
  expect(wrapper.find('.document-footer').exists()).toBe(false);
  expect(wrapper.findAll('.document-notes .note-section').map(section => section.find('h3').text())).toEqual(['汇率快照', '备注']);
  expect(wrapper.text()).toContain('预计利润');
  expect(wrapper.text()).toContain('运费');
  await wrapper.find('.outcome-choice.won').trigger('click');
  await flushPromises();
  expect(wrapper.find('.document .outcome-tag').text()).toBe('已成交');
  await wrapper.find('.detail-heading .primary').trigger('click');
  expect(print).toHaveBeenCalledOnce();
  await wrapper.find('.detail-heading .subtle').trigger('click');
  expect(wrapper.text()).toContain('编辑报价');
  wrapper.unmount();
});
