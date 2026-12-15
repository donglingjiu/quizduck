// M3.1 考试报告解析器 v2——华为考试记录页 {分数三连+域名+正确率+文档链接} 结构化抽取
// v2修复(轮53): 真实页面为"值在标签前"布局('36'裸数字先于'个人得分'标签·'80'同理)——v1裸数字被直接丢弃→score/passLine永远null
// 三布局全覆盖: A内联'个人得分 36分' / B值前标签后'36'→'个人得分' / C标签前值后'个人得分'→'36'
const HEADERS = /^(知识域|正确率|个人得分|通过情况|通过分数线|考试报告)$/;
export function parseExamReportFromTexts(arr) {
  const out = { score: null, passLine: null, pass: null, domains: [] };
  let lastLabel = null, lastNum = null, pending = null;
  for (const raw of (arr || [])) {
    const t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (/个人得分/.test(t)) { const m = t.match(/(\d{1,3})\s*分?\s*$/); if (m) out.score = Number(m[1]); else if (lastNum !== null) { out.score = lastNum; lastNum = null; } else if (out.score === null) pending = 'score'; continue; }
    if (/通过分数线/.test(t)) { const m = t.match(/(\d{1,3})\s*分?\s*$/); if (m) out.passLine = Number(m[1]); else if (lastNum !== null) { out.passLine = lastNum; lastNum = null; } else if (out.passLine === null) pending = 'passLine'; continue; }
    if (/^(未通过|未合格)$/.test(t)) { out.pass = false; continue; }
    if (/^(已通过|合格|通过)$/.test(t)) { out.pass = true; continue; }
    if (HEADERS.test(t)) continue;
    const pm = t.match(/^(.*?)\s*(\d{1,3})\s*%$/);
    if (pm) { const name = (pm[1] || lastLabel || '').replace(/[\[\]（）()]/g, '').trim(); if (name && !/^\d+$/.test(name) && name.length <= 30) out.domains.push({ name: name, rate: Number(pm[2]), docs: [] }); lastLabel = null; continue; }
    if (/^\d{1,3}$/.test(t)) { const n = Number(t); if (pending === 'score') { out.score = n; pending = null; } else if (pending === 'passLine') { out.passLine = n; pending = null; } else lastNum = n; continue; }
    if (/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.test(t)) continue;
    if (t.length >= 2 && t.length <= 40) lastLabel = t;
  }
  return out;
}
export function parseExamReport(root) {
  const doc = root || (typeof document !== 'undefined' ? document : null);
  if (!doc) return null;
  const texts = [];
  const walker = typeof document !== 'undefined' && document.createTreeWalker ? document.createTreeWalker(doc.body || doc, NodeFilter.SHOW_TEXT, null) : null;
  if (walker) { let n; while ((n = walker.nextNode())) { const s = (n.textContent || '').replace(/\s+/g, ' ').trim(); if (s) texts.push(s); } }
  const out = parseExamReportFromTexts(texts);
  const links = Array.from((doc.querySelectorAll ? doc.querySelectorAll('a[href]') : []) || []);
  for (const a of links) { const href = a.getAttribute('href') || ''; const title = (a.textContent || '').replace(/\s+/g, ' ').trim(); if (title && title.length >= 2 && /developer\.huawei\.com|harmonyos-guides|harmonyos-references/i.test(href)) out.docs = (out.docs || []).concat([{ title: title, url: href }]); }
  return out;
}
