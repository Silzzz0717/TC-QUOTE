<script setup lang="ts">
import { computed, onMounted, ref, toRaw } from 'vue';
import { agentNameKey, canonicalAgentName, cadUsdRate, lineAmount, lineQuantity, lineUnitPrice, normalizeCadUsdRate, usdCadRate, totals, localDate, OPERATORS } from '../src/domain.mjs';
import { api } from './api';
import companyLogo from './assets/tc-international-logo.png';

type Line = { id: string; category: string; currency: string; amount: string; quantity: string; unitPrice: string };
type Quote = { id?: string; code?: string; name: string; operator: string; quoteDate: string; mode: string; origin: string; destination: string; validUntil: string; notes: string; currency: string; outcome: string | null; rate: { usdCad: string; date: string; source: string }; costs: Line[]; prices: Line[] };
const line = (currency = 'USD'): Line => ({ id: crypto.randomUUID(), category: '', currency, amount: '', quantity: '1', unitPrice: '' });
const blank = (): Quote => ({ name: '', operator: '', quoteDate: localDate(), mode: '海运', origin: '', destination: '', validUntil: '', notes: '', currency: 'USD', outcome: null, rate: { usdCad: '', date: localDate(), source: '手动' }, costs: [line()], prices: [line()] });
const quotes = ref<Quote[]>([]), draft = ref<Quote>(blank()), view = ref<'list' | 'form' | 'detail'>('list');
const selectedId = ref(''), search = ref(''), agentFilter = ref(''), operatorFilter = ref(''), modeFilter = ref(''), outcomeFilter = ref('');
const agentOpen = ref(false), agentShowAll = ref(false), agentActiveIndex = ref(-1);
const error = ref(''), notice = ref(''), rateLoading = ref(false), pdfSaving = ref(false);
const rateCadUsd = ref('');
const rateEdited = ref(false);
const backupInput = ref<HTMLInputElement | null>(null);
const selected = computed(() => quotes.value.find(q => q.id === selectedId.value));
const agents = computed(() => {
  const names = new Map<string, string>();
  for (const q of quotes.value) if (!names.has(agentNameKey(q.name))) names.set(agentNameKey(q.name), q.name.trim());
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'zh-CN'));
});
const suggestedAgents = computed(() => {
  const needle = agentShowAll.value ? '' : agentNameKey(draft.value.name);
  return agents.value.filter(name => agentNameKey(name).includes(needle));
});
const filtered = computed(() => quotes.value.filter(q => {
  const needle = search.value.trim().toLocaleLowerCase();
  return (!needle || [q.name, q.code, q.origin, q.destination].some(v => (v || '').toLocaleLowerCase().includes(needle)))
    && (!agentFilter.value || agentNameKey(q.name) === agentNameKey(agentFilter.value))
    && (!operatorFilter.value || (operatorFilter.value === 'unassigned' ? !q.operator : q.operator === operatorFilter.value))
    && (!modeFilter.value || q.mode === modeFilter.value)
    && (!outcomeFilter.value || (outcomeFilter.value === 'pending' ? !q.outcome : q.outcome === outcomeFilter.value));
}));
const preview = computed(() => { try { return totals(draft.value); } catch { return null; } });
const money = (value: string | number, currency: string) => new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(Number(value));
const status = (value: string | null) => value === 'won' ? '已成交' : value === 'lost' ? '未成交' : '待标记';
const statusClass = (value: string | null) => value === 'won' ? 'won' : value === 'lost' ? 'lost' : 'pending';
function clearMessage() { error.value = ''; notice.value = ''; }
async function refresh() {
  quotes.value = await api.list();
  if (agentFilter.value && !agents.value.some(name => agentNameKey(name) === agentNameKey(agentFilter.value))) agentFilter.value = '';
}
async function rate() { rateLoading.value = true; clearMessage(); try { draft.value.rate = await api.fetchRate(); rateCadUsd.value = cadUsdRate(draft.value.rate.usdCad); rateEdited.value = false; } catch { notice.value = '无法获取实时汇率，请手动填写 CAD→USD 汇率和日期'; draft.value.rate.source = '手动'; } finally { rateLoading.value = false; } }
function rateChanged() { rateEdited.value = true; draft.value.rate.usdCad = usdCadRate(rateCadUsd.value); draft.value.rate.source = '手动'; }
function normalizeRateInput() { if (!rateEdited.value) return; rateCadUsd.value = normalizeCadUsdRate(rateCadUsd.value); draft.value.rate.usdCad = usdCadRate(rateCadUsd.value); }
function newQuote() { clearMessage(); agentOpen.value = false; draft.value = blank(); rateCadUsd.value = ''; rateEdited.value = false; view.value = 'form'; void rate(); }
function editQuote(q: Quote) { clearMessage(); agentOpen.value = false; draft.value = structuredClone(toRaw(q)); draft.value.operator ||= ''; rateCadUsd.value = cadUsdRate(draft.value.rate.usdCad); rateEdited.value = false; view.value = 'form'; }
function detail(q: Quote) { clearMessage(); selectedId.value = q.id || ''; view.value = 'detail'; }
function list() { clearMessage(); view.value = 'list'; }
function priceCurrencyChanged(currency: string) { draft.value.currency = currency; for (const item of draft.value.prices) item.currency = currency; }
function normalizeAgent() { draft.value.name = canonicalAgentName(draft.value.name, agents.value); }
function chooseAgent(name: string) { draft.value.name = name; agentOpen.value = false; agentActiveIndex.value = -1; }
function toggleAgents() {
  const close = agentOpen.value && agentShowAll.value;
  agentShowAll.value = true;
  agentActiveIndex.value = -1;
  agentOpen.value = !close;
}
function onAgentInput() { agentShowAll.value = false; agentActiveIndex.value = -1; agentOpen.value = true; }
function onAgentFocusOut(event: FocusEvent) {
  if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) return;
  agentOpen.value = false;
  agentActiveIndex.value = -1;
  normalizeAgent();
}
function onAgentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { agentOpen.value = false; agentActiveIndex.value = -1; return; }
  if (event.key === 'Enter' && agentOpen.value && agentActiveIndex.value >= 0) {
    event.preventDefault();
    chooseAgent(suggestedAgents.value[agentActiveIndex.value]);
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  agentOpen.value = true;
  if (!suggestedAgents.value.length) return;
  const step = event.key === 'ArrowDown' ? 1 : -1;
  agentActiveIndex.value = (agentActiveIndex.value + step + suggestedAgents.value.length) % suggestedAgents.value.length;
}
function addLine(side: 'costs' | 'prices') { draft.value[side].push(line(side === 'prices' ? draft.value.currency : 'USD')); }
function removeLine(side: 'costs' | 'prices', index: number) { if (draft.value[side].length > 1) draft.value[side].splice(index, 1); }
async function save() { clearMessage(); normalizeAgent(); normalizeRateInput(); try { const saved = await api.save(draft.value); await refresh(); detail(saved); notice.value = '报价已保存'; } catch (e: any) { error.value = e.message || '保存失败'; } }
async function setOutcome(value: string | null) { if (!selected.value?.id) return; clearMessage(); try { await api.outcome(selected.value.id, value); await refresh(); } catch (e: any) { error.value = e.message; } }
async function deleteQuote() {
  const quote = selected.value;
  if (!quote?.id || !confirm(`确定删除报价 ${quote.code}？删除后无法恢复。`)) return;
  clearMessage();
  try { await api.deleteQuote(quote.id); await refresh(); selectedId.value = ''; view.value = 'list'; notice.value = `报价 ${quote.code} 已删除`; }
  catch (e: any) { error.value = e.message || '删除报价失败'; }
}
async function exportPdf() { if (!selected.value?.id || pdfSaving.value) return; clearMessage(); pdfSaving.value = true; try { const result = await api.downloadPdf(selected.value.id, `${selected.value.code || 'quote'}.pdf`); if (result === 'saved') notice.value = 'PDF 已保存'; else if (result === 'downloaded') notice.value = 'PDF 已下载；如需选择文件夹，请在浏览器设置中启用“每次下载前询问保存位置”'; } catch (e: any) { error.value = e.message || '保存 PDF 失败'; } finally { pdfSaving.value = false; } }
async function exportBackup() { clearMessage(); try { await api.exportBackup(); notice.value = '备份已下载'; } catch (e: any) { error.value = e.message; } }
function restoreBackup() { backupInput.value?.click(); }
async function importBackup(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ''; if (!file) return; clearMessage(); if (!confirm('导入备份将替换当前全部报价。服务会先保存当前数据库的安全备份。继续吗？')) return; try { const result = await api.restoreBackup(file); await refresh(); view.value = 'list'; notice.value = `已恢复 ${result.count} 份报价；原数据库备份：${result.safetyBackup}`; } catch (e: any) { error.value = e.message; } }
onMounted(async () => { try { await refresh(); } catch (e: any) { error.value = e.message; } });
</script>

<template>
  <aside class="sidebar no-print"><div class="brand"><img class="brand-logo" :src="companyLogo" alt="TC International Logistics"><span class="brand-monogram" aria-hidden="true">TC</span></div><div class="sidebar-section">工作台</div><nav><button class="nav-item" :class="{active:view==='list'}" @click="list">▤　报价记录</button><button class="nav-item" :class="{active:view==='form'}" @click="newQuote">＋　新建报价</button></nav></aside>
  <main class="workspace"><div class="topbar no-print"><div class="breadcrumb">工作台 <span>›</span> {{ view==='list' ? '报价记录' : view==='form' ? '编辑报价' : '报价详情' }}</div></div>
    <div class="page"><div v-if="error" class="feedback error no-print" role="alert">{{ error }}</div><div v-if="notice" class="feedback no-print" role="status">{{ notice }}</div>
      <template v-if="view==='list'"><div class="page-heading"><div><div class="eyebrow">QUOTE MANAGEMENT</div><h1>报价记录</h1></div><button class="button primary" @click="newQuote">＋ 新建报价</button></div>
        <section class="panel"><div class="panel-head"><div><h2>全部报价</h2><p>共 {{ filtered.length }} 份记录</p></div><div class="heading-actions"><button class="button subtle small" @click="exportBackup">导出备份</button><button class="button subtle small" @click="restoreBackup">导入备份</button><input ref="backupInput" class="visually-hidden" type="file" accept=".json,application/json" @change="importBackup"></div></div>
          <div class="filters"><label class="search-box"><span>⌕</span><input v-model="search" placeholder="搜索代理、编号或路线"></label><label class="select-wrap filter-select"><select v-model="agentFilter" aria-label="筛选代理"><option value="">全部代理</option><option v-for="agent in agents" :key="agent" :value="agent">{{ agent }}</option></select></label><label class="select-wrap filter-select"><select v-model="operatorFilter" aria-label="筛选操作"><option value="">全部操作</option><option v-for="operator in OPERATORS" :key="operator" :value="operator">{{ operator }}</option><option value="unassigned">未指定</option></select></label><label class="select-wrap filter-select"><select v-model="modeFilter" aria-label="筛选运输方式"><option value="">全部运输方式</option><option>海运</option><option>空运</option><option>陆运</option></select></label><label class="select-wrap filter-select"><select v-model="outcomeFilter" aria-label="筛选成交结果"><option value="">全部成交结果</option><option value="pending">待标记</option><option value="won">已成交</option><option value="lost">未成交</option></select></label></div>
          <div class="table-scroll"><table><thead><tr><th>报价编号</th><th>代理</th><th>操作</th><th>路线</th><th>运输方式</th><th>报价日期</th><th>成交结果</th><th></th></tr></thead><tbody><tr v-for="q in filtered" :key="q.id"><td><button class="record-link" @click="detail(q)">{{ q.code }}</button></td><td>{{ q.name }}</td><td>{{ q.operator || '—' }}</td><td>{{ q.origin }} → {{ q.destination }}</td><td>{{ q.mode }}</td><td>{{ q.quoteDate }}</td><td><span class="outcome-tag" :class="statusClass(q.outcome)">{{ status(q.outcome) }}</span></td><td><button class="row-open" @click="detail(q)">›</button></td></tr><tr v-if="!filtered.length"><td colspan="8" class="empty">暂无符合条件的报价</td></tr></tbody></table></div></section></template>
      <template v-else-if="view==='form'"><button class="back-button no-print" @click="draft.id && selected ? detail(selected) : list()">← 返回</button><div class="page-heading form-heading"><div><div class="eyebrow">QUOTE EDITOR</div><h1>{{ draft.id ? '编辑报价' : '新建报价' }}</h1></div></div>
        <div class="form-layout"><div class="form-main"><section class="panel form-panel basic-panel">
            <div class="panel-head"><h2>基本信息</h2></div>
            <div class="form-grid basic-grid">
              <div class="field agent-field"><label for="agent-name">代理 *</label><div class="agent-combobox" @focusout="onAgentFocusOut"><input id="agent-name" v-model="draft.name" role="combobox" aria-autocomplete="list" aria-controls="agent-options" :aria-expanded="agentOpen" :aria-activedescendant="agentOpen && agentActiveIndex >= 0 ? `agent-option-${agentActiveIndex}` : undefined" autocomplete="off" maxlength="120" @focus="agentOpen = true" @input="onAgentInput" @keydown="onAgentKeydown"><button class="agent-toggle" type="button" aria-label="显示已录入代理" :aria-expanded="agentOpen" @click="toggleAgents"></button><div v-if="agentOpen" id="agent-options" class="agent-options" role="listbox"><button v-for="(agent, index) in suggestedAgents" :id="`agent-option-${index}`" :key="agent" class="agent-option" :class="{ active: index === agentActiveIndex }" type="button" role="option" :aria-selected="index === agentActiveIndex" @mousedown.prevent @click="chooseAgent(agent)">{{ agent }}</button><div v-if="!suggestedAgents.length" class="agent-empty">{{ agents.length ? '没有匹配的代理' : '暂无已录入的代理' }}</div></div></div></div>
              <label class="field operator-field"><span>操作</span><select v-model="draft.operator"><option value="">请选择</option><option v-for="operator in OPERATORS" :key="operator">{{ operator }}</option></select></label>
              <label class="field date-field"><span>报价日期 *</span><input v-model="draft.quoteDate" type="date"></label>
              <label class="field mode-field"><span>运输方式 *</span><select v-model="draft.mode"><option>海运</option><option>空运</option><option>陆运</option></select></label>
            </div>
            <div class="basic-details">
              <div class="basic-route-fields">
                <label class="field origin-field"><span>起运地 *</span><input v-model="draft.origin" maxlength="100"></label>
                <label class="field destination-field"><span>目的地 *</span><input v-model="draft.destination" maxlength="100"></label>
              </div>
              <label class="field notes-field"><span>备注</span><textarea v-model="draft.notes" rows="2"></textarea></label>
            </div>
          </section>
          <div class="charges-grid"><section v-for="side in (['costs','prices'] as const)" :key="side" class="panel line-panel"><div class="panel-head"><h2>{{ side==='costs' ? '成本' : '报价' }}</h2><button class="text-button" @click="addLine(side)">＋ 添加</button></div><div v-for="(item,i) in draft[side]" :key="item.id" class="line-row"><div class="line-row-top"><span>费用 {{ i+1 }}</span><button class="remove-line" :disabled="draft[side].length===1" @click="removeLine(side,i)">×</button></div><div class="line-category-currency"><label class="mobile-label">类目<input v-model="item.category" maxlength="100" placeholder="如海运费"></label><label class="mobile-label">币种<select v-model="item.currency" @change="side==='prices' && priceCurrencyChanged(item.currency)"><option>USD</option><option>CAD</option></select></label></div><div class="line-amounts"><label class="mobile-label">单价<input v-model="item.unitPrice" type="number" min="0" step="0.01" placeholder="0.00"></label><label class="mobile-label">数量<input v-model="item.quantity" type="number" min="0.0001" step="0.0001" placeholder="1"></label><label class="mobile-label">总金额<input :value="lineAmount(item)" type="text" placeholder="自动计算" readonly></label></div></div></section></div>
          <div class="form-actions"><button class="button subtle" @click="list">取消</button><button class="button primary" @click="save">保存报价</button></div></div>
          <aside class="summary-column"><div class="summary-card"><div class="summary-kicker">PROFIT PREVIEW</div><h2>预计利润</h2><div class="summary-route">{{ draft.origin || '起运地' }} <span>→</span> {{ draft.destination || '目的地' }}</div><div class="summary-divider"></div><div class="summary-row"><span>售价总额</span><strong>{{ preview ? money(preview.price,draft.currency) : '—' }}</strong></div><div class="summary-row"><span>成本总额</span><strong>{{ preview ? money(preview.cost,draft.currency) : '—' }}</strong></div><div class="summary-divider"></div><div class="summary-profit"><span>预计利润</span><strong>{{ preview ? money(preview.profit,draft.currency) : '—' }}</strong></div><div class="summary-margin"><span>利润率</span><strong>{{ preview?.margin === null || !preview ? '—' : `${preview.margin}%` }}</strong></div></div>
            <section class="rate-card" aria-label="汇率参考"><div class="rate-card-heading"><h2>汇率参考</h2><button class="text-button" :disabled="rateLoading" @click="rate">{{ rateLoading ? '获取中…' : '获取最新汇率' }}</button></div><label class="field"><span>1 CAD = USD *</span><input v-model="rateCadUsd" type="number" min="0.01" step="0.01" @input="rateChanged" @blur="normalizeRateInput"></label><label class="field"><span>汇率日期 *</span><input v-model="draft.rate.date" type="date" @change="draft.rate.source='手动'"></label></section>
          </aside></div></template>
      <template v-else-if="selected"><div class="page-heading detail-heading no-print"><div><button class="back-button" @click="list">← 返回报价记录</button><h1>报价详情</h1><p>{{ selected.code }}</p></div><div class="heading-actions"><button class="button danger" @click="deleteQuote">删除报价</button><button class="button subtle" @click="editQuote(selected)">编辑</button><button class="button primary" :disabled="pdfSaving" @click="exportPdf">{{ pdfSaving ? '保存中…' : '导出 PDF' }}</button></div></div>
        <section class="outcome-toolbar no-print"><strong>成交结果</strong><div class="outcome-actions"><button class="outcome-choice" :class="{selected:selected.outcome==='won',won:true}" @click="setOutcome('won')">已成交</button><button class="outcome-choice" :class="{selected:selected.outcome==='lost',lost:true}" @click="setOutcome('lost')">未成交</button><button class="outcome-clear" :disabled="!selected.outcome" @click="setOutcome(null)">清除标记</button></div></section>
        <article class="document"><div class="document-top"><div class="document-title"><div class="eyebrow">INTERNAL ARCHIVE</div><h2>内部报价存档</h2></div><img class="document-logo" :src="companyLogo" alt="TC International Logistics"></div><div class="document-code"><div class="document-code-number"><small>报价编号</small><strong>{{ selected.code }}</strong></div><span class="outcome-tag" :class="statusClass(selected.outcome)">{{ status(selected.outcome) }}</span></div><div class="document-grid"><div><small>代理</small><strong>{{ selected.name }}</strong></div><div><small>操作</small><strong>{{ selected.operator || '—' }}</strong></div><div><small>运输方式</small><strong>{{ selected.mode }}</strong></div><div><small>报价日期</small><strong>{{ selected.quoteDate }}</strong></div></div><div class="document-route"><strong>{{ selected.origin }}</strong><span>→</span><strong>{{ selected.destination }}</strong></div>
          <div class="document-charges"><div v-for="side in (['costs','prices'] as const)" :key="side" class="detail-block"><h3>{{ side==='costs' ? '成本明细' : '报价明细' }}</h3><div class="detail-table-wrap"><table class="detail-table"><thead><tr><th>费用类目</th><th>币种</th><th>数量</th><th>单价</th><th>总金额</th></tr></thead><tbody><tr v-for="item in selected[side]" :key="item.id"><td>{{ item.category }}</td><td>{{ item.currency }}</td><td>{{ lineQuantity(item) }}</td><td>{{ money(lineUnitPrice(item),item.currency) }}</td><td>{{ money(lineAmount(item),item.currency) }}</td></tr></tbody></table></div></div></div>
          <div class="document-totals"><div><span>售价总额</span><strong>{{ money(totals(selected).price,selected.currency) }}</strong></div><div><span>成本总额</span><strong>{{ money(totals(selected).cost,selected.currency) }}</strong></div><div class="total-highlight"><span>预计利润</span><strong>{{ money(totals(selected).profit,selected.currency) }}</strong></div><div class="margin-highlight"><span>利润率</span><strong>{{ totals(selected).margin === null ? '无法计算' : `${totals(selected).margin}%` }}</strong></div></div><div class="document-notes"><div class="note-section"><h3>汇率快照</h3><p>1 CAD = {{ cadUsdRate(selected.rate.usdCad) }} USD · {{ selected.rate.date }} · {{ selected.rate.source }}</p></div><div class="note-section"><h3>备注</h3><p>{{ selected.notes || '无' }}</p></div></div></article></template>
    </div></main>
</template>
