/* C1 grades — 成绩页文本解析: {q,a,pv,d}[]。pv语义: 正确答案/标准答案/参考答案=1, 裸答案=0 */
export function parseGradeText(text, direction) {
  const d = String(direction || '');
  const src = String(text || '').replace(/\r/g, '');
  const out = [];
  const seen = {};
  function push(q, a, pv) {
    const qq = String(q || '').replace(/\s+/g, ' ').trim().replace(/^(\[|【|\()?(单选|多选|判断|不定项|填空|简答|编程|材料)题(\]|】|\))?\s*(\d+\s*[\/／]\s*\d+)?\s*/, '');
    const aa = String(a || '').replace(/[^A-Fa-f]/g, '').toUpperCase();
    if (qq.length < 4 || !aa) return;
    const k = qq.slice(0, 60);
    if (seen[k]) { for (const o of out) { if (o.q.slice(0, 60) === k && pv > o.pv) o.pv = pv; } return; }
    seen[k] = 1;
    out.push({ q: qq.slice(0, 300), a: aa.slice(0, 6), pv: pv, d: d });
  }
  const lines = src.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  let cur = '';
  for (const ln of lines) {
    if (/^[A-Fa-f]\s*[:：.、．)）]\s*\S/.test(ln) && ln.length < 120) continue;
    const ansM = ln.match(/^(正确答案|标准答案|参考答案|答案)\s*[:：]?\s*(.+)$/);
    if (ansM) { if (cur) { push(cur, ansM[2], ansM[1] === '答案' ? 0 : 1); cur = ''; } continue; }
    if (/^(您的答案|我的答案|参考解析|答案解析|试题解析|解析|难度|出处|得分|来源)\s*[:：]?/.test(ln)) continue;
    const numM = ln.match(/^(\d{1,3})[.、．)]\s*(.+)$/);
    if (numM) { cur = numM[2]; continue; }
    if (cur && cur.length < 300) cur = cur + ' ' + ln; else if (!cur) cur = ln;
  }
  if (out.length) return out;
  const re = /(.{6,200}?)\s*(?<![你我您的])答案\s*[:：]\s*([A-Fa-f]{1,6})/g;
  let m;
  while ((m = re.exec(src))) {
    const pv = /(正确|标准|参考)$/.test(m[1].trim()) ? 1 : 0;
    push(m[1], m[2], pv);
  }
  return out;
}
