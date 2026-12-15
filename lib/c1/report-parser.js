// M3.1 考试报告解析器 v1——华为考试记录页 {分数三连+域名+正确率+文档链接} 结构化抽取
// v1 核心 = 纯函数 parseExamReportFromTexts(node 可测·fixture 自测过); DOM 壳 v1 为顺序扫描启发式, 贴回真实报告页 HTML 后 v2 精修
const HEADERS = /^(知识域|正确率|个人得分|通过情况|通过分数线|考试报告)$/;

// 纯函数核心: 输入扁平文本数组(按 DOM 顺序) → 输出结构化报告
export function parseExamReportFromTexts(arr) {
  const out = { score: null, passLine: null, pass: null, domains: [] };
  let lastLabel = null;
  for (const raw of (arr || [])) {
    const t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (/个人得分/.test(t)) { const m = t.match(/(\d{1,3})\s*$/); if (m) out.score = Number(m[1]); continue; }
    if (/通过分数线/.test(t)) { const m = t.match(/(\d{1,3})\s*$/); if (m) out.passLine = Number(m[1]); continue; }
    if (/^(未通过|未合格)$/.test(t)) { out.pass = false; continue; }
    if (/^(已通过|合格|通过)$/.test(t)) { out.pass = true; continue; }
    if (HEADERS.test(t)) continue;
    const pm = t.match(/^(.*?)\s*(\d{1,3})\s*%$/);
    if (pm) {
      const name = (pm[1] || lastLabel || '').replace(/[\[\]（）()]/g, '').trim();
      if (name && !/^\d+$/.test(name) && name.length <= 30) out.domains.push({ name: name, rate: Number(pm[2]), docs: [] });
      lastLabel = null; continue;
    }
    if (/^\d{1,3}$/.test(t)) continue;
    if (/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.test(t)) continue;
    if (t.length >= 2 && t.length <= 40) lastLabel = t;
  }
  return out;
}

// DOM 壳: 收集叶子文本(按文档顺序) → 调纯函数核心; 链接独立抽到 docs 平铺(v2 做域归属)
export function parseExamReport(root) {
  const doc = root || (typeof document !== 'undefined' ? document : null);
  if (!doc) return null;
  const texts = [];
  const walker = typeof document !== 'undefined' && document.createTreeWalker
    ? document.createTreeWalker(doc.body || doc, NodeFilter.SHOW_TEXT, null)
    : null;
  if (walker) { let n; while ((n = walker.nextNode())) { const s = (n.textContent || '').replace(/\s+/g, ' ').trim(); if (s) texts.push(s); } }
  const out = parseExamReportFromTexts(texts);
  const links = Array.from((doc.querySelectorAll ? doc.querySelectorAll('a[href]') : []) || []);
  for (const a of links) {
    const href = a.getAttribute('href') || '';
    const title = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (title && title.length >= 2 && /developer\.huawei\.com|harmonyos-guides|harmonyos-references/i.test(href)) out.docs = (out.docs || []).concat([{ title: title, url: href }]);
  }
  return out;
}
