/* ===== C1 api — 单发模型调用：超时/429退避/400清晰报错。无角色注入（人设只由调用点显式拼装） ===== */
export async function chat(messages, opts) {
  opts = opts || {};
  const cfg = ((await chrome.storage.local.get('kbApiConfig')).kbApiConfig) || null;
  if (!cfg || !cfg.apiKey || !cfg.baseUrl || !cfg.model) throw new Error('API未配置——请先在设置里配置模型');
  const url = String(cfg.baseUrl).replace(/\/+$/, '') + '/chat/completions';
  const tmo = opts.timeoutMs || 90000;
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctl = new AbortController();
    const tm = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, tmo);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
        body: JSON.stringify({ model: opts.model || cfg.model, messages: messages, temperature: 0.2 }),
        signal: ctl.signal
      });
      if (res.status === 429) { lastErr = '429限流'; await new Promise(function (r) { setTimeout(r, 1500 * (attempt + 1)); }); continue; }
      if (!res.ok) {
        const j = await res.json().catch(function () { return {}; });
        throw new Error('HTTP ' + res.status + ' ' + String((j.error && j.error.message) || '').slice(0, 120));
      }
      const j = await res.json();
      const c = String((((j.choices || [])[0] || {}).message || {}).content || '');
      if (!c) throw new Error('空响应');
      return { text: c, model: opts.model || cfg.model };
    } catch (e) {
      if (String(e && e.name) === 'AbortError') { lastErr = '超时' + tmo + 'ms'; await new Promise(function (r) { setTimeout(r, 800); }); continue; }
      throw e;
    } finally { clearTimeout(tm); }
  }
  throw new Error('API失败: ' + lastErr);
}

/* 提取首个 JSON 对象/数组 */
export function extractJson(text) {
  const s = String(text || '');
  const m = s.match(/\{[\s\S]*\}/) || s.match(/\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}
