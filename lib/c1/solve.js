/* C1 solve v2 — bank扫描 → resolvers映射(防御双路) → 模型兜底 → 建国answer形状 */
import { normalizeString } from '../core/similarity.js';
import { cleanOptionText } from '../stem-clean.js';
import { resolveSingle, resolveMultiple, resolveJudgement, isJudgementOptions } from '../core/resolvers.js';

import * as bank from './bank.js';
import { chat, extractJson } from './api.js';
import { traceC1 } from './trace.js';

const normText = function (t) { return normalizeString(String(t || '')); };

function judgeDetect(opts) {
  try { if (typeof isJudgementOptions === 'function') { const r = isJudgementOptions(opts.map(function (o) { return o.text; })); if (typeof r === 'boolean') return r; } } catch (e) {}
  if (!opts || opts.length !== 2) return false;
  const J = /^(对|正确|√|错|错误|×|T|F|true|false)$/i;
  return J.test(normText(opts[0].text)) && J.test(normText(opts[1].text));
}

function normalizeLs(r, opts) {
  if (r == null) return '';
  let arr = null;
  if (Array.isArray(r)) arr = r;
  else if (typeof r === 'string') arr = r.replace(/[^A-F]/g, '').split('');
  else if (typeof r === 'object') {
    if (Array.isArray(r.letters)) arr = r.letters;
    else if (typeof r.letters === 'string') arr = r.letters.split('');
    else if (Array.isArray(r.indexes)) arr = r.indexes;
    else if (r.index != null) arr = [r.index];
  }
  if (!arr) return '';
  const ls = new Set();
  for (const x of arr) {
    if (typeof x === 'number' && x >= 0 && x < opts.length) ls.add(String.fromCharCode(65 + x));
    else if (typeof x === 'string') { const s = x.trim().toUpperCase(); if (/^[A-F]$/.test(s) && s.charCodeAt(0) - 65 < opts.length) ls.add(s); }
  }
  return Array.from(ls).sort().join('');
}

function resolverMap(hit, opts, isJudge) {
  const at = String(hit.answerText || '').trim();
  const answers = at ? at.split('#').map(function (s) { return s.trim(); }).filter(Boolean) : [String(hit.letters || '')];
  const optTexts = opts.map(function (o) { return o.text; });
  let r = null;
  if (isJudge) { if (typeof resolveJudgement !== 'function') return ''; r = resolveJudgement(at || String(hit.letters || ''), optTexts); }
  else {
    const multi = String(hit.letters || '').replace(/[^A-F]/g, '').length > 1;
    if (multi) { if (typeof resolveMultiple !== 'function') return ''; r = resolveMultiple(answers, optTexts); }
    else { if (typeof resolveSingle !== 'function') return ''; r = resolveSingle(answers, optTexts); }
  }
  return normalizeLs(r, opts);
}

function builtinMap(hit, opts, isJudge) {
  const out = new Set();
  const lettersRaw = String(hit.letters || '').replace(/[^A-F]/g, '');
  const at = String(hit.answerText || '');
  const segs = at ? at.split('#').map(function (s) { return cleanOptionText(s); }) : [];
  for (const seg of segs) {
    const s0 = normText(seg); if (!s0) continue;
    for (let i = 0; i < opts.length; i++) {
      const o0 = normText(cleanOptionText(opts[i].text));
      if (o0 && (o0 === s0 || s0.indexOf(o0) >= 0 || o0.indexOf(s0) >= 0)) out.add(String.fromCharCode(65 + i)); /* m57-n1a 双向包含 */
    }
  }
  if (!out.size && lettersRaw) { for (const L of lettersRaw) {   {
    const _li = L.charCodeAt(0) - 65;
    const _hO = Array.isArray(hit.opts) ? hit.opts : null;
    if (_hO && _li >= 0 && _li < _hO.length) {
      const _h0 = normText(cleanOptionText(_hO[_li]));
      if (_h0) {
        for (let _i2 = 0; _i2 < opts.length; _i2++) {
          const _o0 = normText(cleanOptionText(opts[_i2].text));
          if (_o0 && (_o0 === _h0 || _h0.indexOf(_o0) >= 0 || _o0.indexOf(_h0) >= 0)) out.add(String.fromCharCode(65 + _i2));
        }
      }
    }
  } } }
    if (!out.size && lettersRaw && !(Array.isArray(hit.opts) && hit.opts.length)) { traceC1('solve', '🔀 m57指纹失配(库条目无opts·字母直通已禁)——降级投票'); return ''; }
return Array.from(out).sort().join('');
}

export async function solveQuestion(q, env) {
  const t0 = Date.now();
  env = env || {};
  const rawOpts = (q && (q.options || q.choices)) || [];
  const opts = rawOpts.map(function (o, i) {
    if (o && typeof o === 'object') return { id: String(o.id || ('option-' + i)), label: String(o.label || String.fromCharCode(65 + i)), text: String(o.text || o.label || '') };
    return { id: 'option-' + i, label: String.fromCharCode(65 + i), text: String(o) };
  });
  const stem = String((q && (q.stem || q.title || q.text || q.question || q.body)) || '');
  if (opts.length < 2) throw new Error('C1 当前支持单选/多选/判断题——本题选项不足或为编程/填空题，请走建国流程');
  const d = String(env.direction || '');
  const typeStr = String((q && q.type) || '').toLowerCase();
  let typeMulti = /multi|多选/.test(typeStr);
  const c1Ev = q && q.typeEvidence;
  if (typeMulti && c1Ev === 'radio') { typeMulti = false; traceC1('solve', '⚠ 建国题型误判已纠正: type=multiple 但 DOM 证据=radio——按单选求解'); }
  let isJudge = judgeDetect(opts);
  if (/judge|true_false|判断/.test(typeStr)) isJudge = true;
  if (isJudge && opts.length > 2) { isJudge = false; traceC1('solve', '⚠ 题型矛盾已纠正: type=' + typeStr + ' 但选项 ' + opts.length + ' 个（判断题恒为 2 选项）——按选择题求解'); }
  traceC1('solve', '🛣️ C1求解: 「' + stem.slice(0, 30) + '」 ' + opts.length + ' 选项' + (isJudge ? ' [判断]' : '') + (typeMulti ? ' [多选]' : '') + (d ? ' · 方向=' + d : ''));

  const r = await bank.query(stem, d);
  const hit = r.hit, score = r.score;
  if (hit) traceC1('solve', '🏦 扫描: ' + Math.round(score * 100) + '% · v' + (hit.v || 0) + ' · 「' + String(hit.q).slice(0, 26) + '」');

  const evidence = [];
  if (hit) evidence.push('题库相似 ' + Math.round(score * 100) + '%（v' + (hit.v || 0) + '）：「' + String(hit.q).slice(0, 50) + '」');

  let letters = '', source = '', confidence = 0, via = '';
  const mapHit = function () {
    let ls = '';
    try { ls = resolverMap(hit, opts, isJudge); if (ls) { via = 'resolvers'; return ls; } } catch (e) { ls = ''; }
    ls = builtinMap(hit, opts, isJudge);
    if (ls) via = 'builtin';
    return ls;
  };

  const _pri = await (async () => { try { const dP = await chrome.storage.local.get('c1Priority'); return ['hybrid', 'model-first', 'kb-first'].indexOf(dP.c1Priority) >= 0 ? dP.c1Priority : 'hybrid'; } catch (eP) { return 'hybrid'; } })();
if (_pri !== 'hybrid') traceC1('solve', '⚙ 优先级=' + _pri + (_pri === 'model-first' ? '——题库仅作参考·模型投票决定' : '——题库命中加宽直答'));
if (hit && (hit.v || 0) >= 1 && score >= (_pri === 'kb-first' ? 0.75 : 0.8) && _pri !== 'model-first') {
    letters = mapHit();
    if (letters && typeMulti && letters.length < 2) { evidence.push('题库v1多选仅1项——疑似答案不全，降级问模型（题库作参考）'); letters = ''; }
    else if (letters && !typeMulti && !isJudge && letters.length > 1) { evidence.push('题库v1单选给了多字母——数据存疑，降级问模型'); letters = ''; }
    else if (letters && isJudge && letters.length !== 1) { evidence.push('题库v1判断题答案异常——降级问模型'); letters = ''; }
    else if (letters && score < 0.85) { evidence.push('题库v1灰区(80-85%)——降级问模型核对（题库作参考）'); letters = ''; }
    else if (letters) { source = '题库v1'; confidence = Math.min(88, Math.round(score * 100)); evidence.push('题库相似度≠正确率——置信度封顶88%'); }
    else evidence.push('v1映射失败（选项漂移）→ 降级问模型');
  }

  if (!letters) {
    /* m55-n4 bankRef防污染: 未核验条目不注入答案字母·仅告知存在(防旧错误偏置模型投票) */
    let bankRef = '';
    if (hit && score >= 0.65) { const _vB = (hit.v || 0) >= 1; bankRef = '历史同题(相似' + Math.round(score * 100) + '%·' + (_vB ? '已核验' : '未核验') + ')「' + String(hit.q).slice(0, 100) + '」' + (_vB ? '参考=' + String(hit.answerText || hit.letters || '').slice(0, 200) : '参考答案未提供(未核验条目·防污染·请独立判断)'); if (!_vB) traceC1('solve', '🧱 m55防污染: bankRef未核验条目仅提示存在·答案不进prompt'); }
    const optLines = opts.map(function (o, i) { return String.fromCharCode(65 + i) + '. ' + cleanOptionText(o.text).slice(0, 120); }).join('\n');
    const sys = '你是认证考试答题助手。只输出JSON {"letters":"大写字母"}，不要解释。' + (typeMulti ? '该题为多选题：禁止直接猜子集。先逐项判定——在心里对每个选项（A、B、C、D等）逐一判断其表述正确还是错误并给一行理由；然后仅将判定为正确的选项按字母序连写为letters（如 ACD）——至少两个，也可能全选；判定为错误的选项绝不进入letters；下方题库参考可能不完整，必须独立判断。' : '') + (isJudge ? '判断题：正确陈述选"正确"项字母，错误陈述选"错误"项字母。' : '');
        /* m60-n1 三票视角多样化: 主模型基线(thinking)·票2 CoT排除法·票3+ CoT文档语义 */
    const SYS_COT_ELIM = '你是认证考试答题助手。按步骤用中文解题，最后单独一行输出<answer>大写字母</answer>：1.复述题干方向（问“正确的”还是“不正确的”·单选还是多选）；2.逐项判定每个选项√或×并给一句话理由；3.自检答案方向与题干一致后输出<answer>X</answer>。不要输出JSON。';
    const SYS_COT_DOC = '你是阿里云认证考试答题助手。仅依据阿里云官方文档的语义判断，用中文：1.提取题干考察的云产品与考点；2.逐项比对各选项与官方文档语义（不确定标注“存疑”）；3.最后单独一行输出<answer>X</answer>。不要输出JSON。';
    const _sysV = function (idx) { return idx === 1 ? SYS_COT_ELIM : (idx >= 2 ? SYS_COT_DOC : sys); };
const usr = ((env && env.context) ? '【课程语境】' + String(env.context).slice(0, 80) + '——术语按该章节教学语境理解\n' : '') + (bankRef ? '【题库参考·按当前选项内容对应字母】' + bankRef + '\n' : '') + '【题目】' + stem.slice(0, 800) + '\n【选项】\n' + optLines;
    try {
      const T5 = 0.6; /* P0异构共识(免费跨模型·克众数上限): kbVoteEnsemble.enabled 时 主模型+硅基3家=4票异构·否则回退5票同模型 */ const _ensD = await chrome.storage.local.get('kbVoteEnsemble').catch(function () { return {}; }); const _ens = (_ensD && _ensD.kbVoteEnsemble) || null; const _silOn = !!(_ens && _ens.enabled && _ens.silFlow && _ens.silFlow.key && Array.isArray(_ens.silFlow.models) && _ens.silFlow.models.length > 0); const _silBase = _silOn ? String(_ens.silFlow.baseUrl || 'https://api.siliconflow.cn/v1') : ''; const _silKey = _silOn ? String(_ens.silFlow.key) : ''; const _silModels = _silOn ? _ens.silFlow.models.slice(0, 3) : []; const N5 = _silOn ? (1 + _silModels.length) : 5; const _chatPick = function (idx) { if (!_silOn) return null; if (idx === 0) return null; const mP = _silModels[(idx - 1) % _silModels.length]; return { baseUrl: _silBase, key: _silKey, model: String(mP), source: 'silFlow' }; }; if (_silOn) traceC1('solve', '🌐 P0异构共识: ' + N5 + '票 = 主模型 +' + _silModels.length + '家硅基(' + _silModels.join('·') + ')');
      const outs5 = await Promise.all(Array.from({ length: N5 }, function (_, iV) {
        return (async function () { const _pick = _chatPick((typeof iV !== 'undefined') ? iV : iV2); for (let aR = 0; aR < 3; aR++) { try { return await (function () { const _pk = _chatPick((typeof iV === 'number') ? iV : ((typeof iV2 === 'number') ? iV2 : 0)); const _ix = (typeof iV === 'number') ? iV : ((typeof iV2 === 'number') ? iV2 : 0); return _pk ? chat([{ role: 'system', content: _sysV(_ix) }, { role: 'user', content: usr }], { temperature: T5, model: _pk.model, cfgOverride: _pk }) : chat([{ role: 'system', content: _sysV(_ix) }, { role: 'user', content: usr }], { temperature: T5, thinking: { type: 'enabled' }, timeoutMs: 60000 }); })(); } catch (eV) { const msgV = String((eV && eV.message) || eV); if (aR < 2 && /429|too many|throttl|限流/i.test(msgV) && !/余额|1113/.test(msgV)) { traceC1('solve', '⏳ 票' + ((iV || 0) + 1) + ' 429限流·退避后第' + (aR + 1) + '次重试'); await new Promise(function (rW) { setTimeout(rW, 2000 * (aR + 1) + Math.floor(Math.random() * 800)); }); continue; } traceC1('solve', '✗ 票' + ((iV || 0) + 1) + '/' + N5 + ' 失败: ' + msgV.slice(0, 90)); return null; } } return null; })();
      }));
      const votes5 = {}; let okN5 = 0;
      for (const r5 of outs5) {
        if (!r5) continue;
        okN5++;
        const j5 = extractJson(r5.text) || {};
        const m5 = String(j5.letters || j5.answer || '').toUpperCase().replace(/[^A-F]/g, '');
        const v5 = Array.from(new Set(m5.split(''))).sort().join('');
        if (v5) votes5[v5] = (votes5[v5] || 0) + 1;
      }
      const keys5 = Object.keys(votes5).sort(function (a, b) { return votes5[b] - votes5[a]; });
      let top5 = keys5[0];
      let topN5 = top5 ? votes5[top5] : 0;
      let consensus5 = okN5 ? topN5 / okN5 : 0;
if (top5 && (consensus5 < 0.8 || okN5 < 3)) { const _c1st = consensus5, _t1st = top5, _n1st = topN5, _o1st = okN5; /* m63-n1 防稀释快照 */
traceC1('solve', '🔁 m49两级制: 共识' + Math.round(consensus5 * 100) + '%·有效票' + okN5 + '/' + N5 + '——共识<80%或<3票·加投' + N5 + '票合并'); const outs5b = await Promise.all(Array.from({ length: N5 }, function (_, iV2) { return (async function () { for (let aR2 = 0; aR2 < 3; aR2++) { try { return await (function () { const _pk = _chatPick((typeof iV === 'number') ? iV : ((typeof iV2 === 'number') ? iV2 : 0)); const _ix = (typeof iV === 'number') ? iV : ((typeof iV2 === 'number') ? iV2 : 0); return _pk ? chat([{ role: 'system', content: _sysV(_ix) }, { role: 'user', content: usr }], { temperature: T5, model: _pk.model, cfgOverride: _pk }) : chat([{ role: 'system', content: _sysV(_ix) }, { role: 'user', content: usr }], { temperature: T5, thinking: { type: 'enabled' }, timeoutMs: 60000 }); })(); } catch (eV2) { const msgV2 = String((eV2 && eV2.message) || eV2); if (aR2 < 2 && /429|too many|throttl|限流/i.test(msgV2) && !/余额|1113/.test(msgV2)) { await new Promise(function (rW2) { setTimeout(rW2, 2000 * (aR2 + 1) + Math.floor(Math.random() * 800)); }); continue; } return null; } } return null; })(); })); for (const r5b of outs5b) { if (!r5b) continue; okN5++; const j5b = extractJson(r5b.text) || {}; const m5b = String(j5b.letters || j5b.answer || '').toUpperCase().replace(/[^A-F]/g, ''); const v5b = Array.from(new Set(m5b.split(''))).sort().join(''); if (v5b) votes5[v5b] = (votes5[v5b] || 0) + 1; } const keys5b = Object.keys(votes5).sort(function (a, b) { return votes5[b] - votes5[a]; }); top5 = keys5b[0] || top5; topN5 = top5 ? votes5[top5] : 0; consensus5 = okN5 ? topN5 / okN5 : 0; if (typeof _c1st === 'number' && consensus5 < _c1st) { top5 = _t1st; topN5 = _n1st; okN5 = _o1st; consensus5 = okN5 ? topN5 / okN5 : 0; traceC1('solve', '⚖ m63防稀释: 合并共识低于第一轮·取第一轮更优'); } traceC1('solve', '🗳️ 合并重计: ' + topN5 + '/' + okN5 + ' 票 → ' + top5 + ' · 共识' + Math.round(consensus5 * 100) + '%'); }
      if (top5) traceC1('solve', '🗳️ 投票: ' + topN5 + '/' + okN5 + ' 票 → ' + top5 + ' · 共识' + Math.round(consensus5 * 100) + '%' + (Object.keys(votes5).length > 1 ? ' · 分布' + JSON.stringify(votes5) : ''));
      evidence.push('投票参数: T=' + T5 + '·有效票' + okN5 + '/' + N5 + '·共识' + Math.round(consensus5 * 100) + '%·分布' + JSON.stringify(votes5));
  /* m64-n1 答案盲judge第7票 */
  try {
    if (top5 && consensus5 < 0.8 && Object.keys(votes5).length >= 2 && Object.values(votes5).reduce(function (aJ, bJ) { return aJ + bJ; }, 0) === okN5) {
      const _pkJ = _chatPick(1);
      const rJ = _pkJ ? await chat([{ role: 'system', content: _sysV(1) }, { role: 'user', content: usr }], { temperature: 0.1, model: _pkJ.model, cfgOverride: _pkJ, timeoutMs: 60000 })
        : await chat([{ role: 'system', content: _sysV(1) }, { role: 'user', content: usr }], { temperature: 0.1, thinking: { type: 'enabled' }, timeoutMs: 60000 });
      if (rJ && rJ.text) {
        const jJ = extractJson(rJ.text) || {};
        const mJ = String(jJ.letters || jJ.answer || '').toUpperCase().replace(/[^A-F]/g, '');
        const vJ = Array.from(new Set(mJ.split(''))).sort().join('');
        if (vJ) {
          /* m65-n1 judge同源半票 */
          const _wJ = 0.5; /* judge恒同源: 异构开=票1同model·异构关=主模型同源 */
          votes5[vJ] = (votes5[vJ] || 0) + _wJ;
          okN5 += _wJ;
          traceC1('solve', '⚖ m65: judge同源·权重' + _wJ);
          const keysJ = Object.keys(votes5).sort(function (aJ2, bJ2) { return votes5[bJ2] - votes5[aJ2]; });
          top5 = keysJ[0] || top5;
          topN5 = top5 ? votes5[top5] : 0;
          consensus5 = okN5 ? topN5 / okN5 : 0;
          traceC1('solve', '⚖ m64 judge: 独立解=' + vJ + ' → ' + topN5 + '/' + okN5 + ' → ' + top5 + ' · 共识' + Math.round(consensus5 * 100) + '%');
        }
      }
    }
  } catch (eJ) { traceC1('solve', '⚖ m64 judge 异常: ' + String((eJ && eJ.message) || eJ).slice(0, 80)); }
  /* m66-n1 方向矛盾检测 */
  try {
    const _negR = /不正确|错误的是|不属于|不是正确/;
    const _posR = /正确的是|属于|是正确的?/;
    let _negI = -1, _posI = -1, _negV = '', _posV = '';
    outs5.forEach(function (r5m, iVm) {
      if (!r5m || !r5m.text) return;
      const _ai = r5m.text.indexOf('<answer>');
      if (_ai < 0) return;
      const _rs = r5m.text.slice(0, _ai);
      const _n = _negR.test(_rs) && !_posR.test(_rs);
      const _p = _posR.test(_rs) && !_negR.test(_rs);
      if (_n && _negI < 0) { _negI = iVm; const _jn = extractJson(r5m.text); _negV = _jn && _jn.letters ? _jn.letters : ''; }
      if (_p && _posI < 0) { _posI = iVm; const _jp = extractJson(r5m.text); _posV = _jp && _jp.letters ? _jp.letters : ''; }
    });
    if (_negI >= 0 && _posI >= 0 && _negV && _negV === _posV) {
      traceC1('solve', '⚠⚠ m66 方向矛盾: 票' + (_negI + 1) + '(反向) vs 票' + (_posI + 1) + '(正向)·同选' + _negV + '·疑似反向题误读——建议人工核对');
      evidence.push('m66方向矛盾: 票' + (_negI + 1) + '反向 vs 票' + (_posI + 1) + '正向·同选' + _negV + '(表面一致·实为矛盾)');
    }
  } catch (eM66) { traceC1('solve', '⚠ m66 异常: ' + String((eM66 && eM66.message) || eM66).slice(0, 80)); }
if (top5 && consensus5 < 0.6) traceC1('solve', '⚠ 低共识(<60%)——建议人工核对');
      const resp = { text: top5 ? JSON.stringify({ letters: top5 }) : '', model: 'self-consistency', source: 'vote' };
      const j = extractJson(resp.text) || {};
      const ml = String(j.letters || '').toUpperCase().replace(/[^A-F]/g, '');
      const valid = ml.length > 0 && ml.split('').every(function (L) { return L.charCodeAt(0) - 65 < opts.length; });
      if (valid) {
        letters = Array.from(new Set(ml.split(''))).sort().join('');
        source = '模型' + (bankRef ? '+题库参考' : '') + (resp.source ? '·' + resp.source : '');
        confidence = Math.round(consensus5 * 100);
  /* m56-n1 信校准: 全票无库锚·一致≠正确(系统性盲区)·封顶95——只改信号不改行为 */
  if (top5 && okN5 >= 3 && consensus5 >= 0.999 && !bankRef) {
    confidence = Math.min(confidence, 95);
    evidence.push('全票一致但无库锚点——三模型共享盲区风险·置信封顶95%');
    traceC1('solve', '⚖ m56信校准: 全票无锚·封顶95%·一致≠正确');
  }
          if (okN5 < 3) { const _c0 = confidence; confidence = Math.round(confidence * 0.6); evidence.push('有效票' + okN5 + '/5<3——共识分母缩小·置信降权(' + _c0 + '%→' + confidence + '%)'); traceC1('solve', '⚖ m54置信降权: okN=' + okN5 + '<3 · ' + _c0 + '%→' + confidence + '%'); } /* m54-n3 */
        if (!typeMulti && !isJudge && letters.length > 1) { confidence = 40; evidence.push('单选题模型给出多字母——存疑，请人工核对'); traceC1('solve', '⚠ G2对称守卫: 单选形状违约·模型返回[' + letters + ']·置信压至40·请人工核对'); }
if (typeMulti && letters.length < 2) { confidence = 40; evidence.push('多选题模型仍仅给出1项——存疑，请人工核对'); }
          /* m55-n5 华为严格档·模型路径: 非全票一致或有效票<3→待复核(建议字母留evidence/trace·不自动填写) */
          try { const _dM = await chrome.storage.local.get({ kbExamDir: '' }); const _dirM = String(_dM.kbExamDir || ''); if (/huawei|harmony|鸿蒙/i.test(_dirM) && letters && (okN5 < 3 || consensus5 < 0.99)) { evidence.push('模型建议[' + letters + ']·共识' + Math.round(consensus5 * 100) + '%·有效票' + okN5 + '/5——华为严格档·标记待复核不自动填写'); traceC1('solve', '🔒 m55华为严格档·模型非全票/票不足——待复核·建议[' + letters + ']'); letters = ''; source = '待复核'; confidence = 0; } } catch (_gE2) {}
      }
      traceC1('solve', '🧠 模型: [' + (letters || '∅') + '] · ' + resp.model + (resp.source ? ' · ' + resp.source : ''));
    } catch (e) {
      traceC1('solve', '🧠 模型失败: ' + String((e && e.message) || e).slice(0, 80));
      evidence.push('模型失败: ' + String((e && e.message) || e).slice(0, 60));
    }
  }

  if (!letters && hit && score >= 0.85) {
    letters = mapHit();
    if (letters && typeMulti && letters.length < 2) { letters = ''; evidence.push('v0多选仅1项——弃用'); }
    if (letters) { source = '题库v0'; confidence = Math.min(Math.round(score * 100), 60); evidence.push('v0未核验——谨慎参考·置信度封顶60%'); }
   /* m54-n1 华为严格档: v0未核验(prov>2)不自动填写·标记待复核 */
   try { const _dS = await chrome.storage.local.get({ kbExamDir: '' }); const _dirS = String(_dS.kbExamDir || ''); const _pvS = (hit.prov === undefined || hit.prov === null) ? 4 : Number(hit.prov); if (/huawei|harmony|鸿蒙/i.test(_dirS) && _pvS > 2 && letters) { traceC1('solve', '🔒 华为严格档·银行v0未核验(prov=L' + _pvS + ')——标记待复核·不自动填写'); evidence.push('华为严格档: 未核验银行条目标记待复核(prov=L' + _pvS + ')'); letters = ''; source = '待复核'; confidence = 0; } } catch (_gE1) {}
  }

  const choiceIds = letters ? letters.split('').map(function (L) { const o = opts.find(function (x) { return x.label === L; }); return o ? o.id : null; }).filter(Boolean) : [];
  const dt = Date.now() - t0;
  traceC1('solve', letters ? ('✅ [' + letters + '] ' + source + ' ' + confidence + '% · ' + dt + 'ms' + (via ? ' · ' + via : '')) : '❓ 无答案');
  const explanation = [evidence.join('；'), source ? source + '（相似 ' + Math.round(score * 100) + '%）' : ''].filter(Boolean).join(' ｜ ');
  return { ok: true, letters: letters, choiceIds: choiceIds, source: source, confidence: confidence, via: via, sim: Math.round(score * 100), explanation: explanation, evidence: evidence };
}
