/* ===== C1 预览卡（在手模式 v1）——正式面板重设计于下一轮 ===== */
const card = document.createElement('section');
card.id = 'c1-card';
card.style.cssText = 'margin:10px 0;padding:10px 12px;border:2px solid #2563eb;border-radius:10px;background:#f8faff;font-size:13px;color:#1f2937';
card.innerHTML = [
  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">',
  '<b style="color:#2563eb">🦆 C1 在手模式（预览）</b>',
  '<span id="c1-dir" style="font-size:12px;color:#6b7280"></span>',
  '</div>',
  '<div id="c1-q" style="min-height:20px;color:#374151;line-height:1.5">点【读取当前题】识别页面题目</div>',
  '<div id="c1-ans" style="margin-top:6px;color:#111;font-weight:600"></div>',
  '<div id="c1-ev" style="margin-top:4px;font-size:12px;color:#6b7280;line-height:1.5"></div>',
  '<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">',
  '<button id="c1-read" style="padding:4px 10px;cursor:pointer">📖 读取当前题</button>',
  '<button id="c1-solve" style="padding:4px 10px;cursor:pointer;background:#2563eb;color:#fff;border:none;border-radius:4px">🔍 求解本题</button>',
  '<button id="c1-fill" style="padding:4px 10px;cursor:pointer">✓ 填入</button>',
  '<button id="c1-mig" style="padding:4px 10px;cursor:pointer">📥 迁移旧库</button>',
  '<button id="c1-log" style="padding:4px 10px;cursor:pointer">📋 日志</button>',
  '</div>',
  '<div id="c1-logbox" style="display:none;margin-top:6px;font-size:11px;color:#555;max-height:140px;overflow:auto;background:#fff;border:1px solid #e5e7eb;border-radius:6px;padding:6px"></div>'
].join('');
document.body.appendChild(card);

let port = null, seq = 0;
const pending = new Map();
function rpc(method, payload, timeoutMs) {
  return new Promise((resolve) => {
    try {
      if (!port) {
        port = chrome.runtime.connect({ name: 'c1' });
        port.onMessage.addListener((m) => { if (m && m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
        port.onDisconnect.addListener(() => { port = null; });
      }
      const id = ++seq;
      pending.set(id, resolve);
      port.postMessage({ id: id, method: method, payload: payload || {} });
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ ok: false, error: '超时' }); } }, timeoutMs || 150000);
    } catch (e) { resolve({ ok: false, error: String((e && e.message) || e) }); }
  });
}

let lastQ = null, lastR = null;
const $ = (id) => document.getElementById(id);
function showQ(q) { $('c1-q').textContent = '【' + (q.qtype || '?') + '】' + (q.stem || '').slice(0, 160); }
function showR(r) {
  if (!r) { $('c1-ans').textContent = ''; $('c1-ev').textContent = ''; return; }
  $('c1-ans').textContent = r.letters ? ('✅ 答案 [' + r.letters + '] · ' + r.source + ' · ' + r.confidence + '%') : '❓ 未得出答案';
  $('c1-ev').textContent = (r.evidence || []).join(' ｜ ');
}

async function refreshDir() { const d = await chrome.storage.local.get({ kbExamDir: '' }); $('c1-dir').textContent = '方向: ' + (d.kbExamDir || '未设'); }
refreshDir();

$('c1-read').onclick = async () => { const r = await rpc('readQuestion'); if (r.ok) { lastQ = r; showQ(r); lastR = null; showR(null); } else { $('c1-q').textContent = '⚠ ' + (r.error || '读题失败'); } };
$('c1-solve').onclick = async () => {
  $('c1-ans').textContent = '⏳ 求解中…';
  const r = await rpc('solve', {}, 150000);
  if (r.ok) { lastQ = r.question; lastR = r.result; showQ(r.question); showR(r.result); } else { $('c1-ans').textContent = '⚠ ' + (r.error || '求解失败'); }
};
$('c1-fill').onclick = async () => {
  if (!lastR || !lastR.letters) { $('c1-ans').textContent = '⚠ 先求解得出答案'; return; }
  const r = await rpc('fill', { letters: lastR.letters });
  if (r.ok) { $('c1-ev').textContent = '已填入 [' + r.want + ']（请核对页面勾选）'; } else { $('c1-ev').textContent = '⚠ 填入失败: ' + (r.error || ''); }
};
$('c1-mig').onclick = async () => { const r = await rpc('migrate'); $('c1-ev').textContent = r.ok ? ('迁移完成: ' + (r.migrated || 0) + ' 条入库（库 ' + r.size + '）' + (r.skipped ? '·已非空跳过' : '')) : ('⚠ ' + (r.error || '')); refreshDir(); };
$('c1-log').onclick = async () => {
  const box = $('c1-logbox');
  if (box.style.display === 'none') { box.style.display = 'block'; const r = await rpc('trace'); box.textContent = (r.list || []).map((e) => new Date(e.at).toISOString().slice(11, 19) + ' ' + e.msg).join('\n') || '（空）'; }
  else box.style.display = 'none';
};
