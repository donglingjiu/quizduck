// lib/kb/direct-solve.js (v31 consolidated)
import { traceKb } from './kb-trace.js';
import { search as kbSearchR, buildContext as kbCtxB } from './kb-rank.js';

const tk = (ev, msg) => { try { traceKb(ev, msg); } catch (e) {} };

async function domQuestionMeta() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs && tabs[0]; if (!tab) return null;
    const fn = () => {
      function txt2(el) { return String(el.textContent || '').replace(/\s+/g, ' ').trim(); }
      let label = '';
      const els = document.querySelectorAll('body *');
      for (const el of els) {
        const t = txt2(el);
        if (!t || t.length > 40) continue;
        const m = t.match(/[\[【\[](单选题|多选题|判断题)[\]】\]]/);
        if (m) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) { label = m[1]; break; } }
      }
      let boxes = 0, radios = 0;
      document.querySelectorAll('input[type=checkbox],input[type=radio]').forEach((i) => {
        const r = i.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) { if (i.type === 'checkbox') boxes++; else radios++; }
      });
      return { label, boxes, radios };
    };
    const outs = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: fn });
    const rs = (outs || []).map((o) => o && o.result).filter(Boolean);
    return rs.find((r) => r && r.label) || rs.find((r) => r && (r.boxes + r.radios) > 0) || null;
  } catch (e) { return null; }
}

let ROLE_CACHE = null, ROLE_RELOAD_AT = 0;
async function getRoleModel(model) {
  try {
    const d = await chrome.storage.local.get({ kbRoleReloadAt: 0 });
    if (d.kbRoleReloadAt && d.kbRoleReloadAt !== ROLE_RELOAD_AT) { ROLE_RELOAD_AT = d.kbRoleReloadAt; ROLE_CACHE = null; }
  } catch (e) {}
  if (ROLE_CACHE && ROLE_CACHE.model === model) return ROLE_CACHE;
  try {
    const ar = ((await chrome.storage.local.get('kbActiveRole')).kbActiveRole) || null;
    ROLE_CACHE = (ar && ar.prompt) ? { prompt: ar.prompt, name: ar.name || '自定义', model } : null;
    if (ROLE_CACHE) tk('mode', '🎭 角色加载（此后缓存复用；角色/模型/重启时刷新）：' + ROLE_CACHE.name);
  } catch (e) { ROLE_CACHE = null; }
  return ROLE_CACHE;
}
try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.kbActiveRole) ROLE_CACHE = null; }); } catch (e) {}
import { apiSettings, apiCredentials } from '../api-settings.js'; // M2.8: 单源收编——官方配置优先(kbApiConfig仅兜底·M2.4清除后自然失效)

export async function directSolve(question) {
  let cfg = null; try { const _st6 = await apiSettings(); if (_st6 && _st6.hasKey && _st6.config && _st6.config.baseUrl) { const _c6 = await apiCredentials(_st6.config); if (_c6 && _c6.key) cfg = { baseUrl: _c6.config.baseUrl, model: _c6.config.model, apiKey: _c6.key, timeoutSeconds: _c6.config.timeoutSeconds }; } } catch (_e6) {} if (!cfg) { const _kb6 = ((await chrome.storage.local.get('kbApiConfig')).kbApiConfig) || null; if (_kb6 && _kb6.apiKey && _kb6.baseUrl && _kb6.model) cfg = _kb6; } // M2.8: 官方优先+legacy兜底
  if (!cfg || !cfg.apiKey || !cfg.baseUrl || !cfg.model) throw Object.assign(new Error('API 未配置'), { code: 'ANSWER_CONFIG' });
  const THINK_ON = /4\.[5-9]|5\./.test(cfg.model);
const kbBankDirectHit = async (msgs, curOpts) => {
  try {
    const _on0 = !!((await chrome.storage.local.get({ kbBankDirectOn: false })).kbBankDirectOn);
    let _um0 = null; for (let _i0 = (msgs || []).length - 1; _i0 >= 0; _i0--) { if (msgs[_i0] && msgs[_i0].role === 'user') { _um0 = msgs[_i0]; break; } } const cur0 = String((_um0 && _um0.content) || '').replace(/\s+/g, '');
    if (cur0.length < 30) return { on: _on0, hit: false };
    const st1 = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
    let _curDir1 = ''; try { _curDir1 = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || ''); } catch (_cdE1) {}
    const bg0 = function (s, n) { const set = new Set(); for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n)); return set; };
    const cb0 = bg0(cur0.slice(0, 1600), 2);
    let bestScore = 0, bestA = '', bestQ = '', bestRaw = '', bestAT = '', bestOP = null, bestV = 0;
    const ks0 = Object.keys(st1);
    for (let ki = 0; ki < ks0.length; ki++) {
      const e0 = st1[ks0[ki]] || {};
      if (_curDir1 && e0.d && e0.d !== _curDir1) continue;
      const et0 = String(e0.q || e0.stem || e0.question || e0.text || '').replace(/\s+/g, '').slice(0, 600);
      if (et0.length < 30) continue;
      const eb0 = bg0(et0, 2);
      let inter0 = 0; eb0.forEach(function (g) { if (cb0.has(g)) inter0++; });
      const c10 = cb0.size ? inter0 / cb0.size : 0;
      const c20 = eb0.size ? inter0 / eb0.size : 0;
      const sc0 = Math.max(c10, c20);
      if (sc0 > bestScore || (sc0 + 0.02 >= bestScore && (e0.v || 0) > bestV)) { bestScore = sc0; bestV = (e0.v || 0); try { bestAT = String(e0.answerText || ''); bestOP = (e0.options && e0.options.length) ? e0.options : null; } catch (_bAE0) {} bestRaw = String(e0.a || e0.ans || e0.answer || ''); bestA = String(e0.a || e0.ans || e0.answer || '').toUpperCase().replace(/[^A-Z]/g, ''); bestQ = et0.slice(0, 30); }
    }
    let letters0 = Array.from(new Set(bestA.split(''))).sort().join('');
    if (!letters0 && /^(正确|错误|对|错|√|×)$/.test(String(bestRaw || '').trim())) {
      let _umJ = null; for (let _ij = (msgs || []).length - 1; _ij >= 0; _ij--) { if (msgs[_ij] && msgs[_ij].role === 'user') { _umJ = msgs[_ij]; break; } }
      const _umC = String((_umJ && _umJ.content) || '');
      const _yL = [], _nL = []; let _mJ = null;
      const _reY = /([A-F])\s*[::．.、]\s*(正确|对|√)/g, _reN = /([A-F])\s*[::．.、]\s*(错误|错|×)/g;
      while ((_mJ = _reY.exec(_umC))) { if (_yL.indexOf(_mJ[1]) < 0) _yL.push(_mJ[1]); }
      while ((_mJ = _reN.exec(_umC))) { if (_nL.indexOf(_mJ[1]) < 0) _nL.push(_mJ[1]); }
      if (_yL.length === 1 && _nL.length === 1) { letters0 = /^(正确|对|√)$/.test(String(bestRaw).trim()) ? _yL[0] : _nL[0]; tk('solve', '🏦 判断题答案内容映射: 题库答案[' + String(bestRaw).trim() + '] → 选项 ' + letters0 + '（按选项内容定位，不按位置）'); }
    }
    try { if (bestAT && Array.isArray(curOpts) && curOpts.length) { const _tkL = String(bestAT).split('#').filter(Boolean); const _nl0 = []; for (const _t2 of _tkL) { const _cl2 = _t2.replace(/\s+/g, '').toLowerCase(); const _h2 = curOpts.map((o2, i2) => ({ l: String.fromCharCode(65 + i2), t: String((o2 && (o2.text || o2.content || o2.title || o2.label)) || '').replace(/\s+/g, '').toLowerCase() })).find(function (x2) { return x2.t && (x2.t === _cl2 || (x2.t.length > 3 && _cl2.length > 3 && (x2.t.indexOf(_cl2) >= 0 || _cl2.indexOf(x2.t) >= 0))); }); if (_h2 && _nl0.indexOf(_h2.l) < 0) _nl0.push(_h2.l); else { _nl0.length = 0; break; } } if (_nl0.length && _nl0.join('') !== letters0) { tk('solve', '🔗 直答文本锚定: 题库字母[' + letters0 + '] → 当前页[' + _nl0.join('') + ']（选项序不同，已按选项文本纠正）'); letters0 = _nl0.join(''); } else if (!_nl0.length && _tkL.length) tk('solve', '⚠ 直答文本锚定失败（选项文本对不上），保守沿用题库字母[' + letters0 + ']'); } } catch (_rmE0) {}; try { globalThis.__kbAnchorOk89 = false; } catch (_aE89b) {}
const hit0 = bestScore >= 0.85 && letters0.length >= 1 && (bestV >= 1 || _on0) && globalThis.__kbAnchorOk89 !== false;
    return { on: _on0, hit: hit0, sim: bestScore, letters: letters0, ref: bestQ, at: bestAT, opts: bestOP, v: bestV };
  } catch (_e0) { return { on: false, hit: false }; }
};
  const REFF = /5\.[2-9]/.test(cfg.model) ? { reasoning_effort: 'high' } : {};
  tk('solve', '🛣️ 直连求解启动 · ' + cfg.model + (THINK_ON ? ' · 思考=enabled' : '') + (REFF.reasoning_effort ? ' · 推理强度=high' : ''));; try { globalThis.__kbAnchorOk89 = true; } catch (_aE89a) {}
  tk('solve', '💡 定价事实（官方页）：glm-4.7-flash 全免费；glm-5.3=8/28 元/M；glm-5.3-flash=0.8/2.8 元/M；网页版免费≠API 免费（赠送额度用完即扣费）');
  const opts = (question && question.options) || [];
  if (!opts.length) throw Object.assign(new Error('非选择题'), { code: 'ANSWER_UNSUPPORTED' });
  const optText = (o) => String((o && (o.text || o.content || o.title || o.label)) || '');
  const letterAt = (i) => String.fromCharCode(65 + i);
  const stem = String((question.title || question.stem || question.content || question.text) || '');
  const ck = String(stem).replace(/\s+/g, '').slice(0, 64); try { globalThis.__kbLastCk93 = ck; } catch (_ckE93) {}
  try {
    const cache = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {};
    if (cache[ck] && cache[ck].letters && !((((globalThis.__kbReplayCnt97 = globalThis.__kbReplayCnt97 || {})[ck] = ((globalThis.__kbReplayCnt97[ck] || 0) + 1)) > 3)) && (((cache[ck].v || 0) >= 1 && cache[ck].opts && Object.keys(cache[ck].opts || {}).length >= 2) || (Date.now() - (cache[ck].at || 0) < 1800000))) { try { if (globalThis.__kbReplayCnt97[ck] === 4) { try { chrome.storage.local.set({ kbLoopPauseAt: Date.now() }); } catch (_pE97a) {} (async function () { try { const _t97 = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); let _snap97 = ''; if (_t97 && _t97[0]) { try { const _o97 = await chrome.scripting.executeScript({ target: { tabId: _t97[0].id }, func: function () { const _m97 = String((document.body && document.body.innerText) || '').match(/答题卡[\s\S]{0,500}/); return _m97 ? _m97[0] : ''; } }); _snap97 = ((_o97 || []).map(function (o) { return o && o.result; }).filter(Boolean)[0]) || ''; } catch (_sE97) {} } const _n97 = Object.keys(globalThis.__kbMissed97 || {}).length; Promise.resolve({ traceKb: traceKb }).then(function (m97) { try { m97.traceKb('nav', '🏁 卷尾熔断: 同题重放≥4次 → 自动流程已暂停（点【开始作答】恢复）· 弃答登记 ' + _n97 + ' 题 · 答题卡快照: ' + String(_snap97).slice(0, 380)); } catch (e97p) {} }).catch(function () {}); } catch (_pE97b) {} })(); } } catch (_pE97c) {}
      tk('solve', '📀 会话回放/凭证缓存 [' + cache[ck].letters + ']（' + Math.max(1, Math.round((Date.now() - cache[ck].at) / 86400000)) + ' 天前）→ 跳过模型直接填写');
      let cl = cache[ck].letters.split('');
try { const _co0 = cache[ck].opts || []; if (_co0.length && opts.length) { const _nl1 = []; for (const L2 of cl) { const _t3 = String(_co0[L2.charCodeAt(0) - 65] || '').replace(/\s+/g, '').toLowerCase(); if (!_t3) { _nl1.length = 0; break; } const _h3 = opts.map((o3, i3) => ({ l: String.fromCharCode(65 + i3), t: String((o3 && (o3.text || o3.content || o3.title || o3.label)) || '').replace(/\s+/g, '').toLowerCase() })).find(function (x3) { return x3.t && (x3.t === _t3 || (x3.t.length > 3 && (x3.t.indexOf(_t3) >= 0 || _t3.indexOf(x3.t) >= 0))); }); if (_h3) { if (_nl1.indexOf(_h3.l) < 0) _nl1.push(_h3.l); } else { _nl1.length = 0; break; } } if (_nl1.length) { if (_nl1.join('') !== cl.join('')) tk('solve', '🔗 缓存文本锚定: [' + cl.join('') + '] → [' + _nl1.join('') + ']（选项序已纠正）'); cl = _nl1; } } } catch (_cE0) {}
      const cIds0 = cl.map((l) => { const o = opts[l.charCodeAt(0) - 65]; return o && o.id; }).filter(Boolean);
      if (cIds0.length) return { answer: { questionId: question.questionId, type: question.type, choiceIds: cIds0, choiceId: cIds0[0] }, raw: 'CACHE:' + cache[ck].letters, cached: true };
    }
  } catch (ce0) {}
  tk('solve', '🧭 stage:缓存检查完成');
  const readerType = String(question.type || '');
  const stemType = /单选|single/i.test(stem) ? 'single' : (/多选|multiple/i.test(stem) ? 'multiple' : (/判断|judge/i.test(stem) ? 'judge' : null));
  let effMulti = false, effJudge = false, typeSrc = 'reader回退';
  try {
    const meta = await domQuestionMeta();
  tk('solve', '🧭 stage:页面题面元数据完成');
    if (meta && meta.label) { effJudge = (meta.label === '判断题'); effMulti = (meta.label === '多选题'); typeSrc = 'DOM标签[' + meta.label + ']'; }
    else if (meta && meta.boxes > 0) { effMulti = true; effJudge = false; typeSrc = 'DOM复选框x' + meta.boxes; }
    else if (meta && meta.radios > 0) { effMulti = false; effJudge = /判断|对错|judge|bool/i.test(readerType) || stemType === 'judge'; typeSrc = 'DOM单选框x' + meta.radios; }
  } catch (e) {}
  if (typeSrc === 'reader回退') {
    effJudge = /判断|对错|judge|bool/i.test(readerType) || stemType === 'judge';
    effMulti = (!/单选|single/i.test(readerType)) && (/multi|multiple|多选|多项/i.test(readerType) || stemType === 'multiple');
  }
  if (/单选|single/i.test(readerType)) effMulti = false;
  tk('solve', '📝 题型真源=' + typeSrc + ' → 多选=' + effMulti + ' 判断=' + effJudge + ' 题干=' + String(stem || '').replace(/\s+/g, '').slice(0, 14) + '（reader报:' + (readerType || '?') + '）');
try { globalThis.__kbSolveStem75 = String(stem || '').replace(/\s+/g, '').slice(0, 24); } catch (_ss75) {}
try { globalThis.__kbLoopLog81 = (globalThis.__kbLoopLog81 || []).filter(function (x81) { return x81.at > Date.now() - 600000; }); const _s81 = globalThis.__kbSolveStem75; if (_s81) { globalThis.__kbLoopLog81.push({ s: _s81, at: Date.now() }); const _n81 = globalThis.__kbLoopLog81.filter(function (x81) { return x81.s === _s81; }).length; if (_n81 >= 3) { try { chrome.storage.local.set({ kbLoopPauseAt: Date.now() }); } catch (_lE81) {} tk('solve', '🛑 循环熔断: 同一题干第' + _n81 + '次求解 → 自动流程暂停（页面疑似未前进/多题同屏/采集互踩——请截图页面后重新开始作答）'); } } } catch (_lE82) {}
  const typeDesc = effMulti ? '多选题：输出全部正确选项字母（如 ABD）' : (effJudge ? '判断题：输出 正确 或 错误' : '单选题：只输出一个字母');
  let userMsg = '题目：' + stem + '\n选项：\n' + opts.map((o, i) => letterAt(i) + '. ' + optText(o)).join('\n') + '\n要求：' + typeDesc + '；只输出答案本身，禁止解释、禁止输出推理过程。';
  try {
    if (stem && typeof kbSearchR === 'function') {
      tk('kb', '📚 直连检索知识库：' + stem.slice(0, 24) + '…');
      const hits = await Promise.race([kbSearchR(cfg.profileId || 'harmonyos-hcia', stem.slice(0, 120), 3), new Promise((_, rj) => setTimeout(() => rj(new Error('kb-timeout')), 3000))]).catch(() => null);
      if (hits && typeof kbCtxB === 'function') {
        const ctx = kbCtxB(hits, { includeLowTrust: false });
        if (ctx) { userMsg = ctx + '\n\n' + userMsg; tk('kb', '知识库上下文注入 ' + ctx.length + ' 字'); }
      } else { tk('kb', '知识库未命中，模型直答'); }
    }
  } catch (e) {}
  const messages = [];
  const role = await getRoleModel(cfg.model);
  tk('solve', '🧭 stage:角色装载完成');
  if (role) messages.push({ role: 'system', content: '【答题鸭角色】\n' + role.prompt });
  messages.push({ role: 'user', content: userMsg });
  const url = String(cfg.baseUrl).replace(/\/+$/, '') + '/chat/completions';
    try {
    const bank = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
    const qn = String(stem || '').replace(/\s+/g, '');
    if (qn.length >= 8) {
      const grams = (s) => { const st2 = new Set(); for (let i = 0; i < s.length - 1; i++) st2.add(s.slice(i, i + 2)); return st2; };
      const gq = grams(qn);
      let best = null, bs = 0;
    let _curDir0 = ''; try { _curDir0 = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || ''); } catch (_cdE0) {}
      Object.keys(bank).forEach((k) => {
      const _dE1 = bank[k] && bank[k].d; if (_curDir0 && _dE1 && _dE1 !== _curDir0) return;
        const gk = grams(k);
        let inter = 0; gk.forEach((g) => { if (gq.has(g)) inter++; });
        const sc = gk.size ? inter / Math.max(8, gk.size) : 0;
        if (sc > bs || (sc + 0.02 >= bs && ((bank[k] || {}).v || 0) > ((best || {}).v || 0))) { bs = sc; best = bank[k]; }
      });
      tk('solve', '🏦 题库扫描: 最高相似度 ' + Math.round(bs * 100) + '%（阈值40%）' + (best && best.a ? '，最佳参考=' + best.a : '，无可比条目'));
      if (best && bs >= 0.8 && best.a && ((best.v || 0) >= 1)) tk('solve', '🏦 题库权威判定: 相似度' + Math.round(bs * 100) + '% ≥ 80% → 本题以题库答案 [' + best.a + '] 为准（模型仅复核）');
      if (best && bs >= (((best.v || 0) >= 1) ? 0.85 : 0.4) && best.a) {
messages.push({ role: 'system', content: ((best.v || 0) >= 1) ? ('【题库参考·已核验v1】历史同题（相似度 ' + Math.round(bs * 100) + '%）：' + String(best.q).slice(0, 160) + '；参考答案=' + best.a + '。该答案经平台判分核验，可信度高；字母对应录入时选项顺序，请按当前页选项文本对应。') : ('【题库候选·未核验v0】历史相似题作答=' + best.a + '（未经平台判分核验，可能不正确；仅弱提示——若与题面分析矛盾，以题面为准，不要盲从此参考）。') });
tk('solve', ((best.v || 0) >= 1) ? ('🏦 题库参考[已核验v1]（相似度 ' + Math.round(bs * 100) + '%）答案=' + best.a) : ('🏦 题库候选[未核验v0]（相似度 ' + Math.round(bs * 100) + '%）弱提示=' + best.a));
      }
    }
  } catch (be0) {}
  tk('solve', '🧭 stage:题库注入完成');
  try {
    const _wsd = await chrome.storage.local.get({ kbWebSearch: true });
    globalThis.__kbWsCache = globalThis.__kbWsCache || {};
    const _clean0 = String(stem || '').replace(/^\s*[\[【(（]?\s*(单选题|多选题|判断题)\s*[\]】)）]?\s*/, '').replace(/^\s*\d{1,3}\s*[、\.．,，:：]\s*/, '').replace(/\s+/g, ' ').trim();
    const _flat0 = _clean0.replace(/\s+/g, '');
    const _sn = _flat0.slice(0, 14);
    if (_wsd.kbWebSearch !== false && _sn.length >= 10) {
      try { const _wsP = ((await chrome.storage.local.get('kbWsStore')).kbWsStore) || {}; if (_wsP[_sn] && _wsP[_sn].c) { messages.push({ role: 'system', content: '【联网搜题参考·持久库】' + _wsP[_sn].c }); tk('solve', '🔎 联网搜题命中(持久库): 摘录 ' + _wsP[_sn].c.length + ' 字（预拉取/历史沉淀）'); globalThis.__kbWsCache[_sn] = ''; } } catch (_wpe0) {}
      if (globalThis.__kbWsCache[_sn] !== undefined) {
        const _c3 = globalThis.__kbWsCache[_sn];
        if (_c3) { messages.push({ role: 'system', content: '【联网搜题参考·缓存】' + _c3 }); tk('solve', '🔎 联网搜题命中(缓存): 摘录 ' + _c3.length + ' 字'); }
      } else {
        tk('solve', '🔎 联网搜题启动（Bing·免key）');
        const _q = encodeURIComponent(_clean0.slice(0, 40));
        let _corp = '', _cnt = 0;
        let _rss = await Promise.race([fetch('https://www.bing.com/search?q=' + _q + '&format=rss&count=10'), new Promise((_, rj) => setTimeout(() => rj(new Error('rss-timeout')), 9000))]);
        if (!_rss.ok) _rss = await Promise.race([fetch('https://cn.bing.com/search?q=' + _q + '&format=rss&count=10'), new Promise((_, rj) => setTimeout(() => rj(new Error('rss-timeout')), 9000))]);
        if (_rss.ok) {
          const _xml = await _rss.text();
          const _items = [];
          const _ire = /<item>[\s\S]*?<\/item>/g; let _im;
          while ((_im = _ire.exec(_xml)) && _items.length < 6) {
            const _t = ((_im[0].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
            const _l = ((_im[0].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
            const _d0 = ((_im[0].match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
            if (_l && /^https?:\/\//.test(_l)) _items.push({ t: _t, l: _l, d: _d0 });
          }
          _cnt = _items.length;
          const _GOOD = /(cnblogs\.com|blog\.csdn\.net|csdn\.net|zhihu\.com|juejin\.cn|51cto\.com|segmentfault\.com|jianshu\.com|github\.com|gitee\.com|huawei\.com|developer\.)/i;
          const _OFF = /(developer\.huawei\.com|huawei\.com|aliyun\.com|alibabacloud\.com|docs\.|developer\.|support\.)/i;
          _items.sort((a, b) => ((_OFF.test(b.l) ? 2 : (_GOOD.test(b.l) ? 1 : 0)) - (_OFF.test(a.l) ? 2 : (_GOOD.test(a.l) ? 1 : 0))));
          for (const _it of _items.slice(0, 2)) {
            if (!(_OFF.test(_it.l) || _GOOD.test(_it.l))) continue;
            try {
              const _pg = await Promise.race([fetch(String(_it.l).replace(/^http:\/\//i, 'https://'), { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'zh-CN,zh;q=0.9' } }), new Promise((_, rj) => setTimeout(() => rj(new Error('page-timeout')), 9000))]);
              if (!_pg.ok) continue;
              let _h = await _pg.text();
              _h = _h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ');
              const _hn = _h.replace(/\s+/g, '');
              let _ix = _hn.indexOf(_sn);
              if (_ix < 0) { const _gr0 = [_flat0.slice(0, 8), _flat0.slice(Math.max(0, Math.floor(_flat0.length / 2) - 4), Math.floor(_flat0.length / 2) + 4), _flat0.slice(-8)].filter(Boolean); for (const _g0 of _gr0) { const _gi0 = _hn.indexOf(_g0); if (_gi0 >= 0) { _ix = _gi0; break; } } }
              if (_ix < 0) continue;
              const _rat = _h.length / Math.max(1, _hn.length);
              const _raw = _h.slice(Math.max(0, Math.floor(_ix * _rat) - 150), Math.floor(_ix * _rat) + 550).replace(/\s+/g, ' ').trim();
              let _host = ''; try { _host = new URL(_it.l).host; } catch (_ue) {}
              _corp += ('\n【来源 ' + _host + '】' + _it.t + ' :: ' + _raw.slice(0, 450));
              if (_corp.length > 1300) break;
            } catch (_pe) {}
          }
          if (!_corp) { const _ds0 = _items.map((x) => x && x.d).filter(Boolean).slice(0, 5); if (_ds0.length) { _corp = _ds0.map((d, i) => '【搜索摘要' + (i + 1) + '】' + d.slice(0, 220)).join('\n'); tk('solve', '🔎 正文页不可抓 → 注入搜索摘要 ' + _ds0.length + ' 条'); } }
          if (_corp) { globalThis.__kbWsCache[_sn] = _corp; try { const _wsW = ((await chrome.storage.local.get('kbWsStore')).kbWsStore) || {}; _wsW[_sn] = { c: _corp, at: Date.now(), d: String(globalThis.__kbExamDir || '') }; const _wk0 = Object.keys(_wsW); if (_wk0.length > 800) _wk0.sort((a2, b2) => ((_wsW[a2].at || 0) - (_wsW[b2].at || 0))).slice(0, _wk0.length - 300).forEach((k5) => delete _wsW[k5]); await chrome.storage.local.set({ kbWsStore: _wsW }); } catch (_wse0) {} messages.push({ role: 'system', content: '【联网搜题参考】以下为网络同题/近似题摘录，仅作参考，以题干与选项为准：' + _corp }); tk('solve', '🔎 联网搜题命中: ' + _cnt + ' 条结果，摘录 ' + _corp.length + ' 字'); }
          else tk('solve', '🔎 联网搜题: ' + _cnt + ' 条结果，正文与摘要均无可用内容');
        } else tk('solve', '🔎 联网搜题跳过（RSS HTTP ' + _rss.status + '）');
      }
    }
  } catch (_we) { tk('solve', '🔎 联网搜题跳过（' + ((_we && _we.message) || _we) + '）— 若为 Failed to fetch：勾掉再勾上「联网搜题」授权全网访问'); }
  tk('solve', '🧭 stage:上下文就绪 → 发起模型请求');
  let _wsTool = false;
  try { _wsTool = !!((await chrome.storage.local.get({ kbWebSearchTool: false })).kbWebSearchTool); } catch (_wst0) {}
  if (_wsTool) tk('solve', '🌐 模型内置联网检索启用中（官方 web_search 工具·约0.01元/次）');
  const mkBody = (mdl, mt) => JSON.stringify(Object.assign({ model: mdl, messages, temperature: 0.2, max_tokens: mt }, THINK_ON ? { thinking: { type: 'enabled' } } : {}, _wsTool ? { tools: [{ type: 'web_search', web_search: { enable: true } }] } : {}, REFF));
  const postChat = (bstr, tmo) => Promise.race([fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey }, body: bstr }), new Promise((_, rj) => setTimeout(() => rj(Object.assign(new Error('直连求解超时'), { code: 'ANSWER_TIMEOUT' })), tmo))]);
  const _bankTrust73 = true; // v74: 全局开关恢复——信任已改由条目级v1凭证门控(hit0要求bestV>=1)，无凭证条目自动只做候选 // v73信任降级: 题库答案未经平台判分核验(核验v1=0恒为0), 直答跳过模型与60-70→21分回归强相关 — 改走'题库候选+模型复核'; 判分回环(成绩页核验)建立并审计后置true恢复直答
let _bdR0 = null; try { _bdR0 = await kbBankDirectHit(messages, opts); } catch (_bdE0) { _bdR0 = null; }
  let res;
  if (_bdR0 && _bdR0.hit && _bankTrust73) { tk('solve', '🏦 题库直答 [' + _bdR0.letters + '] 相似度' + Math.round(_bdR0.sim * 100) + '%（最佳=' + _bdR0.ref + '…）→ 跳过模型（题库=平台判分依据）'); res = new Response(JSON.stringify({ choices: [{ message: { content: '答案：[' + _bdR0.letters + ']' } }] }), { status: 200 }); }
  else if (_bdR0 && _bdR0.sim >= 0.85) { tk('solve', '🏦 题库直答候选 [' + _bdR0.letters + '] 相似度' + Math.round(_bdR0.sim * 100) + '%（条目无平台核验凭证v1——仅候选参考，模型复核中）'); res = await postChat(mkBody(cfg.model, THINK_ON ? 12288 : 4096), 180000); }
  else res = await postChat(mkBody(cfg.model, THINK_ON ? 12288 : 4096), 180000);
  if (!res.ok && res.status === 400) { tk('solve', '⚠ thinking/reasoning 参数被拒（HTTP 400），降级裸参数重试'); res = await postChat(JSON.stringify({ model: cfg.model, messages, temperature: 0.2, max_tokens: THINK_ON ? 8192 : 2048 }), 150000); }
  if (!res.ok) throw Object.assign(new Error('模型 HTTP ' + res.status), { code: 'ANSWER_HTTP' });
  const j = await res.json();
  const content = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '');
if (!content.trim() || content.trim() === '[]' || content.trim() === 'null') throw Object.assign(new Error('模型空响应（content为空/[]）——thinking预算耗尽形态，判失败换下家'), { code: 'ANSWER_EMPTY' });
  tk('solve', '🧠 模型返回 ' + content.length + ' 字：' + content.replace(/\s+/g, ' ').slice(0, 80));
  let letters = [];
  const ma = content.match(/答案[:：\s]*([A-Fa-f]{1,6})/);
  if (ma) letters = ma[1].toUpperCase().split('');
  if (!letters.length) {
    const reRun = /(?<![A-Za-z])([A-F]{1,6})(?![A-Za-z])/g;
    const up = content.toUpperCase();
    let mRun;
    while ((mRun = reRun.exec(up))) { for (const ch of mRun[1]) if (!letters.includes(ch)) letters.push(ch); }
    if (effMulti && letters.length === 1 && (up.match(/[A-F]/g) || []).length > 1) tk('solve', '⚠ 疑似漏解析：原文[' + content.slice(0, 40) + '] 仅解析出[' + letters.join('') + ']');
  }
  if (!letters.length) { const c0 = content.trim().charAt(0).toUpperCase(); if (/[A-F]/.test(c0)) letters = [c0]; }
  try {
    const vd = await chrome.storage.local.get({ kbVerifyModel: '' });
    const _vmRaw = String(vd.kbVerifyModel || '').trim();
    const _vAt = _vmRaw.indexOf('@');
    const _v70off = true; const vm = (_v70off && _vAt < 0) ? '' : (_vAt >= 0 ? _vmRaw.slice(0, _vAt) : _vmRaw).trim(); if (false) tk('solve', '🔬 交叉验证停用（v70：同源校验通道401未根治——副模型[' + _vmRaw.slice(0, 30) + ']暂不参与，主答案不受影响；v71修复后自动恢复）');
    const vBase = _vAt >= 0 ? _vmRaw.slice(_vAt + 1).split('#')[0].trim() : '';
    const vKey = _vmRaw.indexOf('#') >= 0 ? _vmRaw.slice(_vmRaw.indexOf('#') + 1).trim() : '';
const vUrl = ''; // v79退役: 交叉验证通道(401悬案+双套实现, v81以异构模型重建)
const vAuth = ''; // v79退役
    try { const _vmj = String(vm || '').match(/glm-(\d+)/); const _mmj = String(cfg.model || '').match(/glm-(\d+)/); if (_vmj && _mmj && +_vmj[1] < +_mmj[1]) tk('solve', '⚠ 校验模型(' + vm + ')版本低于主模型(' + cfg.model + ')——不一致时可能被弱校验降级，免费方案建议校验框留空'); } catch (_vw0) {}
    if (vBase) tk('solve', '🔬 校验源（外部）: ' + vm + ' @ ' + vBase + (vKey ? ' · 独立Key' : ' · 复用主Key'));
    if (vm) {
      tk('solve', '🔬 交叉验证启动（' + vm + (vm === cfg.model ? '·同模型复核' : '·异构校验') + '）');
      const vBody = vBase ? JSON.stringify({ model: vm, messages, temperature: 0.2, max_tokens: 1024 }) : mkBody(vm, 1024);
      const vRes = await Promise.race([fetch(vUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + vAuth }, body: vBody }), new Promise((_, rj) => setTimeout(() => rj(new Error('verify-timeout')), 60000))]);
      if (vRes.ok) {
        const vj = await vRes.json();
        const vContent = String((vj.choices && vj.choices[0] && vj.choices[0].message && vj.choices[0].message.content) || '');
        let vL = [];
        const vMa = vContent.match(/答案[:：\s]*([A-Fa-f]{1,6})/);
        if (vMa) vL = vMa[1].toUpperCase().split('');
        if (!vL.length) { const reRun2 = /(?<![A-Za-z])([A-F]{1,6})(?![A-Za-z])/g; const vUp = vContent.toUpperCase(); let mm2; while ((mm2 = reRun2.exec(vUp))) { for (const ch2 of mm2[1]) if (!vL.includes(ch2)) vL.push(ch2); } }
        if (!vL.length) { const c02 = vContent.trim().charAt(0).toUpperCase(); if (/[A-D]/.test(c02)) vL = [c02]; }
        if (!vL.length && effJudge) { const isF2 = /错误|错的?|不对|否|×|false/i.test(vContent); const isT2 = !isF2 && /正确|对的?|是|√|true/i.test(vContent); const cand2 = opts.map((o, i) => ({ l: String.fromCharCode(65 + i), t: optText(o) })).filter((x) => (isT2 && /正确|对|是|√|true/i.test(x.t)) || (isF2 && /错误|错|否|×|false/i.test(x.t))); if (cand2.length) vL = [cand2[0].l]; }
        if (!effMulti && vL.length > 1) vL = [vL[0]];
        const ka = letters.slice().sort().join(''), kbv = vL.slice().sort().join('');
        if (vL.length && !letters.length) { tk('solve', '🔬 主模型无字母，采用副模型 [' + vL.join('') + ']（' + vm + '）'); letters = vL; }
        else if (vL.length && ka === kbv) { tk('solve', '🔬 ✓ 双模型一致 [' + letters.join('') + ']（' + vm + '）'); }
        else if (vL.length) {
          tk('solve', '🔬 ⚠ 双模型不一致 主[' + letters.join('') + '] 副[' + vL.join('') + '] → 启动仲裁复核');
          let arbOk = false;
          try {
            const arbMsg = messages.concat([{ role: 'user', content: '两位评审对该题给出不同答案：评审甲=' + letters.join('') + '，评审乙=' + vL.join('') + '。请依据题干、选项与以上资料独立复核，只输出最终答案字母（多选题输出全部字母），禁止解释。' }]);
            const arbBody = JSON.stringify(Object.assign({ model: cfg.model, messages: arbMsg, temperature: 0.2, max_tokens: 2048 }, THINK_ON ? { thinking: { type: 'enabled' } } : {}, REFF));
            const arbRes = await Promise.race([fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey }, body: arbBody }), new Promise((_, rj) => setTimeout(() => rj(new Error('arbiter-timeout')), 90000))]);
            if (arbRes.ok) {
              const aj = await arbRes.json();
              const ac = String((aj.choices && aj.choices[0] && aj.choices[0].message && aj.choices[0].message.content) || '');
              let aL = [];
              const am3 = ac.match(/答案[:：\s]*([A-Fa-f]{1,6})/);
              if (am3) aL = am3[1].toUpperCase().split('');
              if (!aL.length) { const rr3 = /(?<![A-Za-z])([A-F]{1,6})(?![A-Za-z])/g; const au3 = ac.toUpperCase(); let m4; while ((m4 = rr3.exec(au3))) { for (const ch3 of m4[1]) if (!aL.includes(ch3)) aL.push(ch3); } }
              if (!aL.length && effJudge) { const iF = /错误|错的?|不对|否|×|false/i.test(ac); const iT = !iF && /正确|对的?|是|√|true/i.test(ac); const cj2 = opts.map((o, i) => ({ l: String.fromCharCode(65 + i), t: optText(o) })).filter((x) => (iT && /正确|对|是|√|true/i.test(x.t)) || (iF && /错误|错|否|×|false/i.test(x.t))); if (cj2.length) aL = [cj2[0].l]; }
              if (!effMulti && aL.length > 1) aL = [aL[0]];
              if (aL.length) { arbOk = true; tk('solve', '🔬 ⚖ 仲裁结果 [' + aL.join('') + ']（主模型复核采纳）'); letters = aL; }
            }
          } catch (ae2) {}
          if (!arbOk) { tk('solve', '🔬 仲裁不可用/未解析 → 采用副模型 [' + vL.join('') + ']（' + vm + '）'); letters = vL; }
        }
        else { tk('solve', '🔬 副模型答案无法解析，保留主答案 [' + letters.join('') + ']'); }
      } else { tk('solve', '🔬 交叉验证跳过（副模型 HTTP ' + vRes.status + '，检查模型名是否可用）'); }
    }
  } catch (ve2) { tk('solve', '🔬 交叉验证跳过（' + ((ve2 && ve2.message) || ve2) + '）'); }
  if (!letters.length && effJudge) {
    const isFj = /错误|错的?|不对|否|×|false/i.test(content);
    const isTj = !isFj && /正确|对的?|是|√|true/i.test(content);
    if (isTj || isFj) {
      const candj = opts.map((o, i) => ({ l: String.fromCharCode(65 + i), t: optText(o) })).filter((x) => (isTj && /正确|对|是|√|true/i.test(x.t)) || (isFj && /错误|错|否|×|false/i.test(x.t)));
      if (candj.length) { letters = [candj[0].l]; tk('solve', '🔀 判断题归一化：' + (isTj ? '正确' : '错误') + ' → ' + letters[0] + '. ' + String(candj[0].t).slice(0, 10)); }
    }
  }
  let choiceIds = [];
  if (!letters.length && effJudge) {
    const hit = opts.find((o) => (/正确|对/.test(content) && /正确|对/.test(optText(o))) || (/错误|错/.test(content) && /错误|错/.test(optText(o))));
    if (hit) choiceIds = [hit.id];
  }
  if (!effMulti && letters.length > 1) { tk('solve', '⚠ ' + (effJudge ? '判断' : '单选') + '题模型返回 ' + letters.length + ' 个字母（' + letters.join('') + '），仅取首个 ' + letters[0]); letters = [letters[0]]; }
  if (!choiceIds.length && letters.length) choiceIds = letters.map((l) => { const o = opts[l.charCodeAt(0) - 65]; return o && o.id; }).filter(Boolean);
  if (!choiceIds.length) throw Object.assign(new Error('无法解析模型答案：' + content.slice(0, 50)), { code: 'ANSWER_PARSE' });
  tk('solve', '✅ 解析字母[' + letters.join(',') + '] → 填 ' + choiceIds.length + ' 个' + (effMulti ? '（多选）' : '（单选）'));
  try {
    const cache = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {};
    Object.keys(cache).forEach((k3) => { if (cache[k3] && !cache[k3].letters) delete cache[k3]; });
    if (letters.length) cache[ck] = { letters: letters.join(''), n: choiceIds.length, at: Date.now(), v: 0 };
    const keys2 = Object.keys(cache);
    if (keys2.length > 500) keys2.sort((a, b) => (cache[a].at || 0) - (cache[b].at || 0)).slice(0, keys2.length - 500).forEach((k2) => delete cache[k2]);
    try { if (cache[ck] && String(stem || '').length >= 8) { cache[ck].stem = String(stem).slice(0, 200); const _cand0 = (typeof choices !== 'undefined' && choices) || (typeof opts !== 'undefined' && opts) || []; cache[ck].opts = _cand0.map(function (o0) { return String((o0 && o0.text) || '').slice(0, 120); }).filter(Boolean); } } catch (_stE0) {} await chrome.storage.local.set({ kbAnswerCache: cache, kbLastAnswer: { letters: letters.join(''), n: choiceIds.length, at: Date.now(), k: ck, stem: String(stem || '').slice(0, 200) } });
  } catch (e) {}
  return { answer: { questionId: question.questionId, type: question.type, choiceIds, choiceId: choiceIds[0] }, raw: content };
}