/* ===== C1 solve — 单次求解管线：扫描→锚定→模型。无循环、无自动填写 ===== */
import { normalizeString } from '../core/similarity.js';
import { cleanOptionText } from '../stem-clean.js';
import * as bank from './bank.js';
import { chat, extractJson } from './api.js';
import { traceC1 } from './trace.js';

const normText = (t) => normalizeString(String(t || ''));

function detectJudge(curOpts) {
  if (!curOpts || curOpts.length !== 2) return false;
  const J = /^(对|正确|√|错|错误|×)$/;
  return J.test(normText(curOpts[0])) && J.test(normText(curOpts[1]));
}

function judgeLetters(hit, curOpts) {
  const raw = String(hit.answerText || '').trim() || String(hit.letters || '');
  if (/^(正确|对|√)$/.test(raw)) {
    for (let i = 0; i < curOpts.length; i++) if (/^(正确|对|√)$/.test(normText(curOpts[i]))) return String.fromCharCode(65 + i);
  }
  if (/^(错误|错|×)$/.test(raw)) {
    for (let i = 0; i < curOpts.length; i++) if (/^(错误|错|×)$/.test(normText(curOpts[i]))) return String.fromCharCode(65 + i);
  }
  return String(hit.letters || '').replace(/[^A-F]/g, '');
}

function anchorLetters(hit, curOpts) {
  const out = new Set();
  const lettersRaw = String(hit.letters || '').replace(/[^A-F]/g, '');
  const at = String(hit.answerText || '');
  const segs = at ? at.split('#').map(function (s) { return cleanOptionText(s); }) : [];
  for (const seg of segs) {
    const s0 = normText(seg);
    if (!s0) continue;
    for (let i = 0; i < curOpts.length; i++) {
      const o0 = normText(cleanOptionText(curOpts[i]));
      if (o0 && (o0 === s0 || s0.includes(o0))) out.add(String.fromCharCode(65 + i));
    }
  }
  if (!out.size && lettersRaw) {
    for (const L of lettersRaw) if (L.charCodeAt(0) - 65 < curOpts.length) out.add(L);
  }
  return Array.from(out).sort().join('');
}

export async function solveQuestion(q) {
  const t0 = Date.now();
  const stem = String((q && q.stem) || '');
  const curOpts = ((q && q.opts) || []).map(function (o) { return String(o); });
  const d = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || '');
  const isJudge = (q && q.qtype === 'judge') || detectJudge(curOpts);
  traceC1('solve', '🛣️ C1求解: 「' + stem.slice(0, 30) + '」 选项' + curOpts.length + (isJudge ? ' [判断]' : '') + ' · 方向=' + (d || '未设'));

  const r = await bank.query(stem, d);
  const hit = r.hit, score = r.score;
  if (hit) traceC1('solve', '🏦 扫描: ' + Math.round(score * 100) + '% · v' + (hit.v || 0) + ' · 「' + String(hit.q).slice(0, 26) + '」');

  let letters = '', source = '', confidence = 0;
  const evidence = [];
  if (hit) evidence.push('题库相似 ' + Math.round(score * 100) + '%（v' + (hit.v || 0) + '）：「' + String(hit.q).slice(0, 50) + '」');

  /* 1) v1 权威 ≥80%：直接采信不问模型 */
  if (!letters && hit && (hit.v || 0) >= 1 && score >= 0.8) {
    const m = isJudge ? judgeLetters(hit, curOpts) : anchorLetters(hit, curOpts);
    if (m) { letters = m; source = '题库v1'; confidence = Math.round(score * 100); }
    else evidence.push('v1映射失败（选项序漂移）→ 降级问模型');
  }

  /* 2) 模型单发（带题库参考注入） */
  if (!letters) {
    const bankRef = (hit && score >= 0.4)
      ? ('历史同题(相似度' + Math.round(score * 100) + '%·' + ((hit.v || 0) >= 1 ? '已核验' : '未核验') + ')「' + String(hit.q).slice(0, 100) + '」参考答案=' + (hit.letters || hit.answerText || ''))
      : '';
    const optLines = curOpts.map(function (o, i) { return String.fromCharCode(65 + i) + '. ' + cleanOptionText(o).slice(0, 120); }).join('\n');
    const sys = '你是认证考试答题助手。只输出JSON {"letters":"大写字母"}，不要解释。' + (isJudge ? '判断题：正确陈述选"正确"项字母，错误陈述选"错误"项字母。' : '');
    const usr = (bankRef ? '【题库参考·按当前选项内容对应字母】' + bankRef + '\n' : '') + '【题目】' + stem.slice(0, 800) + '\n【选项】\n' + optLines;
    try {
      const resp = await chat([{ role: 'system', content: sys }, { role: 'user', content: usr }]);
      const j = extractJson(resp.text) || {};
      const ml = String(j.letters || '').toUpperCase().replace(/[^A-F]/g, '');
      const valid = ml.length > 0 && ml.split('').every(function (L) { return L.charCodeAt(0) - 65 < curOpts.length; });
      if (valid) {
        letters = ml;
        source = '模型' + (bankRef ? '+题库参考' : '');
        confidence = (hit && (hit.v || 0) >= 1 && score >= 0.8) ? 75 : 55;
      }
      traceC1('solve', '🧠 模型: [' + (letters || '∅') + '] · ' + resp.model);
    } catch (e) {
      traceC1('solve', '🧠 模型失败: ' + String((e && e.message) || e).slice(0, 80));
      evidence.push('模型失败: ' + String((e && e.message) || e).slice(0, 60));
    }
  }

  /* 3) 兜底：v0 强相似映射 */
  if (!letters && hit && score >= 0.85) {
    const m = isJudge ? judgeLetters(hit, curOpts) : anchorLetters(hit, curOpts);
    if (m) { letters = m; source = '题库v0'; confidence = Math.round(score * 100); evidence.push('v0未核验——谨慎参考'); }
  }

  const dt = Date.now() - t0;
  traceC1('solve', letters ? ('✅ [' + letters + '] ' + source + ' ' + confidence + '% · ' + dt + 'ms') : '❓ 无答案');
  return { ok: true, letters: letters, source: source, confidence: confidence, evidence: evidence, sim: Math.round(score * 100) };
}
