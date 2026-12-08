import { all } from './kb-store.js';
import { classifySource } from './source-trust.js';

function grams(s, n = 2) {
  return new Set((String(s).toLowerCase().replace(/\s+/g, '').match(new RegExp('.{1,' + n + '}', 'g')) || []));
}
function jaccard(a, b) {
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter);
}
// tiers: 0=doc 1=official 2=csdn 3=community 4=tieba(low)
const MULT = { 0: 2.2, 1: 1.6, 2: 1.0, 3: 0.6, 4: 0.25 };
function effMeta(item) {
  if (item.source === 'quiz') {
    const src = String(item.src || '');
    if (src && src !== 'web') return { tier: 0, label: '文档抽题' };
    const c = classifySource(src);
    return { tier: c.tier, label: c.label + '抽题' };
  }
  if (item.source === 'doc') return { tier: 0, label: '上传文档' };
  const c = classifySource(item.src);
  return { tier: c.tier, label: c.label };
}
export async function search(profileId, question, topK = 3) {
  const items = await all(profileId);
  const quiz = [], doc = [], web = [];
  for (const i of items) {
    const s = jaccard(question, i.text || '');
    if (s <= 0.08) continue;
    const m = effMeta(i);
    const hit = { ...i, score: s * MULT[m.tier], tier: m.tier, tierLabel: m.label, lowTrust: m.tier === 4 };
    if (i.source === 'quiz' && hit.tier === 0) quiz.push(hit);
    else if (i.source === 'doc') doc.push(hit);
    else web.push(hit);
  }
  const cut = a => a.sort((x, y) => y.score - x.score).slice(0, topK);
  return { quiz: cut(quiz), doc: cut(doc), web: cut(web) };
}
export function buildContext(hits, opts) {
  const o = opts || {};
  const parts = [];
  if (hits.quiz && hits.quiz.length) {
    parts.push('[命中题目 · 来自上传文档 · 最高可信]\n' + hits.quiz.map(i =>
      '题目：' + i.text +
      (i.options && i.options.length ? '\n选项：' + i.options.join(' | ') : '') +
      '\n答案：' + (i.answer || '') +
      (i.explain ? '\n解析：' + String(i.explain).slice(0, 200) : '')
    ).join('\n---\n'));
  }
  if (hits.doc && hits.doc.length) {
    parts.push('[上传文档摘录 · 最高可信（准确性由文档本身保证）]\n' +
      hits.doc.map(i => '- ' + String(i.text).slice(0, 300)).join('\n'));
  }
  const LABELS = { 1: '官网资料 · 可信', 2: 'CSDN 资料 · 中等可信',
    3: '博客/社区资料 · 辅助参考', 4: '贴吧等低可信内容 · 仅交叉验证，勿作为答案依据' };
  for (const t of [1, 2, 3, 4]) {
    const list = (hits.web || []).filter(i => (i.tier || 3) === t);
    if (!list.length) continue;
    if (t === 4 && !o.includeLowTrust) continue;
    parts.push('[' + LABELS[t] + ']\n' + list.map(i => '- ' + String(i.text).slice(0, 300)).join('\n'));
  }
  return parts.join('\n\n');
}