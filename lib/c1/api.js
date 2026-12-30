/* C1 api v2 — 两段式建国配置(apiSettings→apiCredentials)优先 + kbApiConfig 兜底 + 错误文案透传 */
import { apiSettings, apiCredentials } from '../api-settings.js';
import { traceC1 } from './trace.js';

let _lastSource = '';
export function lastConfigSource() { return _lastSource; }

export async function resolveConfig() { /* m56-n6 两段式配置对外导出(syllabus复活依赖) */
  let friendly = '';
  let cfg = null;
  try {
    const s = await apiSettings();
    if (s && s.config && s.config.baseUrl && s.hasKey) {
      const c = await apiCredentials(s.config);
      if (c && c.key) cfg = { baseUrl: c.config.baseUrl, model: c.config.model, timeoutSeconds: c.config.timeoutSeconds, key: c.key, source: '官方apiSettings' };
    } else if (s && s.locked) friendly = 'API Key 已加密锁定，请到设置中输入口令解锁';
    else friendly = '尚未配置 API Key：请到 设置 → 模型连接 粘贴保存（或沿用旧版 C1 配置）';
  } catch (e) { friendly = String((e && e.message) || e); }
  if (!cfg) {
    const { kbApiConfig } = await chrome.storage.local.get('kbApiConfig');
    if (kbApiConfig && kbApiConfig.baseUrl && kbApiConfig.apiKey) {
      cfg = { baseUrl: kbApiConfig.baseUrl, model: kbApiConfig.model, key: kbApiConfig.apiKey, source: 'kbApiConfig(legacy)' };
    }
  }
  if (!cfg) throw new Error(friendly || 'API 未配置');
  return cfg;
}

export async function chat(messages, opts) {
  opts = opts || {};
  const cfg = ((opts && opts.cfgOverride) || await resolveConfig());
  _lastSource = cfg.source || '?'; const _src = cfg.source || '?';
  const base = String(cfg.baseUrl).replace(/\/+$/, '');
  const url = /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
  const tmo = opts.timeoutMs || (cfg.timeoutSeconds ? cfg.timeoutSeconds * 1000 : 90000);
  let lastErr = '';
  for (let attempt = 0; attempt < (opts.timeoutMs ? 1 : 3); attempt++) {
    const ctl = new AbortController();
    const tm = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, tmo);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify({ model: opts.model || cfg.model, messages: messages, temperature: opts.temperature || 0.2, thinking: opts.thinking }),
        signal: ctl.signal
      });
      if (res.status === 429) { const j4 = await res.json().catch(function () { return {}; }); const m4 = String((j4.error && j4.error.message) || ''); const c4 = String((j4.error && j4.error.code) || ''); if (c4 === '1113' || /余额|资源包/.test(m4)) throw new Error('余额不足(1113)·此模型需充值——免费方案: 设置→模型连接 把模型改为glm-4.7-flash'); lastErr = '429限流' + (c4 ? '(code ' + c4 + ')' : ''); await new Promise(function (r) { setTimeout(r, 1500 * (attempt + 1)); }); continue; }
      if (!res.ok) {
        const j = await res.json().catch(function () { return {}; });
        throw new Error('HTTP ' + res.status + ' ' + String((j.error && j.error.message) || '').slice(0, 120));
      }
      const j = await res.json();
      const c = String((((j.choices || [])[0] || {}).message || {}).content || '');
      if (!c) throw new Error('空响应');
      traceC1('api', '🔌 ' + _src + ' · ' + (opts.model || cfg.model));
      return { text: c, model: opts.model || cfg.model, source: _src };
    } catch (e) {
      if (String(e && e.name) === 'AbortError') { lastErr = '超时' + tmo + 'ms'; await new Promise(function (r) { setTimeout(r, 800); }); continue; }
      throw e;
    } finally { clearTimeout(tm); }
  }
  throw new Error('API失败: ' + lastErr);
}

export function extractJson(text) {
  const s = String(text || '');
    const _am = s.match(/<answer>\s*([A-Fa-f]{1,6})\s*<\/answer>/i); if (_am) return { letters: _am[1].toUpperCase() };
const m = s.match(/\{[\s\S]*\}/) || s.match(/\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}
