// 题库接水 UI（自包含模块——不改动 panel.js；服务端权威库 syncBank 配置）
const $ = (id) => document.getElementById(id);
const send = (message) => chrome.runtime.sendMessage({ type: 'command', ...message });

async function refreshCount() {
  try {
    const r = await send({ action: 'bankStatus' });
    if (r && r.ok) { const n = (r.data && r.data.count) || 0; const el = $('bank-count'); if (el) el.textContent = n ? ('已加载 ' + n + ' 条') : '未同步'; }
  } catch (e) { /* SW 未就绪时忽略 */ }
}

async function withStatus(fn) {
  const el = $('bank-status');
  try { await fn(el); } catch (e) { if (el) el.textContent = '操作失败：' + String((e && e.message) || e); }
}

$('bank-sync')?.addEventListener('click', () => withStatus(async (el) => {
  const serverUrl = (($('bank-server-url') || {}).value || '').trim();
  const token = (($('bank-token') || {}).value || '').trim();
  const key = (($('bank-aes-key') || {}).value || '').trim();
  if (!serverUrl || !token || !key) { if (el) el.textContent = '请先填写服务地址、令牌与解密密钥三项。'; return; }
  if (el) el.textContent = '正在同步题库…';
  $('bank-sync')?.setAttribute('disabled', '');
  try {
    const r = await send({ action: 'bankSync', serverUrl, token, key });
    if (r && r.ok) {
      const n = (r.data && r.data.count) || 0;
      if (el) el.textContent = n ? ('同步成功：已加载 ' + n + ' 条题库。') : '同步成功但题库为空。';
      if (n) { try { chrome.storage.local.set({ bankServerUrl: serverUrl }); } catch (e2) {} }
      refreshCount();
    } else if (el) { el.textContent = '同步失败：' + String((r && r.error) || '未知错误'); }
  } finally { $('bank-sync')?.removeAttribute('disabled'); }
}));

$('bank-clear')?.addEventListener('click', () => withStatus(async (el) => {
  const r = await send({ action: 'bankClear' });
  if (r && r.ok) { if (el) el.textContent = '已清除内存题库。'; refreshCount(); }
  else if (el) { el.textContent = '清除失败：' + String((r && r.error) || '未知错误'); }
}));

try { chrome.storage.local.get('bankServerUrl').then((v) => { const val = v && v.bankServerUrl; if (val && $('bank-server-url')) $('bank-server-url').value = val; }).catch(() => {}); } catch (e3) {}
refreshCount();
