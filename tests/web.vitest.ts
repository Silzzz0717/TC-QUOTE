import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import App from '../web/App.vue';
import { api } from '../web/api';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('导出 PDF 时先选择本地文件夹，再取得 PDF 并写入所选文件', async () => {
  const order: string[] = [];
  const pdf = new Blob(['%PDF-test'], { type: 'application/pdf' });
  const writable = { write: vi.fn(async (data: Blob) => { order.push('write'); expect(data).toBe(pdf); }), close: vi.fn(async () => { order.push('close'); }), abort: vi.fn() };
  const picker = vi.fn(async (options) => {
    order.push('picker');
    expect(options.suggestedName).toBe('2026120401.pdf');
    expect(options.types[0].accept).toEqual({ 'application/pdf': ['.pdf'] });
    return { createWritable: vi.fn(async () => writable) };
  });
  vi.stubGlobal('showSaveFilePicker', picker);
  vi.stubGlobal('fetch', vi.fn(async () => {
    order.push('fetch');
    return { ok: true, blob: async () => pdf };
  }));
  expect(await api.downloadPdf('quote-1', '2026120401.pdf')).toBe('saved');
  expect(order).toEqual(['picker', 'fetch', 'write', 'close']);
  expect(fetch).toHaveBeenCalledWith('/api/quotes/quote-1/pdf');
});

it('取消 PDF 保存窗口时不请求 PDF，也不下载文件', async () => {
  vi.stubGlobal('showSaveFilePicker', vi.fn(async () => { throw new DOMException('Cancelled', 'AbortError'); }));
  vi.stubGlobal('fetch', vi.fn());
  expect(await api.downloadPdf('quote-1', '2026120401.pdf')).toBe('cancelled');
  expect(fetch).not.toHaveBeenCalled();
});

it('浏览器阻止保存窗口时回退到下载', async () => {
  vi.stubGlobal('showSaveFilePicker', vi.fn(async () => { throw new DOMException('Blocked', 'SecurityError'); }));
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:pdf'), revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['%PDF-']), headers: new Headers() })));
  expect(await api.downloadPdf('quote-1', '2026120401.pdf')).toBe('downloaded');
  expect(click).toHaveBeenCalledOnce();
});

it('成本与报价均显示币种、数量、单价和自动总金额', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('.page-heading .primary').trigger('click');
  expect(wrapper.findAll('.line-amounts')).toHaveLength(2);
  expect(wrapper.findAll('.line-category-currency').map(row => row.findAll('label').map(label => label.element.firstChild?.textContent?.trim()))).toEqual([['类目', '币种'], ['类目', '币种']]);
  expect(wrapper.findAll('.line-amounts').map(row => row.findAll('label').map(label => label.element.firstChild?.textContent?.trim()))).toEqual([['单价', '数量', '总金额'], ['单价', '数量', '总金额']]);
  const css = readFileSync('styles.css', 'utf8');
  expect(css).toMatch(/\.charges-grid \.line-category-currency\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  expect(css).toMatch(/\.charges-grid \.line-category-currency \.mobile-label:first-child\{grid-column:span 2\}/);
  expect(readFileSync('web/styles.css', 'utf8')).toMatch(/\.form-grid \.field select, \.charges-grid \.line-category-currency select \{ appearance: none; -webkit-appearance: none; padding-right: 34px; \}/);
  expect(css).toMatch(/\.charges-grid \.line-amounts\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  expect(css).toMatch(/\.charges-grid \.line-row \.mobile-label input,\.charges-grid \.line-row \.mobile-label select\{display:block;width:100%;max-width:100%;margin-top:6px\}/);
  expect(css).toMatch(/\.charges-grid \.line-amounts input\{height:42px\}/);
  expect(wrapper.findAll('.line-amounts input[readonly]')).toHaveLength(2);
  wrapper.unmount();
});

it('基本信息紧凑排列，费用标题不显示币种说明', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('.page-heading .primary').trigger('click');
  const fields = wrapper.findAll('.basic-grid > .field');
  expect(fields.map(field => field.element.firstElementChild?.textContent?.replace('*', '').trim())).toEqual(['代理', '操作', '报价日期', '运输方式']);
  expect(fields.map(field => field.classes().find(name => name.endsWith('-field')))).toEqual([
    'agent-field', 'operator-field', 'date-field', 'mode-field',
  ]);
  expect(wrapper.find('.operator-field select').findAll('option').map(option => option.text())).toEqual(['请选择', 'Aaron', 'Cole']);
  expect(wrapper.findAll('.basic-route-fields > .field').map(field => field.text().split('*')[0].trim())).toEqual(['起运地', '目的地']);
  expect(wrapper.find('.basic-details > .notes-field').exists()).toBe(true);
  expect(wrapper.find('.notes-field textarea').attributes('rows')).toBe('2');
  expect(wrapper.findAll('.charges-grid .panel-head p')).toHaveLength(0);
  expect(wrapper.text()).not.toContain('可分别使用 USD 或 CAD');
  expect(wrapper.text()).not.toContain('统一使用 USD');
  wrapper.unmount();
});

it('汇率位于预计利润下方，以 CAD→USD 输入并用于报价和存档', async () => {
  const quotes: any[] = [];
  let submitted: any;
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    let body: any;
    if (path === '/api/rate') body = { usdCad: '1.38', date: '2026-12-03', source: 'Valet' };
    else if (path === '/api/quotes' && options.method === 'POST') {
      submitted = JSON.parse(options.body);
      body = { ...submitted, id: 'q1', code: '2026120301' };
      quotes.unshift(body);
    } else if (path === '/api/quotes') body = quotes;
    else throw new Error(`Unexpected request: ${path}`);
    return { ok: true, json: async () => body };
  }));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('.page-heading .primary').trigger('click');
  await flushPromises();
  expect(wrapper.find('.summary-column').findAll(':scope > *').map(node => node.classes()[0])).toEqual(['summary-card', 'rate-card']);
  expect(wrapper.find('.rate-card').text()).toContain('1 CAD = USD');
  expect((wrapper.find('.rate-card input[type="number"]').element as HTMLInputElement).value).toBe('0.72');
  expect(wrapper.find('.rate-card input[type="number"]').attributes('step')).toBe('0.01');
  await wrapper.find('#agent-name').setValue('Test Agent');
  await wrapper.find('.operator-field select').setValue('Cole');
  await wrapper.find('.origin-field input').setValue('YVR');
  await wrapper.find('.destination-field input').setValue('LAX');
  const cost = wrapper.findAll('.charges-grid .line-panel')[0];
  await cost.find('select').setValue('CAD');
  await cost.findAll('input')[0].setValue('成本');
  await cost.findAll('input')[1].setValue('100');
  const price = wrapper.findAll('.charges-grid .line-panel')[1];
  await price.findAll('input')[0].setValue('售价');
  await price.findAll('input')[1].setValue('200');
  expect(wrapper.find('.summary-card').text()).toContain('成本总额US$72.46');
  await wrapper.find('.rate-card input[type="number"]').setValue('0.725');
  await wrapper.find('.rate-card input[type="number"]').trigger('blur');
  expect((wrapper.find('.rate-card input[type="number"]').element as HTMLInputElement).value).toBe('0.73');
  expect(wrapper.find('.summary-card').text()).toContain('成本总额US$73.00');
  await wrapper.find('.rate-card input[type="number"]').setValue('0.8');
  expect(wrapper.find('.summary-card').text()).toContain('成本总额US$80.00');
  expect(wrapper.find('.summary-card').text()).toContain('预计利润US$120.00');
  await wrapper.find('.form-actions .primary').trigger('click');
  await flushPromises();
  expect(submitted.operator).toBe('Cole');
  expect(submitted.rate).toEqual({ usdCad: '1.25', date: '2026-12-03', source: '手动' });
  expect(wrapper.find('.document-notes').text()).toContain('1 CAD = 0.80 USD');
  expect(wrapper.find('.document-grid').text()).toContain('操作Cole');
  await wrapper.find('.detail-heading .subtle').trigger('click');
  expect((wrapper.find('.rate-card input[type="number"]').element as HTMLInputElement).value).toBe('0.80');
  expect((wrapper.find('.operator-field select').element as HTMLSelectElement).value).toBe('Cole');
  wrapper.unmount();
});

it('报价的币种决定整份报价币种并同步所有售价行', async () => {
  let submitted: any;
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    let body: any;
    if (path === '/api/rate') body = { usdCad: '1.38', date: '2026-12-03', source: 'Valet' };
    else if (path === '/api/quotes' && options.method === 'POST') {
      submitted = JSON.parse(options.body);
      body = { ...submitted, id: 'q1', code: '2026120301' };
    } else if (path === '/api/quotes') body = submitted ? [{ ...submitted, id: 'q1', code: '2026120301' }] : [];
    else throw new Error(`Unexpected request: ${path}`);
    return { ok: true, json: async () => body };
  }));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('.page-heading .primary').trigger('click');
  await flushPromises();

  expect(wrapper.find('.form-grid').text()).not.toContain('报价币种');
  const pricePanel = wrapper.findAll('.charges-grid .line-panel')[1];
  expect((pricePanel.find('select').element as HTMLSelectElement).disabled).toBe(false);
  await pricePanel.find('.text-button').trigger('click');
  expect(pricePanel.findAll('select')).toHaveLength(2);
  await pricePanel.findAll('select')[1].setValue('CAD');
  expect(pricePanel.findAll('select').map(select => (select.element as HTMLSelectElement).value)).toEqual(['CAD', 'CAD']);
  expect(pricePanel.find('.panel-head p').exists()).toBe(false);
  await pricePanel.find('.text-button').trigger('click');
  expect(pricePanel.findAll('select').map(select => (select.element as HTMLSelectElement).value)).toEqual(['CAD', 'CAD', 'CAD']);
  await pricePanel.findAll('.remove-line')[2].trigger('click');

  await wrapper.find('#agent-name').setValue('Test Agent');
  await wrapper.find('.origin-field input').setValue('YVR');
  await wrapper.find('.destination-field input').setValue('LAX');
  const costPanel = wrapper.findAll('.charges-grid .line-panel')[0];
  await costPanel.find('select').setValue('USD');
  await costPanel.findAll('input')[0].setValue('运费');
  await costPanel.findAll('input')[1].setValue('100');
  await pricePanel.findAll('input')[0].setValue('运费');
  await pricePanel.findAll('input')[1].setValue('200');
  await pricePanel.findAll('input')[4].setValue('操作费');
  await pricePanel.findAll('input')[5].setValue('20');
  expect(wrapper.find('.summary-card').text()).toContain('售价总额$220.00成本总额$138.00预计利润$82.00');
  await wrapper.find('.form-actions .primary').trigger('click');
  await flushPromises();
  expect(submitted.currency).toBe('CAD');
  expect(submitted.prices.map((item: any) => item.currency)).toEqual(['CAD', 'CAD']);
  expect(submitted.costs[0].currency).toBe('USD');
  wrapper.unmount();
});

it('网页可新建报价、查看内部存档、标记成交并下载 PDF', async () => {
  const quotes: any[] = [];
  const createObjectURL = vi.fn(() => 'blob:pdf');
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    let body: any;
    if (path === '/api/rate') body = { usdCad: '1.38', date: '2026-12-01', source: 'Valet' };
    else if (path === '/api/quotes' && options.method === 'POST') {
      expect(options.headers.get('Content-Type')).toBe('application/json');
      body = { ...JSON.parse(options.body), id: 'q1', code: '2026120101' };
      quotes.splice(0, quotes.length, body);
    } else if (path === '/api/quotes') body = quotes;
    else if (path === '/api/quotes/q1/pdf') return { ok: true, blob: async () => new Blob(['%PDF-']), headers: new Headers({ 'Content-Disposition': "attachment; filename*=UTF-8''My%20Quote.pdf" }) };
    else if (path.endsWith('/outcome')) { quotes[0].outcome = JSON.parse(options.body).outcome; body = quotes[0]; }
    else throw new Error(`Unexpected request: ${path}`);
    return { ok: !body.error, json: async () => body };
  }));
  const wrapper = mount(App);
  await flushPromises();
  expect(wrapper.find('.topbar').text()).toBe('工作台 › 报价记录');
  expect(wrapper.find('.page-heading h1').text()).toBe('报价记录');
  expect(wrapper.find('.page-heading p').exists()).toBe(false);
  expect(wrapper.find('th').text()).toBe('报价编号');
  expect(wrapper.findAll('th').some(cell => cell.text() === '报价日期')).toBe(true);
  expect(wrapper.find('.brand-logo').attributes('src')).toContain('tc-international-logo.png');
  expect(wrapper.find('.brand-logo').attributes('alt')).toBe('TC International Logistics');
  expect(wrapper.find('.sidebar-bottom').exists()).toBe(false);
  await wrapper.find('.page-heading .primary').trigger('click');
  await flushPromises();
  expect(wrapper.find('.feedback[role="status"]').exists()).toBe(false);
  expect(wrapper.find('.form-heading p').exists()).toBe(false);
  expect(wrapper.findAll('.form-main .form-panel')).toHaveLength(1);
  expect(wrapper.find('.summary-column .rate-card').exists()).toBe(true);
  expect(wrapper.find('.form-grid').text()).not.toContain('有效期');
  expect(wrapper.find('.rate-source').exists()).toBe(false);
  expect(wrapper.find('.summary-card p').exists()).toBe(false);
  expect(wrapper.find('.summary-margin strong').exists()).toBe(true);
  await wrapper.find('#agent-name').setValue('Test Agent');
  await wrapper.find('.origin-field input').setValue('YVR');
  await wrapper.find('.destination-field input').setValue('LAX');
  const lines = wrapper.findAll('.charges-grid input');
  await lines[0].setValue('运费');
  await lines[1].setValue('138');
  await lines[4].setValue('运费');
  await lines[5].setValue('200');
  await lines[2].setValue('2');
  expect((lines[3].element as HTMLInputElement).value).toBe('276.00');
  expect(wrapper.find('.summary-card').text()).toContain('成本总额US$276.00');
  await lines[2].setValue('1');
  await wrapper.find('.form-actions .primary').trigger('click');
  await flushPromises();
  expect(quotes[0].costs[0].quantity).toBe(1);
  expect(quotes[0].costs[0].unitPrice).toBe(138);
  expect(wrapper.text()).toContain('内部报价存档');
  expect(wrapper.find('.document-logo').attributes('src')).toBe(wrapper.find('.brand-logo').attributes('src'));
  expect(wrapper.text()).not.toContain('预留位置');
  expect(wrapper.find('.document-title p').exists()).toBe(false);
  expect(wrapper.find('.outcome-toolbar p').exists()).toBe(false);
  expect(wrapper.find('.document-code-number small').text()).toBe('报价编号');
  expect(wrapper.find('.document-code-number strong').text()).toBe('2026120101');
  expect(wrapper.findAll('.document-grid > div')).toHaveLength(4);
  expect(wrapper.find('.document-grid').text()).not.toContain('有效期');
  expect(wrapper.findAll('.document-charges > .detail-block').map(block => block.find('h3').text())).toEqual(['成本明细', '报价明细']);
  expect(wrapper.find('.detail-table').findAll('th').map(cell => cell.text())).toEqual(['费用类目', '币种', '数量', '单价', '总金额']);
  expect(readFileSync('web/styles.css', 'utf8')).toMatch(/\.document-charges \.detail-table th, \.document-charges \.detail-table td \{[^}]*text-align: center/);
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
  await flushPromises();
  expect(fetch).toHaveBeenCalledWith('/api/quotes/q1/pdf');
  expect(createObjectURL).toHaveBeenCalledOnce();
  expect(click).toHaveBeenCalledOnce();
  expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe('My Quote.pdf');
  expect(wrapper.find('[role="status"]').text()).toContain('PDF 已下载');
  await wrapper.find('.detail-heading .subtle').trigger('click');
  expect(wrapper.text()).toContain('编辑报价');
  wrapper.unmount();
});

it('报价记录在代理右侧显示操作，并可按操作与其他条件组合筛选', async () => {
  const records = [
    { id: 'a1', code: '2026120201', name: 'Alpha', operator: 'Aaron', origin: 'YVR', destination: 'LAX', mode: '海运', quoteDate: '2026-12-02', outcome: 'won' },
    { id: 'a2', code: '2026120202', name: 'Alpha', operator: 'Cole', origin: 'YYZ', destination: 'NRT', mode: '空运', quoteDate: '2026-12-02', outcome: 'lost' },
    { id: 'a3', code: '2026120204', name: 'ALPHA', operator: 'Aaron', origin: 'YYZ', destination: 'LAX', mode: '空运', quoteDate: '2026-12-02', outcome: 'won' },
    { id: 'b1', code: '2026120203', name: 'Beta', origin: 'YVR', destination: 'LAX', mode: '海运', quoteDate: '2026-12-02', outcome: null },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => records })));
  const wrapper = mount(App);
  await flushPromises();

  const agent = wrapper.find('select[aria-label="筛选代理"]');
  const operator = wrapper.find('select[aria-label="筛选操作"]');
  const mode = wrapper.find('select[aria-label="筛选运输方式"]');
  const outcome = wrapper.find('select[aria-label="筛选成交结果"]');
  expect(wrapper.findAll('.filters select').map(select => select.attributes('aria-label'))).toEqual(['筛选代理', '筛选操作', '筛选运输方式', '筛选成交结果']);
  expect(wrapper.findAll('th').map(cell => cell.text()).slice(0, 4)).toEqual(['报价编号', '代理', '操作', '路线']);
  expect(agent.findAll('option').map(option => option.text())).toEqual(['全部代理', 'Alpha', 'Beta']);
  expect(operator.findAll('option').map(option => option.text())).toEqual(['全部操作', 'Aaron', 'Cole', '未指定']);
  expect(wrapper.findAll('tbody tr')).toHaveLength(4);
  expect(wrapper.findAll('tbody tr')[0].findAll('td')[2].text()).toBe('Aaron');
  expect(wrapper.findAll('tbody tr')[3].findAll('td')[2].text()).toBe('—');
  await agent.setValue('Alpha');
  expect(wrapper.findAll('tbody tr')).toHaveLength(3);
  expect(wrapper.find('.panel-head p').text()).toContain('3');

  await operator.setValue('Aaron');
  expect(wrapper.findAll('tbody tr')).toHaveLength(2);
  await mode.setValue('海运');
  expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  expect(wrapper.find('tbody tr').text()).toContain('2026120201');
  await outcome.setValue('lost');
  expect(wrapper.find('.empty').text()).toBe('暂无符合条件的报价');
  expect(wrapper.find('.empty').attributes('colspan')).toBe('8');

  await outcome.setValue('won');
  await wrapper.find('.search-box input').setValue('YVR');
  expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  await agent.setValue('');
  await outcome.setValue('');
  await operator.setValue('');
  expect(wrapper.findAll('tbody tr')).toHaveLength(2);
  await operator.setValue('unassigned');
  expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  expect(wrapper.find('tbody tr').text()).toContain('2026120203');
  await mode.setValue('');
  await wrapper.find('.search-box input').setValue('');
  await operator.setValue('Cole');
  expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  expect(wrapper.find('tbody tr').text()).toContain('2026120202');
  wrapper.unmount();
});

it('新建报价提示已有代理，并将不同大小写的输入保存为同一名称', async () => {
  const records: any[] = [
    { id: 'old-1', code: '2026120101', name: 'STAR', origin: 'YVR', destination: 'LAX', mode: '海运', quoteDate: '2026-12-01', outcome: null },
    { id: 'old-2', code: '2026120102', name: 'Star', origin: 'YYZ', destination: 'NRT', mode: '空运', quoteDate: '2026-12-01', outcome: null },
    { id: 'old-3', code: '2026120103', name: 'Other', origin: 'YVR', destination: 'LAX', mode: '海运', quoteDate: '2026-12-01', outcome: null },
  ];
  let submittedName = '';
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    let body: any;
    if (path === '/api/rate') body = { usdCad: '1.38', date: '2026-12-02', source: 'Valet' };
    else if (path === '/api/quotes' && options.method === 'POST') {
      body = { ...JSON.parse(options.body), id: 'new', code: '2026120201' };
      submittedName = body.name;
      records.unshift(body);
    } else if (path === '/api/quotes') body = records;
    else throw new Error(`Unexpected request: ${path}`);
    return { ok: true, json: async () => body };
  }));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('.page-heading .primary').trigger('click');
  await flushPromises();

  const nameInput = wrapper.find('#agent-name');
  const toggle = wrapper.find('.agent-toggle');
  expect(toggle.text()).toBe('');
  expect(toggle.attributes('aria-label')).toBe('显示已录入代理');
  expect(wrapper.find('#agent-options').exists()).toBe(false);
  await toggle.trigger('click');
  expect(wrapper.findAll('.agent-option').map(option => option.text())).toEqual(['Other', 'STAR']);
  await wrapper.findAll('.agent-option')[1].trigger('click');
  expect((nameInput.element as HTMLInputElement).value).toBe('STAR');
  expect(wrapper.find('#agent-options').exists()).toBe(false);
  await nameInput.setValue('star');
  expect(wrapper.findAll('.agent-option').map(option => option.text())).toEqual(['STAR']);
  await nameInput.trigger('keydown', { key: 'ArrowDown' });
  await nameInput.trigger('keydown', { key: 'Enter' });
  expect((nameInput.element as HTMLInputElement).value).toBe('STAR');
  await nameInput.setValue(' star ');
  await wrapper.find('.agent-combobox').trigger('focusout');
  expect((nameInput.element as HTMLInputElement).value).toBe('STAR');
  await nameInput.setValue('unknown');
  expect(wrapper.find('.agent-empty').text()).toBe('没有匹配的代理');
  await wrapper.find('.agent-toggle').trigger('click');
  expect(wrapper.findAll('.agent-option').map(option => option.text())).toEqual(['Other', 'STAR']);
  await nameInput.setValue('sTaR');
  await wrapper.find('.origin-field input').setValue('YVR');
  await wrapper.find('.destination-field input').setValue('LAX');
  const lines = wrapper.findAll('.charges-grid input');
  await lines[0].setValue('运费');
  await lines[1].setValue('100');
  await lines[4].setValue('运费');
  await lines[5].setValue('200');
  await wrapper.find('.form-actions .primary').trigger('click');
  await flushPromises();
  expect(submittedName).toBe('STAR');
  expect(wrapper.find('.document-grid').text()).toContain('STAR');
  wrapper.unmount();
});

it('报价详情须确认后才删除，成功后返回列表', async () => {
  const records: any[] = [{
    id: 'quote-1', code: '2026120201', name: 'STAR', quoteDate: '2026-12-02', mode: '海运',
    origin: 'YVR', destination: 'LAX', validUntil: '', notes: '', currency: 'USD', outcome: null,
    rate: { usdCad: '1.38', date: '2026-12-02', source: '手动' },
    costs: [{ id: 'cost-1', category: '运费', currency: 'USD', amount: '100' }],
    prices: [{ id: 'price-1', category: '运费', currency: 'USD', amount: '200' }],
  }];
  const confirmDelete = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirmDelete);
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: any = {}) => {
    if (path === '/api/quotes' && !options.method) return { ok: true, json: async () => [...records] };
    if (path === '/api/quotes/quote-1' && options.method === 'DELETE') {
      records.splice(0, 1);
      return { ok: true, json: async () => ({ deleted: true }) };
    }
    throw new Error(`Unexpected request: ${path}`);
  }));
  const wrapper = mount(App);
  await flushPromises();
  await wrapper.find('select[aria-label="筛选代理"]').setValue('STAR');
  await wrapper.find('.record-link').trigger('click');
  await wrapper.find('.detail-heading .danger').trigger('click');
  expect(confirmDelete).toHaveBeenCalledWith('确定删除报价 2026120201？删除后无法恢复。');
  expect(wrapper.find('.detail-heading h1').text()).toBe('报价详情');
  expect(vi.mocked(fetch).mock.calls.filter(([path]) => path === '/api/quotes/quote-1')).toHaveLength(0);

  await wrapper.find('.detail-heading .danger').trigger('click');
  await flushPromises();
  expect(fetch).toHaveBeenCalledWith('/api/quotes/quote-1', expect.objectContaining({ method: 'DELETE' }));
  expect(wrapper.find('.page-heading h1').text()).toBe('报价记录');
  expect(wrapper.find('.empty').text()).toBe('暂无符合条件的报价');
  expect((wrapper.find('select[aria-label="筛选代理"]').element as HTMLSelectElement).value).toBe('');
  expect(wrapper.find('[role="status"]').text()).toContain('报价 2026120201 已删除');
  wrapper.unmount();
});
