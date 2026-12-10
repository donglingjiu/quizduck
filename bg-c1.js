/* ===== C1 bg 端 —— 独立 port 通道；旧 onMessage 管线零改动 ===== */
import * as C1BANK from './lib/c1/bank.js';
import * as C1SOLVE from './lib/c1/solve.js';
import { traceC1 } from './lib/c1/trace.js';

/* 预览读题器：可见 radio/checkbox 分组 → 行文本 → 剥行文本得题干。正式读题器下一轮以 kbStemFn 真身替换 */
async function c1ReadQuestion() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tb = tabs && tabs[0];
  if (!tb) return { ok: false, error: '无活动标签页' };
  const outs = await chrome.scripting.executeScript({
    target: { tabId: tb.id, allFrames: true },
    func: function () {
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const inputs = Array.from(document.querySelectorAll('input[type=radio],input[type=checkbox]')).filter(vis);
      if (!inputs.length) return { ok: false, error: '页面无可选项（radio/checkbox）' };
      const byKey = new Map();
      inputs.forEach((inp) => {
        let key = inp.name;
        if (!key) {
          let p = inp.parentElement, found = '';
          for (let i = 0; i < 4 && p && !found; i++) {
            if (p.querySelectorAll('input[type=radio],input[type=checkbox]').length >= 2) { found = 'anc:' + i + ':' + (p.id || p.className || i); break; }
            p = p.parentElement;
          }
          key = found || 'root';
        }
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(inp);
      });
      let best = null, bestFilled = 0;
      byKey.forEach((arr) => {
        if (arr.length < 2 || arr.length > 8) return;
        const rows = arr.map((inp) => { const lab = inp.closest('label') || inp.parentElement; return norm((lab && lab.innerText) || ''); });
        const filled = rows.filter((t) => t && t.length > 0 && t.length < 300).length;
        if (filled > bestFilled) { bestFilled = filled; best = { inputs: arr, rows: rows }; }
      });
      if (!best) return { ok: false, error: '未找到2-8项的可选组' };
      let container = best.inputs[0];
      for (let i = 0; i < 6 && container.parentElement; i++) {
        const p = container.parentElement;
        const inside = best.inputs.every((inp) => p.contains(inp));
        if (!inside) break;
        const txt = norm(p.innerText || '');
        container = p;
        if (/单选题|多选题|判断题/.test(txt) || txt.length > 150) break;
      }
      let stem = norm(container.innerText || '');
      best.rows.forEach((t) => { if (t) { const idx = stem.indexOf(t); if (idx >= 0) stem = stem.slice(0, idx) + '§' + stem.slice(idx + t.length); } });
      stem = norm(stem.replace(/§/g, ' ')).slice(0, 400);
      let qtype = '';
      const els = document.querySelectorAll('div,span,p,h3,h4,li');
      for (let j = 0; j < els.length; j++) {
        const t2 = norm(els[j].innerText || '');
        if (t2 && t2.length <= 20) { const m2 = t2.match(/[【\[](单选题|多选题|判断题)[】\]]/); if (m2 && vis(els[j])) { qtype = m2[1]; break; } }
      }
      if (!qtype) {
        const rowsT = best.rows.map((t) => t.replace(/^[A-Z]\s*[.、．)）:：]\s*/, '').trim());
        const J = /^(对|正确|√|错|错误|×)$/;
        qtype = (rowsT.length === 2 && J.test(rowsT[0]) && J.test(rowsT[1])) ? '判断题' : (best.inputs.every((x) => x.type === 'checkbox') ? '多选题' : '单选题');
      }
      return { ok: true, stem: stem, opts: best.rows, qtype: qtype, url: location.href.slice(0, 120) };
    }
  });
  const rs = (outs || []).map((o) => o && o.result).filter(Boolean);
  const good = rs.find((r) => r && r.ok);
  if (!good) return { ok: false, error: (rs[0] && rs[0].error) || '读题失败' };
  return good;
}

/* 预览填充器：同分组启发式定位 → 按字母下标 click（正式填充器下一轮以 page.js 真身替换） */
async function c1Fill(letters) {
  if (!letters) return { ok: false, error: '无答案字母' };
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tb = tabs && tabs[0];
  if (!tb) return { ok: false, error: '无活动标签页' };
  const outs = await chrome.scripting.executeScript({
    target: { tabId: tb.id, allFrames: true },
    func: function (lettersArg) {
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const inputs = Array.from(document.querySelectorAll('input[type=radio],input[type=checkbox]')).filter(vis);
      const byKey = new Map();
      inputs.forEach((inp) => {
        let key = inp.name;
        if (!key) {
          let p = inp.parentElement, found = '';
          for (let i = 0; i < 4 && p && !found; i++) {
            if (p.querySelectorAll('input[type=radio],input[type=checkbox]').length >= 2) { found = 'anc:' + i + ':' + (p.id || p.className || i); break; }
            p = p.parentElement;
          }
          key = found || 'root';
        }
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(inp);
      });
      let best = null, bestFilled = 0;
      byKey.forEach((arr) => {
        if (arr.length < 2 || arr.length > 8) return;
        let filled = 0;
        arr.forEach((inp) => { const lab = inp.closest('label') || inp.parentElement; const t = norm((lab && lab.innerText) || ''); if (t && t.length < 300) filled++; });
        if (filled > bestFilled) { bestFilled = filled; best = arr; }
      });
      if (!best) return { ok: false, error: '未找到可选组' };
      const want = String(lettersArg || '').split('');
      let clicked = 0;
      want.forEach((L) => {
        const idx = L.charCodeAt(0) - 65;
        if (idx >= 0 && idx < best.length) {
          const inp = best[idx];
          if (!inp.checked) { try { inp.click(); clicked++; } catch (e) {} }
        }
      });
      return { ok: true, clicked: clicked, want: want.join('') };
    },
    args: [letters]
  });
  const r = (outs || []).map((o) => o && o.result).filter(Boolean).find((x) => x && x.ok);
  if (!r) return { ok: false, error: '填入失败（预览填充器）' };
  traceC1('fill', '✓ 填入 [' + r.want + '] 点击 ' + r.clicked);
  return r;
}

async function handleC1(m) {
  try {
    const method = m && m.method;
    if (method === 'ping') return { ok: true };
    if (method === 'readQuestion') return await c1ReadQuestion();
    if (method === 'solve') {
      const q = await c1ReadQuestion();
      if (!q.ok) return q;
      const r = await C1SOLVE.solveQuestion(q);
      return { ok: true, question: q, result: r };
    }
    if (method === 'fill') return await c1Fill(String((m.payload && m.payload.letters) || ''));
    if (method === 'migrate') return await C1BANK.migrateFromLegacy();
    if (method === 'size') return { ok: true, size: await C1BANK.size() };
    if (method === 'grades') return await C1BANK.applyGrades((m.payload && m.payload.entries) || []);
    if (method === 'trace') { const d = await chrome.storage.local.get('c1Trace'); return { ok: true, list: (d.c1Trace || []).slice(-40) }; }
    return { ok: false, error: 'unknown c1 method' };
  } catch (e) {
    try { traceC1('err', 'C1: ' + String((e && e.message) || e).slice(0, 120)); } catch (e2) {}
    return { ok: false, error: String((e && e.message) || e) };
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'c1') return;
  port.onMessage.addListener((m) => {
    handleC1(m).then((r) => { try { const out = Object.assign({ id: m && m.id }, r || {}); port.postMessage(out); } catch (e) {} });
  });
});
