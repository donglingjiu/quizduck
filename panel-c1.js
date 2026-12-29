/* C1 panel v2 — 寄生建国作答tab: 求解/填入/解析 + 判分导入(磁盘归档) + 题库管理(设置区动态节)
   bank/grades/trace 面板直调(chrome.storage 面板可写); solve/fill 走 port c1-v2(session 密钥仅 SW 可读) */
import * as bank from './lib/c1/bank.js';
import { parseGradeText } from './lib/c1/grades.js';
import { traceC1, clearC1Trace } from './lib/c1/trace.js';
import { fsStatus, pickAndStoreDir, appendNew, loadProfile } from './lib/kb/kb-fs.js';
import { extractText } from './lib/kb/kb-doc.js';



const C1_TYPE_CN = { single: '单选题', single_choice: '单选题', multiple: '多选题', multi: '多选题', multiple_choice: '多选题', judgement: '判断题', judge: '判断题', true_false: '判断题', completion: '填空题', fill: '填空题', blank: '填空题', code: '编程题', programming: '编程题', text: '简答题', short_answer: '简答题' };
const PORT = 'c1-v2';
let port = null, seq = 0;
const pending = new Map();
let latestQuestion = null, lastResult = null;
const busy = { solve: false, fill: false };
const refs = {};

function rpc(action, payload) {
  return new Promise(function (resolve, reject) {
    const id = ++seq;
    pending.set(id, { resolve: resolve, reject: reject });
    ensurePort();
    try { port.postMessage(Object.assign({ id: id, action: action }, payload || {})); }
    catch (e) { pending.delete(id); reject(e); return; }
    setTimeout(function () { if (pending.has(id)) { pending.delete(id); reject(new Error(action + ' 超时(180s)')); } }, 180000);
  });
}
function ensurePort() {
  if (port) return;
  port = chrome.runtime.connect({ name: PORT });
  port.onMessage.addListener(function (m) {
    const p = pending.get(m && m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.data); else p.reject(new Error(m.error || '失败'));
  });
  port.onDisconnect.addListener(function () {
    port = null;
    pending.forEach(function (p) { p.reject(new Error('C1 通道断开——SW 可能休眠，重试即可')); });
    pending.clear();
  });
}

function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function getDir() { return chrome.storage.local.get({ kbExamDir: '' }).then(function (d) { return d.kbExamDir || ''; }); }
function qStem(q) { return String((q && (q.stem || q.title || q.text || q.question || q.body)) || ''); }
function qOpts(q) { return (q && (q.options || q.choices)) || []; }

chrome.runtime.onMessage.addListener(function (msg, sender) {
  if (sender && sender.id && sender.id !== chrome.runtime.id) return;
  if (msg && msg.type === 'state' && msg.state && msg.state.question) {
    const q = msg.state.question;
    if (qOpts(q).length || qStem(q)) { latestQuestion = q; renderQuestion(); if (lastResult && lastResult.qid && q.questionId && q.questionId !== lastResult.qid) { refs.fillStatus.textContent = '⚠ 已切到新题（' + q.questionId + '），上次结果属于 ' + lastResult.qid + '——结果区已清空，请重新求解'; lastResult = null; clearResultArea(); if (refs.sync) refs.sync(); } }
  }
});

function renderQuestion() {
  if (!refs.q) return;
  const q = latestQuestion, opts = qOpts(q), stem = qStem(q);
  refs.q.textContent = '【' + (C1_TYPE_CN[String(q.type || '').toLowerCase()] || String(q.type || '?')) + '】' + (stem ? (stem.replace(/^(\[|【)?(单选|多选|判断|填空|简答|编程)题(\]|】)?\s*/, '').slice(0, 90) + (stem.length > 90 ? '…' : '')) : '（题干未提取到——按选项求解）') + ' · ' + opts.length + ' 选项';
  if (refs.sync) refs.sync();
}

function renderResult(r) {
  const opts = qOpts(latestQuestion);
  refs.conf.textContent = (r.confidence || 0) + '%' + (r.source ? ' · ' + r.source : '') + (r.qid ? ' · 属' + String(r.qid).slice(0, 6) : '');
  const lines = String(r.letters || '').split('').filter(Boolean).map(function (L) {
    const o = opts.find(function (x) { return x && x.label === L; });
    return L + '. ' + (o ? String(o.text || '').replace(/^[A-Fa-f]\s*[:：.、)）]\s*/, '').replace(/\s*\n\s*/g, ' ').replace(/(?:上一题|下一题|答题卡|交卷)[\s\S]*$/, '').slice(0, 100) : '?');
  });
  refs.answer.textContent = lines.length ? lines.join('\n') : '（无字母答案）';
  refs.expl.textContent = r.explanation || '';
  refs.evList.textContent = (r.evidence && r.evidence.length) ? r.evidence.join('\n') : '（无依据行）';
  const tMulti = /multi|多选/.test(String((latestQuestion && latestQuestion.type) || '').toLowerCase());
  const fewOpts = tMulti && String(r.letters || '').length < 2;
  refs.fillStatus.textContent = fewOpts ? '⚠ 多选题仅解出 1 个选项——答案疑似不全（题库/模型），请人工核对后决定。' : '预览完成——核对后点「填入此答案」（页面写入带身份/可见性/不覆盖护栏）。';
  if (refs.sync) refs.sync();
}

function clearResultArea() { refs.conf.textContent = ''; refs.answer.textContent = '（求解中——完成后显示本题结果）'; refs.expl.textContent = ''; refs.evList.textContent = ''; }
let __c1EvTimer = null;
async function rpcDirect(type, payload) {
  if (type !== 'solve') return rpc(type, payload);
  try {
    const mod = await import('./lib/c1/solve.js');
    const fn = mod.solveQuestion || mod.solve || mod.solveC1 || mod.default;
    if (typeof fn !== 'function') throw new Error('引擎导出未找到: ' + Object.keys(mod).join(','));
    console.log('[panel] 引擎直连M1·exports=' + Object.keys(mod).join(','));
    const t0 = Date.now();
    let __lastN = 0;
    if (__c1EvTimer) clearInterval(__c1EvTimer);
    __c1EvTimer = setInterval(async function () {
      try {
        const d = await chrome.storage.local.get('c1Trace');
        const arr = d.c1Trace || [];
        if (arr.length > __lastN) {
          __lastN = arr.length;
          const tail = arr.slice(-3).map(function (e) { return (e && (e.text || e.msg || e.line || e.message)) || JSON.stringify(e); }).join('\n');
          if (tail && refs.expl) refs.expl.textContent = tail;
          if (tail && refs.fillStatus) refs.fillStatus.textContent = '引擎直连求解中…（依据栏实时滚动·无180s上限）';
        }
      } catch (eEv) {}
    }, 2000);
    try {
      const _qq = (payload && typeof payload === 'object' && payload.question) ? payload.question : payload; const r = await fn(_qq, { direction: (payload && payload.direction) || '' });
      console.log('[panel] 引擎直连完成·' + (Date.now() - t0) + 'ms');
      return r;
    } finally { if (__c1EvTimer) { clearInterval(__c1EvTimer); __c1EvTimer = null; } }
  } catch (eDirect) {
    console.warn('[panel] 引擎直连失败·自动回退SW通道·', eDirect && eDirect.message);
    return rpc(type, payload);
  }
}
async function onSolve() {
  try { const _lq = latestQuestion; if (_lq && _lq.questionId && window.__c1LastQid === _lq.questionId && Date.now() - window.__c1LastT < 6000) { console.log('[panel] 同题6s内重复求解——去重'); return; } if (_lq) { window.__c1LastQid = _lq.questionId; window.__c1LastT = Date.now(); } } catch (eDp) {}
  if (window.__c1Ka) clearInterval(window.__c1Ka);
  window.__c1KaT0 = Date.now();
  window.__c1Ka = setInterval(function () { if (Date.now() - window.__c1KaT0 > 480000) { clearInterval(window.__c1Ka); window.__c1Ka = null; return; } try { chrome.runtime.sendMessage({ type: 'c1-ka' }, function () { void chrome.runtime.lastError; }); } catch (eKa) {} }, 20000);
  if (!latestQuestion) { refs.fillStatus.textContent = '请先用上方「重新读取 ↻」读取题目'; return; }
  busy.solve = true; refs.sync();
  clearResultArea(); refs.fillStatus.textContent = '求解中…（题库扫描 → 凭证映射 → 模型兜底）';
  try {
    const r = await rpcDirect('solve', { question: latestQuestion, direction: await getDir() }); if (r) r.qid = (latestQuestion && latestQuestion.questionId) || null;
    if (r && r.question && r.question.questionId && latestQuestion && latestQuestion.questionId && r.question.questionId !== latestQuestion.questionId) { lastResult = null; refs.fillStatus.textContent = '✗ 页面题目已变化——求解结果已丢弃，请重新求解'; traceC1('panel', '✗ 结果丢弃: 返回qid≠面板qid（时序竞争·P5）'); } else { lastResult = r; renderResult(r); }
  } catch (e) {
    refs.fillStatus.textContent = '✗ ' + String(e.message || e);
    traceC1('panel', '✗ solve: ' + String(e.message || e).slice(0, 100));
  }
  busy.solve = false; refs.sync(); refreshTrace();
}

async function onFill() {
  if (!lastResult || !lastResult.choiceIds || !lastResult.choiceIds.length) return;
  if (lastResult.qid && latestQuestion && latestQuestion.questionId !== lastResult.qid) { refs.fillStatus.textContent = '⚠ 上次求解属于另一题（' + lastResult.qid + '）——填入已拦截，请重新求解'; traceC1('panel', '⚠ fill拦截 qid=' + lastResult.qid + '→当前' + latestQuestion.questionId); return; }
  busy.fill = true; refs.sync();
  refs.fillStatus.textContent = '填入中…（page.js 五道护栏生效中）';
  try {
    const r = await rpc('fill', { question: latestQuestion, answer: { questionId: latestQuestion.questionId, type: latestQuestion.type, choiceIds: lastResult.choiceIds } });
    refs.fillStatus.textContent = r.verified ? '✓ 已填入并回读核对一致' : '已按点击填入：' + (r.detail || '页面未暴露选中状态，请人工核对');
    traceC1('panel', '✍ fill verified=' + r.verified);
  } catch (e) {
    refs.fillStatus.textContent = '✗ ' + String(e.message || e);
    traceC1('panel', '✗ fill: ' + String(e.message || e).slice(0, 100));
  }
  busy.fill = false; refs.sync(); refreshTrace();
}

async function storeExcerpts(text) {
  const d = await chrome.storage.local.get('c1Excerpts');
  const list = d.c1Excerpts || [];
  list.push({ text: String(text).slice(0, 4000), ts: Date.now() });
  while (list.length > 300) list.shift();
  await chrome.storage.local.set({ c1Excerpts: list });
}

async function tryArchive(kind, entries) {
  try {
    if (typeof fsStatus !== 'function' || typeof appendNew !== 'function') { refs.archNote.textContent = '（归档模块不可用——数据已存浏览器本地）'; return; }
    const st = await fsStatus();
    if (!st || !st.dir) { refs.archNote.textContent = '（未设置归档目录——点下方「选择归档目录」后自动留存）'; return; }
    const items = (entries || []).map(function (e) {
      const q0 = String(e.q || ''); const a0 = String(e.a || ''); const d0 = String(e.d || '');
      return { hash: 'c1|' + kind + '|' + q0 + '|' + a0 + '|' + d0, text: q0, answer: a0, answerText: a0, explain: 'pv=' + (e.pv || 0), src: 'c1-' + kind, at: Date.now() };
    }).filter(function (it) { return it.text && it.answer; });
    if (!items.length) return;
    const r = await appendNew('c1', kind, items);
    if (r && r.reason === 'no-dir') { refs.archNote.textContent = '（未设置归档目录——数据已存浏览器本地）'; return; }
    if (r && r.reason === 'permission') { refs.archNote.textContent = '（归档目录权限未授予——点「选择归档目录」重选一次即可）'; return; }
    const n2 = (r && r.added) || 0;
    refs.archNote.textContent = n2 ? ('已归档 ' + n2 + ' 条 → quizduck-kb/c1/' + kind + '.jsonl') : '（无新增——历史已归档过去重）';
  } catch (e) { refs.archNote.textContent = '归档暂不可用: ' + String(e.message || e).slice(0, 60); }
}

async function onGradeRead() {
  busy.solve = true; refs.sync();
  refs.gradeOut.textContent = '读取成绩页中…（保持成绩页为前台标签页）';
  try {
    const r = await rpc('grades', { direction: await getDir() });
    refs.gradeOut.textContent = '成绩页读取: 凭证修复 ' + (r.fixed || 0) + ' · 升级v1 ' + r.up + ' · 新增 ' + r.add + ' · 解析 ' + r.parsed + ' 题 · 库 ' + r.size;
    traceC1('panel', '📊 成绩页DOM读取: 解析' + r.parsed + ' · 修复' + (r.fixed || 0) + ' · v1 ' + r.up + ' · 新增 ' + r.add);
    refreshStats(); refreshTrace(); tryArchive('grades', r.entries || []);
  } catch (e) {
    refs.gradeOut.textContent = '✗ ' + String(e.message || e);
    traceC1('panel', '✗ grades: ' + String(e.message || e).slice(0, 100));
  }
  busy.solve = false; refs.sync(); refreshTrace();
}
async function onGradeRun() {
  const text = refs.gradeText.value.trim();
  if (!text) { refs.gradeOut.textContent = '请粘贴成绩页文本（题干行 + 「正确答案：X」行，支持多题）'; return; }
  refs.gradeRun.disabled = true;
  try {
    const entries = parseGradeText(text, await getDir());
    if (!entries.length) { refs.gradeOut.textContent = '未解析出「题干+答案」对——请检查格式'; return; }
    const r = await bank.applyGrades(entries);
    refs.gradeOut.textContent = '入库: 凭证修复 ' + (r.fixed || 0) + ' · 升级v1 ' + r.up + ' · 新增 ' + r.add + ' · 库 ' + r.size;
    refs.gradeText.value = '';
    refreshStats(); tryArchive('grades', entries);
  } catch (e) { refs.gradeOut.textContent = '✗ ' + String(e.message || e); }
  refs.gradeRun.disabled = false; refreshTrace();
}

async function onFsPick() {
  try {
    if (typeof pickAndStoreDir !== 'function') throw new Error('归档目录功能不可用');
    await pickAndStoreDir(); refreshFs();
  } catch (e) { refs.fsStat.textContent = '✗ ' + String(e.message || e).slice(0, 60); }
}

async function refreshFs() {
  if (!refs.fsStat) return;
  try {
    if (typeof fsStatus !== 'function') { refs.fsStat.textContent = '归档模块不可用'; return; }
    const st = await fsStatus();
    refs.fsStat.textContent = st && st.dir ? ('✓ 归档: ' + st.dir + (st.granted ? '（已授权）' : '（待授权）')) : '未设置归档目录';
  } catch (e) { refs.fsStat.textContent = '归档状态未知'; }
}

async function refreshStats() {
  try {
    const n = await bank.size();
    const d = await chrome.storage.local.get('c1Excerpts');
    const ex = (d.c1Excerpts || []).length;
    const t = '库 ' + n + ' · 摘录 ' + ex;
    if (refs.stat) refs.stat.textContent = t;
    if (refs.mgmtStat) refs.mgmtStat.textContent = t;
  } catch (e) {}
}

async function refreshTrace() {
  if (!refs.traceList) return;
  const d = await chrome.storage.local.get('c1Trace');
  const list = (d.c1Trace || []).slice(-100);
  refs.traceList.textContent = list.map(function (t) { return new Date(t.at).toLocaleTimeString() + ' ' + t.event + ' ' + t.msg; }).join('\n') || '（暂无日志）';
  refs.traceList.textContent = refs.traceList.textContent.split('\n').filter(Boolean).reverse().join('\n');
}

function wireMirror() {
  const zj = document.getElementById('solve');
  refs.sync = function () {
    const gate = zj ? Boolean(zj.disabled) : false;
    if (refs.solveBtn) refs.solveBtn.disabled = gate || busy.solve || !latestQuestion;
    if (refs.fillBtn) refs.fillBtn.disabled = gate || busy.fill || !(lastResult && lastResult.choiceIds && lastResult.choiceIds.length) || !!(lastResult && lastResult.qid && latestQuestion && latestQuestion.questionId !== lastResult.qid);
    refs.solveBtn.style.opacity = refs.solveBtn.disabled ? '0.55' : '1';
    refs.fillBtn.style.opacity = refs.fillBtn.disabled ? '0.55' : '1';
  };
  if (zj && window.MutationObserver) new MutationObserver(function () { refs.sync(); }).observe(zj, { attributes: true, attributeFilter: ['disabled'] });
  setInterval(function () { refs.sync(); }, 1500);
  refs.sync();
}

function buildPracticeCard() {
  const host = (function () { const pw = document.getElementById('practice-workspace'); if (pw) return pw; const rb = document.getElementById('read'); if (rb) { const sec = rb.closest('section') || rb.closest('div'); if (sec && sec.parentElement) return sec.parentElement; } return document.body; })();
  if (document.getElementById('c1-card')) return;
  const card = el('section', 'section'); card.id = 'c1-card';
  const head = el('div', 'section-heading');
  const h = el('h2', null, 'C1 在手作答'); h.id = 'c1-heading';
  head.appendChild(h); head.appendChild(refs.stat = el('span', 'caption', ''));
  card.appendChild(head);
  refs.q = el('p', 'muted', '用上方「重新读取 ↻」读取题目后，这里显示题干摘要。');
  card.appendChild(refs.q);
  const row = el('div', 'button-row');
  refs.solveBtn = el('button', 'primary', '求解本题'); refs.solveBtn.type = 'button'; refs.solveBtn.id = 'c1-solve';
  refs.fillBtn = el('button', 'secondary', '填入此答案'); refs.fillBtn.type = 'button'; refs.fillBtn.id = 'c1-fill';
  row.appendChild(refs.solveBtn); row.appendChild(refs.fillBtn); card.appendChild(row);
  const rh = el('div', 'section-heading'); rh.appendChild(el('h3', null, 'C1 结果')); rh.appendChild(refs.conf = el('span', 'badge', ''));
  card.appendChild(rh);
  refs.answer = el('pre', 'preview answer', '（未求解）'); card.appendChild(refs.answer);
  refs.expl = el('p', 'muted', ''); card.appendChild(refs.expl);
  const ev = el('details'); ev.appendChild(el('summary', null, '依据'));
  refs.evList = el('pre', 'caption', ''); ev.appendChild(refs.evList); card.appendChild(ev);
  refs.fillStatus = el('p', 'caption', ''); card.appendChild(refs.fillStatus);
  const gd = el('details', 'section'); gd.appendChild(el('summary', null, '判分导入（成绩页文本 → 凭证入库）'));
  refs.gradeText = document.createElement('textarea');
  refs.gradeText.placeholder = '粘贴成绩页文本：题干行 + 「正确答案：X」行（支持多题）';
  refs.gradeText.rows = 5; refs.gradeText.style.width = '100%';
  gd.appendChild(refs.gradeText);
  const grow = el('div', 'button-row');
  refs.gradeRun = el('button', 'secondary', '成绩页文本入库'); refs.gradeRun.type = 'button';
  refs.gradeRead = el('button', 'primary', '读取成绩页'); refs.gradeRead.type = 'button';
  grow.appendChild(refs.gradeRead); grow.appendChild(refs.gradeRun); gd.appendChild(grow);
  refs.gradeOut = el('p', 'caption', ''); gd.appendChild(refs.gradeOut);
  refs.archNote = el('p', 'caption', ''); gd.appendChild(refs.archNote);
  const fsrow = el('div', 'button-row');
  refs.fsStat = el('span', 'caption', ''); fsrow.appendChild(refs.fsStat);
  refs.fsPick = el('button', 'quiet', '选择归档目录'); refs.fsPick.type = 'button';
  fsrow.appendChild(refs.fsPick); gd.appendChild(fsrow);
  card.appendChild(gd);
  const td = el('details'); td.appendChild(el('summary', null, 'C1 日志（最近100条）'));
  refs.traceList = el('pre', 'caption', ''); td.appendChild(refs.traceList);
  refs.traceList.style.userSelect = 'text'; refs.traceList.style.whiteSpace = 'pre-wrap'; refs.traceList.style.wordBreak = 'break-all'; refs.traceList.style.maxHeight = '320px'; refs.traceList.style.overflowY = 'auto'; refs.traceList.style.overflowX = 'hidden';
  const trow = el('div', 'button-row');
  const tRef = el('button', 'quiet', '刷新'); tRef.type = 'button';
  const tClr = el('button', 'quiet', '清空'); tClr.type = 'button';
  trow.appendChild(tRef); trow.appendChild(tClr); const tCopy = el('button', 'quiet', '复制'); tCopy.type = 'button'; tCopy.addEventListener('click', function () { Promise.resolve().then(function () { return navigator.clipboard.writeText(refs.traceList.textContent || ''); }).then(function () { tCopy.textContent = '已复制'; }).catch(function () { tCopy.textContent = '复制失败'; }); setTimeout(function () { tCopy.textContent = '复制'; }, 1500); }); trow.appendChild(tCopy); td.appendChild(trow);
  card.appendChild(td);
  host.appendChild(card);
  refs.solveBtn.addEventListener('click', onSolve);
  refs.fillBtn.addEventListener('click', onFill);
  refs.gradeRun.addEventListener('click', onGradeRun);
  refs.gradeRead.addEventListener('click', onGradeRead);
  refs.fsPick.addEventListener('click', onFsPick);
  tRef.addEventListener('click', refreshTrace);
  tClr.addEventListener('click', async function () { await clearC1Trace(); refreshTrace(); });
}

function buildBankMgmt() {
  const host = (function () { const ids = ['settings-view', 'settings', 'view-settings', 'settings-page', 'settings-panel']; for (const ii of ids) { const e2 = document.getElementById(ii); if (e2) return e2; } const alt = document.querySelector('[id*="setting" i], [data-view*="setting" i]'); return alt; })() || document.getElementById('c1-card');
  if (!host || document.getElementById('c1-bank-mgmt')) return;
  const det = el('details', 'section'); det.id = 'c1-bank-mgmt';
  const sum = el('summary', null, '题库管理 · C1 ');
  refs.mgmtStat = el('span', 'caption', ''); sum.appendChild(refs.mgmtStat);
  det.appendChild(sum);
  const box = el('div');
  const row1 = el('div', 'button-row');
  const exp = el('button', 'secondary', '导出 JSON'); exp.type = 'button';
  const impLbl = el('span', 'caption', '导入 JSON：');
  const imp = document.createElement('input'); imp.type = 'file'; imp.accept = '.json,application/json'; imp.style.maxWidth = '220px';
  row1.appendChild(exp); row1.appendChild(impLbl); row1.appendChild(imp); box.appendChild(row1);
  const row2 = el('div', 'button-row');
  const pasteBtn = el('button', 'secondary', '题库JSON粘贴导入'); pasteBtn.type = 'button';
  const paste = document.createElement('input'); paste.type = 'file'; paste.accept = '.txt,.md,.json'; paste.style.maxWidth = '220px';
  row2.appendChild(pasteBtn); row2.appendChild(paste); box.appendChild(row2);
  const row3 = el('div', 'button-row');
  const docBtn = el('button', 'secondary', '文档导入(PDF/DOCX/TXT)'); docBtn.type = 'button';
  const doc = document.createElement('input'); doc.type = 'file'; doc.accept = '.pdf,.docx,.txt,.md,.json'; doc.style.maxWidth = '220px';
  row3.appendChild(docBtn); row3.appendChild(doc); box.appendChild(row3);
const row4 = el('div', 'button-row');
const repBtn = el('button', 'secondary', '准确率报告(JSONL导出)');
repBtn.type = 'button';
row4.appendChild(repBtn);
box.appendChild(row4);
repBtn.addEventListener('click', async function () {
  try {
    const st = await chrome.storage.local.get(['c1Bank', 'c1FrozenGrades']);
    const entries = (st && st.c1Bank && st.c1Bank.entries) || {};
    const ks = Object.keys(entries);
    let pv1 = 0; let v1 = 0; const provC = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    const lines = [];
    for (const k of ks) { const e = entries[k] || {}; const pv = e.pv || 0; const v = e.v || 0; if (pv >= 1) pv1++; if (v >= 1) v1++; const pk = (e.prov == null ? 4 : e.prov); provC[pk] = (provC[pk] || 0) + 1; lines.push(JSON.stringify(Object.assign({ normKey: k }, e))); }
    const fz = Object.keys((st && st.c1FrozenGrades) || {}).length;
    const pct = function (x) { return ks.length ? Math.round(x * 100 / ks.length) + '%' : '—'; };
    refs.mgmtOut.textContent = '📊 总 ' + ks.length + ' · pv≥1 ' + pv1 + '(' + pct(pv1) + ') · v≥1 ' + v1 + '(' + pct(v1) + ') · prov 0:' + provC[0] + ' 1:' + provC[1] + ' 2:' + provC[2] + ' 3:' + provC[3] + ' 4:' + provC[4] + ' · 冻结 ' + fz + ' · JSONL已下载';
    const blob = new Blob([lines.join('\n')], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a2 = document.createElement('a'); a2.href = url; a2.download = 'c1-grades-' + Date.now() + '.jsonl'; a2.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  } catch (eR) { refs.mgmtOut.textContent = '✗ 报告失败: ' + String((eR && eR.message) || eR).slice(0, 120); }
});
    /* ===== M68DASH68 kb管线仪表盘(panel语境·动态import合法区·控制台退役) ===== */
  const sep68 = el('div', 'caption', '—— kb管线仪表盘(m68·配置/方向/健康/爬取) ——');
  const kbStat = el('p', 'caption', '（读数中…）');
  const kbRow = el('div', 'button-row');
  const kbUrl = document.createElement('input'); kbUrl.type = 'text'; kbUrl.placeholder = '粘贴考试大纲/课程详情页URL(http(s)://…)'; kbUrl.style.maxWidth = '420px';
  const kbRun = el('button', 'secondary', '大纲爬取→入库'); kbRun.type = 'button';
  kbRow.appendChild(kbUrl); kbRow.appendChild(kbRun);
  const kbCur = el('button', 'quiet', '当前页模式→入库'); kbCur.type = 'button'; kbRow.appendChild(kbCur);
  kbCur.addEventListener('click', async function () { /* M70CUR 当前页模式: 前台标签innerText直采(登录态/SPA免疫·管线srcText路·考试页守卫) */
    try {
      const tabs70 = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const tb70 = tabs70 && tabs70[0];
      if (!tb70) { kbOut.textContent = '✗ 无活动标签页'; return; }
      const o70 = await chrome.scripting.executeScript({ target: { tabId: tb70.id }, func: function () { return String((document.body && document.body.innerText) || ''); } });
      const txt70 = String(((o70 || []).map(function (x) { return x && x.result; }).filter(Boolean)[0]) || '').trim();
      if (/答题卡/.test(txt70) && /下一题/.test(txt70)) { kbOut.textContent = '✗ 当前标签页是考试页——请切到考试大纲/课程页再点当前页模式'; return; }
      if (txt70.length < 500) { kbOut.textContent = '✗ 当前标签页正文过短(' + txt70.length + '字)——请切到大纲/课程页'; return; }
      kbOut.textContent = '当前页模式运行中…(' + txt70.length + '字直采·fastGen直奔生成)';
      var _S70P = null; try { _S70P = await import('./lib/kb/syllabus.js'); } catch (eI70) {}
      if (_S70P && _S70P.sylFastGen) _S70P.sylFastGen(true); /* m73 当前页=纯生成路 */
      var _iv70 = setInterval(function () { if (!_S70P || !_S70P.sylLastTrace) return; const _tt70 = _S70P.sylLastTrace().slice(-5); kbOut.textContent = '运行中…(' + txt70.length + '字)\n' + (_tt70.join('\n') || '(等待trace…)'); }, 2000); /* m73 迷你控制台 */
      const S70 = _S70P || await import('./lib/kb/syllabus.js');
      const r70 = await S70.runSyllabusPipeline(String(tb70.url || ''), { text: txt70 });
      clearInterval(_iv70); if (S70.sylFastGen) S70.sylFastGen(false);
      _m73last = r70;
      kbOut.textContent = _m73show(r70);
      kbRefresh();
    } catch (e70) { clearInterval(_iv70); if (_S70P && _S70P.sylFastGen) _S70P.sylFastGen(false); kbOut.textContent = '✗ ' + String((e70 && e70.message) || e70).slice(0, 160); }
  });
  const kbOut = el('p', 'caption', '');
  kbOut.style.whiteSpace = 'pre-wrap';
  const kbCopy = el('button', 'quiet', '复制完整结果'); kbCopy.type = 'button';
  let _m73last = null; /* M74COPY 完整结果暂存(修kbOut截断复制不全) */
  kbCopy.addEventListener('click', async function () {
    if (!_m73last) { kbOut.textContent = '（暂无完整结果——先运行一次爬取）'; return; }
    try { await navigator.clipboard.writeText(JSON.stringify(_m73last, null, 1)); kbCopy.textContent = '✓ 已复制'; setTimeout(function () { kbCopy.textContent = '复制完整结果'; }, 1600); } catch (eC74) { kbOut.textContent = '✗ 复制失败: ' + String((eC74 && eC74.message) || eC74); }
  });
  function _m73show(j73) { /* M73SHOW m73 结构化结果: 读数一行+失败明细+trace尾 */
    if (!j73) return '✗ 无返回';
    const h73 = (j73.ok ? '✓ ' : '✗ ') + 'pts:' + (j73.points != null ? j73.points : '?') + ' pages:' + (j73.pages != null ? j73.pages : '?') + ' added:' + (j73.added != null ? j73.added : '?') + ' gen:' + (j73.generated != null ? j73.generated : '?') + '/' + (j73.genCalls != null ? j73.genCalls : '?') + '+' + (j73.genFails != null ? j73.genFails : '?') + ' rd:' + (j73.readerDead != null ? j73.readerDead : '?') + ' ' + (j73.direction || '') + (j73.msg ? '\n✗ ' + String(j73.msg).slice(0, 150) : ''); /* M78MSG */
    let t73 = '';
    if (j73.genErrs && j73.genErrs.length) t73 += '\n' + j73.genErrs.map(function (x) { return '⚠ 生成' + x; }).join('\n');
    if (j73.qErrs && j73.qErrs.length) t73 += '\n' + j73.qErrs.slice(0, 3).map(function (x) { return '⚠ ' + x; }).join('\n');
    if (j73.trace && j73.trace.length) t73 += '\n' + j73.trace.slice(-4).join('\n');
    if (j73.meta) t73 += '\nmeta:' + JSON.stringify(j73.meta).slice(0, 120);
    return h73 + t73;
  }
  box.appendChild(sep68); box.appendChild(kbStat); box.appendChild(kbRow); box.appendChild(kbOut); box.appendChild(kbCopy);
  async function kbRefresh() {
    try {
      const parts = [];
      try { const A68 = await import('./lib/c1/api.js'); const c68 = await A68.resolveConfig(); parts.push('配置:✓' + ((c68 && (c68.source || c68.model)) || '?')); }
      catch (eC68) { parts.push('配置:✗' + String((eC68 && eC68.message) || eC68).slice(0, 46) + '(设置区输口令/贴key)'); }
      try { const d68 = await chrome.storage.local.get('c1Bank'); const b68 = d68.c1Bank || {}; const by68 = {}; let t68 = 0, at68 = 0, op68 = 0;
        Object.keys(b68).forEach(function (k) { const e68 = b68[k] || {}; t68++; const dd = e68.d || '(空)'; by68[dd] = (by68[dd] || 0) + 1; if (e68.answerText) at68++; if (Array.isArray(e68.opts) && e68.opts.length >= 2) op68++; });
        parts.push('方向:' + JSON.stringify(by68) + ' · 库:' + t68 + '·at' + (t68 ? Math.round(at68 / t68 * 100) : 0) + '%·opts' + (t68 ? Math.round(op68 / t68 * 100) : 0) + '%'); } catch (eB68) {}
      try { const h68 = await bank.bankHealth(); parts.push('池:' + ((h68 && h68.frozenPool) != null ? h68.frozenPool : '?') + '·vault:' + (h68 && h68.vaultSyncedAt ? '同步' : '未')); } catch (eH68) {}
      kbStat.textContent = parts.join(' | ');
      try { if (typeof refreshStats === 'function') refreshStats(); } catch (_eR78) {} /* m78 标题同步best-effort(refreshStats名未实文验证·guard保护·题库管理上下文已入dump37) */
    } catch (e68r) { kbStat.textContent = '✗ ' + String((e68r && e68r.message) || e68r).slice(0, 80); }
  }
  kbRun.addEventListener('click', async function () {
    const u68 = String(kbUrl.value || '').trim();
    if (!/^https?:\/\//.test(u68)) { kbOut.textContent = '✗ URL需http(s)://开头'; return; }
    kbOut.textContent = '管线运行中…(🧠提取→🕸️爬取→📥入库·数分钟·勿关面板勿重载)';
    var _S68P = null; try { _S68P = await import('./lib/kb/syllabus.js'); } catch (eI68) {}
    if (_S68P && _S68P.sylFastGen) _S68P.sylFastGen(false);
    var _iv68 = setInterval(function () { if (!_S68P || !_S68P.sylLastTrace) return; const _tt68 = _S68P.sylLastTrace().slice(-5); kbOut.textContent = '运行中…\n' + (_tt68.join('\n') || '(等待trace…)'); }, 2000); /* m73 迷你控制台 */
    try {
      const S68 = _S68P || await import('./lib/kb/syllabus.js');
      const r68 = await S68.runSyllabusPipeline(u68, {});
      clearInterval(_iv68);
      _m73last = r68;
      kbOut.textContent = _m73show(r68);
      kbRefresh();
    } catch (e68) { clearInterval(_iv68); kbOut.textContent = '✗ ' + String((e68 && e68.message) || e68).slice(0, 160) + '(API未配/锁定→设置区解锁)'; }
  });
  chrome.storage.onChanged.addListener(function (_c73, _a73) { if (_c73.apiSettings || _c73.apiCredentials || _a73 === 'session') { try { kbRefresh(); } catch (eR73) {} } }); /* m73 配置灯即时刷新(修解锁后仍✗) */
  kbRefresh();
refs.mgmtOut = el('p', 'caption', ''); box.appendChild(refs.mgmtOut);
  det.appendChild(box);
  host.appendChild(det);
  exp.addEventListener('click', async function () {
    try {
      const d = await chrome.storage.local.get('c1Bank');
      const data = { kind: 'c1-bank', version: 1, exportedAt: new Date().toISOString(), entries: d.c1Bank || {} };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'c1-bank-' + Date.now() + '.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      refs.mgmtOut.textContent = '已导出 ' + Object.keys(data.entries).length + ' 条';
    } catch (e) { refs.mgmtOut.textContent = '✗ ' + String(e.message || e); }
  });
  async function importEntries(entries, tag) {
    let ok = 0;
    for (const en of entries) {
      const q0 = String(en.q || en.stem || en.key || '').trim(); const a0 = String(en.a || en.letters || '').replace(/[^A-Fa-f]/g, '').toUpperCase(); if (q0.length >= 4 && a0) { const rr = await bank.applyGrades([{ q: q0.slice(0, 300), a: a0.slice(0, 6), pv: Number(en.pv || en.v || 0) || 0, d: String(en.d || '') }]); if (rr && (rr.up || rr.add)) ok++; }
    }
    refs.mgmtOut.textContent = tag + '入库 ' + ok + '/' + entries.length;
    refreshStats();
  }
  imp.addEventListener('change', async function () {
    const f = imp.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const entries = Array.isArray(data) ? data : (data && data.entries ? Object.values(data.entries) : null);
      if (!entries || !entries.length) throw new Error('无法识别的文件结构');
      await importEntries(entries, 'JSON ');
    } catch (e) { refs.mgmtOut.textContent = '✗ ' + String(e.message || e); }
    imp.value = '';
  });
  paste.addEventListener('change', async function () {
    const f = paste.files[0]; if (!f) return;
    try {
      const entries = parseGradeText(await f.text(), await getDir());
      if (!entries.length) throw new Error('未解析出「题干+答案」对');
      const r = await bank.applyGrades(entries);
      refs.mgmtOut.textContent = '粘贴入库: 升级v1 ' + r.up + ' · 新增 ' + r.add;
      refreshStats();
    } catch (e) { refs.mgmtOut.textContent = '✗ ' + String(e.message || e); }
    paste.value = '';
  });
  doc.addEventListener('change', async function () {
    const f = doc.files[0]; if (!f) return;
    try {
      if (typeof extractText !== 'function') throw new Error('kb-doc 模块不可用');
      refs.mgmtOut.textContent = '提取文本中…';
      const text = await extractText(f);
      const entries = parseGradeText(text, await getDir());
      if (entries.length) {
        const r = await bank.applyGrades(entries);
        refs.mgmtOut.textContent = '结构化入库: 升级v1 ' + r.up + ' · 新增 ' + r.add + ' · 库 ' + r.size;
      } else {
        await storeExcerpts(text);
        refs.mgmtOut.textContent = '未解析出「题干+答案」对——全文 ' + text.length + ' 字已存摘录库（不作假题库条目）';
      }
      refreshStats();
    } catch (e) { refs.mgmtOut.textContent = '✗ ' + String(e.message || e); }
    doc.value = '';
  });
}

async function adoptRestored() {
  try {
    const ss = await chrome.storage.session.get('taskState');
    const st = ss && ss.taskState;
    const q = st && (st.question || (st.state && st.state.question));
    if (q && !latestQuestion && (qOpts(q).length || qStem(q))) {
      latestQuestion = q;
      renderQuestion();
      traceC1('panel', '📥 已接管建国恢复态题目（storage.session）');
    }
  } catch (e) {}
}
function hideLegacyControls() {
  const ids = ['auto', 'solve', 'fill'];
  let n = 0;
  ids.forEach(function (id2) {
    const b = document.getElementById(id2);
    if (b) { b.style.display = 'none'; n++; }
  });
  if (n) traceC1('panel', '🙈 已隐藏建国重复按钮×' + n + '（auto/solve/fill——C1接管作答语义，read保留）');
}
function init() {
  buildPracticeCard(); buildBankMgmt(); wireMirror(); refreshStats(); refreshFs(); refreshTrace();
  adoptRestored();
  hideLegacyControls();
  traceC1('panel', '🦆 C1 v2 就绪（寄生建国作答tab·题库管理已挂设置区）');
  rpc('ping', {}).then(function (d) { traceC1('panel', '🔗 通道OK · 库 ' + (d && d.bank)); }).catch(function () {});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
