import { CURRENCIES, DEMO_RATES, MODES, blankQuote, makeQuoteCode, money, outcomeLabel, percent, quoteTotals, sampleQuotes, todayVancouver } from './model.mjs';

const STORAGE_KEY = 'freight-quote-demo-v1';
const app = document.querySelector('#app');
const state = { view: 'list', selectedId: null, draft: null, query: '', mode: '全部方式', outcome: '全部结果', error: '' };

function loadQuotes() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(quote => ({ ...quote, type: '代理', outcome: quote.outcome === 'won' || quote.outcome === 'lost' ? quote.outcome : null }));
    }
  } catch { /* Use sample data if browser storage is unavailable. */ }
  return sampleQuotes();
}

let quotes = loadQuotes();

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(quotes)); }
  catch { state.error = '浏览器未允许本地保存；本次操作仅在当前页面有效。'; }
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function selectedQuote() { return quotes.find(quote => quote.id === state.selectedId); }
function outcomeClass(outcome) { return outcome === 'won' ? 'won' : outcome === 'lost' ? 'lost' : 'pending'; }
function input(label, field, value, type = 'text', options = '') {
  return `<label class="field"><span>${label}</span><input type="${type}" data-field="${field}" value="${esc(value)}" ${options}></label>`;
}
function select(label, field, value, options) {
  return `<label class="field"><span>${label}</span><span class="select-wrap"><select data-field="${field}">${options.map(option => {
    const choice = typeof option === 'string' ? { value: option, label: option } : option;
    return `<option value="${esc(choice.value)}" ${choice.value === value ? 'selected' : ''}>${esc(choice.label)}</option>`;
  }).join('')}</select></span></label>`;
}
function currencyChoices(selected) {
  const choices = CURRENCIES.map(value => ({ value, label: value }));
  if (selected && !CURRENCIES.includes(selected)) choices.push({ value: selected, label: `${selected}（历史报价）` });
  return choices;
}
function currencyOptions(selected) {
  return currencyChoices(selected).map(({ value, label }) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
}
function rateNote() {
  return `<div class="demo-note"><span class="note-icon">i</span><span><strong>演示汇率</strong> · 固定示例数据，不代表实时或实际结汇汇率。1 USD = 1.38 CAD</span></div>`;
}
function usedRateText(quote) {
  const used = new Set([quote.currency, ...quote.costs.map(line => line.currency), ...quote.prices.map(line => line.currency)]);
  return [...used].filter(currency => currency !== 'CAD').map(currency => `1 ${currency} = ${DEMO_RATES[currency]} CAD`).join(' · ') || '无需换算';
}

function shell(content) {
  const listActive = state.view === 'list' || state.view === 'detail';
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark">TC</div><strong class="brand-wordmark">QUOTE STUDIO</strong></div>
      <div class="sidebar-section">工作区</div>
      <nav aria-label="主导航">
        <button class="nav-item ${listActive ? 'active' : ''}" data-action="list"><svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9h17M8 13h4M8 16.5h8"/></svg>报价记录</button>
        <button class="nav-item ${state.view === 'form' && !state.selectedId ? 'active' : ''}" data-action="new"><span class="nav-icon">＋</span>新建报价</button>
      </nav>
      <div class="sidebar-bottom"><div class="demo-badge"><span></span> DEMO MODE</div><p>本地演示数据<br>仅用于预览操作流程</p></div>
    </aside>
    <main class="workspace">
      <header class="topbar"><div class="breadcrumb">工作区 <span>/</span> ${state.view === 'list' ? '报价记录' : state.view === 'form' ? (state.selectedId ? '编辑报价' : '新建报价') : '报价详情'}</div></header>
      <div class="page">${content}</div>
    </main>`;
}

function renderList() {
  const filtered = quotes.filter(quote => {
    const matchText = `${quote.code} ${quote.name} ${quote.origin} ${quote.destination}`.toLowerCase().includes(state.query.toLowerCase());
    const matchOutcome = state.outcome === '全部结果' || (state.outcome === '待标记' ? !quote.outcome : quote.outcome === state.outcome);
    return matchText && (state.mode === '全部方式' || quote.mode === state.mode) && matchOutcome;
  }).sort((a, b) => b.quoteDate.localeCompare(a.quoteDate) || b.code.localeCompare(a.code));
  shell(`
    <section class="page-heading"><div><div class="eyebrow">SALES WORKSPACE</div><h1>报价记录</h1><p>创建、查找并管理每一份货运报价。</p></div><button class="button primary" data-action="new"><span>＋</span> 新建报价</button></section>
    <section class="panel list-panel"><div class="panel-head"><div><h2>全部报价</h2><p>共 ${filtered.length} 份匹配记录</p></div><button class="text-button" data-action="reset">重置演示数据</button></div>
      <div class="filters"><label class="search-box"><span>⌕</span><input id="quote-search" type="search" placeholder="搜索代理、编号或路线" value="${esc(state.query)}" aria-label="搜索报价"></label><span class="select-wrap filter-select"><select id="mode-filter" aria-label="筛选运输方式">${['全部方式', ...MODES].map(option => `<option ${option === state.mode ? 'selected' : ''}>${option}</option>`).join('')}</select></span><span class="select-wrap filter-select"><select id="outcome-filter" aria-label="筛选成交结果">${[['全部结果', '全部结果'], ['won', '已成交'], ['lost', '未成交'], ['待标记', '待标记']].map(([value, label]) => `<option value="${value}" ${value === state.outcome ? 'selected' : ''}>${label}</option>`).join('')}</select></span></div>
      <div class="table-scroll"><table><thead><tr><th>报价编号 / 名称</th><th>运输路线</th><th>方式</th><th>报价日期</th><th>成交结果</th><th>售价</th><th>利润率</th><th></th></tr></thead><tbody>${filtered.map(quote => {
        const totals = quoteTotals(quote);
        return `<tr><td><button class="record-link" data-action="detail" data-id="${esc(quote.id)}">${esc(quote.code)}</button><div class="subline">${esc(quote.name)} <span class="dot">·</span> 代理</div></td><td><strong>${esc(quote.origin)}</strong><span class="route-line">—</span><strong>${esc(quote.destination)}</strong></td><td><span class="mode-tag ${quote.mode === '海运' ? 'sea' : quote.mode === '空运' ? 'air' : 'road'}">${esc(quote.mode)}</span></td><td>${esc(quote.quoteDate)}</td><td><span class="outcome-tag ${outcomeClass(quote.outcome)}">${outcomeLabel(quote.outcome)}</span></td><td class="num">${money(totals.price, quote.currency)}</td><td><span class="margin-pill ${totals.profit < 0 ? 'negative' : ''}">${percent(totals.margin)}</span></td><td><button class="row-open" data-action="detail" data-id="${esc(quote.id)}" aria-label="查看 ${esc(quote.code)}">›</button></td></tr>`;
      }).join('') || `<tr><td colspan="8" class="empty">没有匹配的报价。可以调整搜索条件或新建报价。</td></tr>`}</tbody></table></div>
    </section>${rateNote()}`);
}

function lineEditor(side, title, hint, lines) {
  return `<section class="panel line-panel"><div class="panel-head"><div><h2>${title}</h2><p>${hint}</p></div><button class="button subtle small" data-action="add-line" data-side="${side}">＋ 添加项目</button></div>
    ${lines.map((line, index) => `<div class="line-row"><div class="line-row-top"><span>项目 ${String(index + 1).padStart(2, '0')}</span><button class="remove-line" data-action="remove-line" data-side="${side}" data-id="${esc(line.id)}" ${lines.length === 1 ? 'disabled' : ''} aria-label="删除此项目">×</button></div><label class="mobile-label">费用类目<input data-side="${side}" data-line-id="${esc(line.id)}" data-prop="category" value="${esc(line.category)}" placeholder="例如：${side === 'costs' ? '海运费' : '运费报价'}" aria-label="${title}第${index + 1}项类目"></label><div class="line-amounts"><label class="mobile-label">货币<span class="select-wrap"><select data-side="${side}" data-line-id="${esc(line.id)}" data-prop="currency" ${side === 'prices' ? 'disabled' : ''} aria-label="${title}第${index + 1}项货币">${currencyOptions(side === 'prices' ? state.draft.currency : line.currency)}</select></span></label><label class="mobile-label">金额（整票）<input type="number" min="0" step="0.01" data-side="${side}" data-line-id="${esc(line.id)}" data-prop="amount" value="${esc(line.amount)}" placeholder="0.00" aria-label="${title}第${index + 1}项金额"></label></div></div>`).join('')}
  </section>`;
}

function renderForm() {
  const q = state.draft;
  const totals = quoteTotals(q);
  const legacyCurrencies = [...new Set([q.currency, ...q.costs.map(line => line.currency), ...q.prices.map(line => line.currency)])].filter(currency => !CURRENCIES.includes(currency));
  shell(`<div class="back-line"><button class="back-button" data-action="${state.selectedId ? 'detail' : 'list'}" ${state.selectedId ? `data-id="${esc(state.selectedId)}"` : ''}>‹ 返回${state.selectedId ? '详情' : '报价记录'}</button></div>
    <section class="page-heading form-heading"><div><div class="eyebrow">${state.selectedId ? 'EDIT QUOTE' : 'NEW QUOTE'}</div><h1>${state.selectedId ? '编辑报价' : '新建报价'}</h1><p>${state.selectedId ? `报价编号 ${esc(q.code)} · 修改不会改变编号` : '填写基本信息及费用，实时查看利润。'}</p></div><span class="step-pill">内部报价 · 演示版</span></section>
    <div class="form-layout"><div class="form-main">
      <section class="panel form-panel"><div class="panel-head"><div><h2>基本信息</h2><p>先确认代理、路线与有效期</p></div><div class="section-index">01</div></div>
        <div class="form-grid">${input('代理', 'name', q.name, 'text', 'placeholder="请输入代理名称" required')}${input('报价日期', 'quoteDate', q.quoteDate, 'date', 'required')}${select('运输方式', 'mode', q.mode, MODES)}${select('报价币种', 'currency', q.currency, currencyChoices(q.currency))}${input('起运地', 'origin', q.origin, 'text', 'placeholder="例如 YVR" required')}${input('目的地', 'destination', q.destination, 'text', 'placeholder="例如 GRU" required')}${input('有效期至', 'validUntil', q.validUntil, 'date')}</div>
        <label class="field notes-field"><span>备注</span><textarea data-field="notes" rows="3" placeholder="例如货型、服务范围或附加说明">${esc(q.notes)}</textarea></label>
      </section>
      <div class="charges-grid">${lineEditor('costs', '成本项目', '录入从承运商或供应商取得的成本', q.costs)}
      ${lineEditor('prices', '报出价格', '所有售价项目统一使用报价币种', q.prices)}</div>
      ${legacyCurrencies.length ? `<div class="legacy-note">这份旧报价使用了 ${esc(legacyCurrencies.join('、'))}。原金额会保留；新项目请选 USD 或 CAD。</div>` : ''}
      ${rateNote()}
      <div class="form-actions"><button class="button subtle" data-action="${state.selectedId ? 'detail' : 'list'}" ${state.selectedId ? `data-id="${esc(state.selectedId)}"` : ''}>取消</button><button class="button primary" data-action="save">保存报价</button></div>
    </div><aside class="summary-column"><div class="summary-card"><div class="summary-kicker">LIVE PREVIEW</div><h2>报价概览</h2><div class="summary-route"><span id="summary-origin">${esc(q.origin || '起运地')}</span><span class="summary-route-line"></span><span id="summary-destination">${esc(q.destination || '目的地')}</span></div><div class="summary-divider"></div><div class="summary-row"><span>售价总额</span><strong id="summary-price">${money(totals.price, q.currency)}</strong></div><div class="summary-row"><span>成本总额</span><strong id="summary-cost">${money(totals.cost, q.currency)}</strong></div><div class="summary-divider"></div><div class="summary-profit"><span>预计利润</span><strong id="summary-profit">${money(totals.profit, q.currency)}</strong></div><div class="summary-margin">利润率 <strong id="summary-margin">${percent(totals.margin)}</strong></div><p>金额仅按演示汇率换算，供界面体验。</p></div></aside></div>
    ${state.error ? `<div class="toast" role="alert">${esc(state.error)}</div>` : ''}`);
}

function detailLines(title, lines, converted, currency) {
  return `<div class="detail-block"><h3>${title}</h3><div class="detail-table-wrap"><table class="detail-table"><thead><tr><th>费用类目</th><th>原币金额</th><th>折合 ${currency}</th></tr></thead><tbody>${lines.map((line, i) => `<tr><td>${esc(line.category)}</td><td>${money(Number(line.amount), line.currency)}</td><td>${money(converted[i], currency)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function renderDetail() {
  const q = selectedQuote();
  if (!q) { state.view = 'list'; renderList(); return; }
  const totals = quoteTotals(q);
  shell(`<div class="back-line no-print"><button class="back-button" data-action="list">‹ 返回报价记录</button></div>
    <section class="page-heading detail-heading no-print"><div><div class="eyebrow">QUOTE DETAILS</div><h1>报价详情</h1><p>查看报价内容、利润与存档信息。</p></div><div class="heading-actions"><button class="button subtle" data-action="edit" data-id="${esc(q.id)}">编辑报价</button><button class="button primary" data-action="print">导出 PDF</button></div></section>
    <section class="outcome-toolbar no-print" aria-label="成交结果"><div><strong>成交结果</strong><p>确认后在这里标记，方便以后查阅。</p></div><div class="outcome-actions"><button type="button" class="outcome-choice ${q.outcome === 'won' ? 'selected won' : ''}" data-action="outcome" data-outcome="won" aria-pressed="${q.outcome === 'won'}">已成交</button><button type="button" class="outcome-choice ${q.outcome === 'lost' ? 'selected lost' : ''}" data-action="outcome" data-outcome="lost" aria-pressed="${q.outcome === 'lost'}">未成交</button><button type="button" class="outcome-clear" data-action="outcome" data-outcome="" ${!q.outcome ? 'disabled' : ''}>清除标记</button></div></section>
    <article class="document"><div class="document-top"><div class="logo-placeholder"><span>＋</span><small>公司 LOGO 预留位置</small></div><div class="document-title"><span>INTERNAL QUOTATION</span><h2>内部报价存档</h2><p>仅供公司内部查阅 · DEMO</p></div></div>
      <div class="document-code"><span>报价编号</span><strong>${esc(q.code)}</strong><span class="outcome-tag ${outcomeClass(q.outcome)}">${outcomeLabel(q.outcome)}</span></div>
      <div class="document-grid"><div><small>代理</small><strong>${esc(q.name)}</strong></div><div><small>运输方式</small><strong>${esc(q.mode)}</strong><span>${esc(q.origin)} → ${esc(q.destination)}</span></div><div><small>报价日期</small><strong>${esc(q.quoteDate)}</strong><span>有效期至 ${esc(q.validUntil || '未填写')}</span></div><div><small>报价币种</small><strong>${esc(q.currency)}</strong><span>成本按演示汇率折算</span></div></div>
      <div class="document-route"><div><small>ORIGIN</small><strong>${esc(q.origin)}</strong></div><span>→</span><div><small>DESTINATION</small><strong>${esc(q.destination)}</strong></div></div>
      ${detailLines('成本明细', q.costs, totals.costs, q.currency)}
      ${detailLines('报出价格', q.prices, totals.prices, q.currency)}
      <div class="document-totals"><div><span>售价总额</span><strong>${money(totals.price, q.currency)}</strong></div><div><span>成本总额</span><strong>${money(totals.cost, q.currency)}</strong></div><div class="total-highlight"><span>预计利润</span><strong>${money(totals.profit, q.currency)}</strong></div><div><span>利润率</span><strong>${percent(totals.margin)}</strong></div></div>
      ${q.notes ? `<div class="document-notes"><h3>备注</h3><p>${esc(q.notes)}</p></div>` : ''}
      <div class="document-footer"><span>演示汇率：${esc(usedRateText(q))}</span><span>本文件为内部演示存档，不代表正式报价。</span></div>
    </article><div class="detail-bottom no-print"><span>此页包含成本与利润，请仅供内部存档。</span><button class="button primary" data-action="print">导出 PDF</button></div>`);
}

function render() {
  state.error = '';
  if (state.view === 'form') renderForm();
  else if (state.view === 'detail') renderDetail();
  else renderList();
}

function updateSummary() {
  if (state.view !== 'form') return;
  const q = state.draft;
  const totals = quoteTotals(q);
  for (const [id, value] of Object.entries({
    'summary-origin': q.origin || '起运地', 'summary-destination': q.destination || '目的地',
    'summary-price': money(totals.price, q.currency), 'summary-cost': money(totals.cost, q.currency),
    'summary-profit': money(totals.profit, q.currency), 'summary-margin': percent(totals.margin),
  })) document.getElementById(id).textContent = value;
}

function validate(q) {
  if (!q.name.trim() || !q.origin.trim() || !q.destination.trim() || !q.quoteDate) return '请填写名称、报价日期、起运地和目的地。';
  if (q.validUntil && q.validUntil < q.quoteDate) return '有效期不能早于报价日期。';
  for (const line of [...q.costs, ...q.prices]) {
    if (!line.category.trim() || line.amount === '' || !Number.isFinite(Number(line.amount)) || Number(line.amount) < 0) return '请填写每个项目的类目和不小于零的金额。';
  }
  return '';
}

function saveQuote() {
  const q = state.draft;
  const error = validate(q);
  if (error) { state.error = error; renderForm(); return; }
  const saved = structuredClone(q);
  saved.type = '代理';
  saved.costs = saved.costs.map(line => ({ ...line, amount: Number(line.amount) }));
  saved.prices = saved.prices.map(line => ({ ...line, currency: saved.currency, amount: Number(line.amount) }));
  if (state.selectedId) quotes = quotes.map(existing => existing.id === state.selectedId ? saved : existing);
  else {
    saved.id = crypto.randomUUID();
    saved.code = makeQuoteCode(saved, todayVancouver(), quotes.map(existing => existing.code));
    quotes.unshift(saved);
  }
  persist();
  state.selectedId = saved.id;
  state.draft = null;
  state.view = 'detail';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function printQuote() {
  const quote = selectedQuote();
  if (!quote) return;
  const previousTitle = document.title;
  document.title = quote.code;
  window.addEventListener('afterprint', () => { document.title = previousTitle; }, { once: true });
  window.print();
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, id, side } = control.dataset;
  if (action === 'list') { state.view = 'list'; state.selectedId = null; render(); }
  if (action === 'new') { state.view = 'form'; state.selectedId = null; state.draft = blankQuote(); render(); }
  if (action === 'detail') { state.view = 'detail'; state.selectedId = id || state.selectedId; render(); }
  if (action === 'edit') { state.view = 'form'; state.selectedId = id; state.draft = structuredClone(selectedQuote()); render(); }
  if (action === 'outcome') {
    const quote = selectedQuote();
    if (quote) { quote.outcome = control.dataset.outcome || null; persist(); renderDetail(); }
  }
  if (action === 'save') saveQuote();
  if (action === 'add-line') { state.draft[side].push({ id: crypto.randomUUID(), category: '', currency: side === 'prices' ? state.draft.currency : 'USD', amount: '' }); renderForm(); }
  if (action === 'remove-line' && state.draft[side].length > 1) { state.draft[side] = state.draft[side].filter(line => line.id !== id); renderForm(); }
  if (action === 'print') printQuote();
  if (action === 'reset' && window.confirm('重置为初始演示数据？你在浏览器中保存的演示报价将被清除。')) {
    quotes = sampleQuotes(); persist(); state.query = ''; state.mode = '全部方式'; state.outcome = '全部结果'; render();
  }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'quote-search') {
    state.query = target.value;
    const position = target.selectionStart;
    renderList();
    const search = document.getElementById('quote-search');
    search.focus();
    search.setSelectionRange(position, position);
    return;
  }
  if (target.dataset.field && state.draft) {
    const field = target.dataset.field;
    state.draft[field] = target.value;
    if (field === 'currency') {
      state.draft.prices.forEach(line => { line.currency = target.value; });
      renderForm();
    } else updateSummary();
    return;
  }
  if (target.dataset.lineId && state.draft) {
    const line = state.draft[target.dataset.side].find(item => item.id === target.dataset.lineId);
    if (line) line[target.dataset.prop] = target.value;
    updateSummary();
  }
});

document.addEventListener('change', event => {
  if (event.target.id === 'mode-filter') { state.mode = event.target.value; renderList(); }
  if (event.target.id === 'outcome-filter') { state.outcome = event.target.value; renderList(); }
});

render();
