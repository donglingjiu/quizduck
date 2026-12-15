/* C1 grades — 成绩页文本解析: {q,a,pv,d}[]。pv语义: 正确答案/标准答案/参考答案=1, 裸答案=0 */
import { stripOptsTail } from './identity.js'; /* m64-nE */

/* m64-nE 内联/同行选项拆分: 「A:xx B:yy C:zz」→稀疏数组(严格递增·字母前须行首/空白/标点·防IPv6伪标记) */
/* consumed参数(m63死因修复): 上游已消费的字母(optM吃掉行首A:)——序列从其下一字母起步·开头文本归属consumed。无consumed时从A(65)起步·开头到首标记间无文本归属 */
/* 位置注记(m62教训): 必须模块顶层——m61曾误将本函数带export插于嵌套buildAt前→export嵌套=SyntaxError=SW死亡 */
export function parseInlineOpts(s, consumed) {
  const t = String(s || '');
  const marks = [];
  const re = /(^|[\s,，;；>（(「？！。：])([A-Fa-f])\s*[:：.、．)）]\s*/g;
  let m;
  while ((m = re.exec(t))) marks.push({ L: m[2].toUpperCase(), start: m.index + m[1].length, end: m.index + m[0].length });
  const startL = consumed ? String(consumed).toUpperCase().charCodeAt(0) + 1 : 65;
  const seq = [];
  let expect = startL;
  for (const mk of marks) { if (mk.L.charCodeAt(0) === expect) { seq.push(mk); expect++; } }
  if (seq.length < 2) return [];
  const arr = [];
  if (consumed) { const _c0 = String(consumed).toUpperCase().charCodeAt(0) - 65; arr[_c0] = t.slice(0, seq[0].start).replace(/\s+/g, ' ').trim().slice(0, 200); }
  for (let i = 0; i < seq.length; i++) {
    const txtEnd = (i + 1 < seq.length) ? seq[i + 1].start : t.length;
    arr[seq[i].L.charCodeAt(0) - 65] = t.slice(seq[i].end, txtEnd).replace(/\s+/g, ' ').trim().slice(0, 200);
  }
  return arr;
}

export function parseGradeText(text, direction) {
  const d = String(direction || '');
  const src = String(text || '').replace(/\r/g, '');
  const out = [];
  const seen = {};
  function push(q, a, pv, opts, at) { /* m60-nA 选项坐标+内容答案随行 */
    const qq = String(q || '').replace(/\s+/g, ' ').trim().replace(/^(\[|【|\()?(单选|多选|判断|不定项|填空|简答|编程|材料)题(\]|】|\))?\s*(\d+\s*[\/／]\s*\d+)?\s*/, '');
    const aa = String(a || '').replace(/[^A-Fa-f]/g, '').toUpperCase();
    if (qq.length < 4 || !aa) return;
    const k = qq.slice(0, 60);
    if (seen[k]) { for (const o of out) { if (o.q.slice(0, 60) === k && pv > o.pv) o.pv = pv; } return; }
    seen[k] = 1;
    out.push({ q: qq.slice(0, 300), a: aa.slice(0, 6), pv: pv, d: d, opts: Array.isArray(opts) ? opts.map(function (o) { return String(o || ''); }) : [], answerText: String(at || '') }); /* m60-nA */
  }
  function buildAt(aRaw, opts) { /* m60-nA letters→选项文本无损转换(导入时字母与选项同序·转换即坐标系出生) */
  const ls = String(aRaw || '').replace(/[^A-Fa-f]/g, '').toUpperCase();
  if (!opts || !opts.length) return '';
  return ls.split('').map(function (L) { return opts[L.charCodeAt(0) - 65] || ''; }).filter(Boolean).join('#');
}
const lines = src.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  let cur = '', curOpts = []; /* m60-nA 当前题选项坐标累积器(稀疏·按字母位) */
  for (const ln of lines) {
    const optM = ln.match(/^([A-Fa-f])\s*[:：.、．)）]\s*(\S.*)$/); /* m60-nA 原L19丢弃选项行(坐标从未出生)+长选项行落L25糊进题干(污染源)——一行双病灶·现捕获 */
  if (optM) { if (cur) { /* m64-nE 全选项一行形态: optM已吃行首字母→consumed告知(parseInlineOpts(_ot, optM[1]))·拆分多位填充(防A吞整行) */
      const _ot = optM[2].replace(/\s+/g, ' ').trim();
      const _sp = parseInlineOpts(_ot, optM[1]);
      if (_sp.filter(Boolean).length >= 2) { for (let _i = 0; _i < _sp.length; _i++) if (_sp[_i]) curOpts[_i] = _sp[_i]; }
      else curOpts[optM[1].toUpperCase().charCodeAt(0) - 65] = _ot.slice(0, 200); } continue; }
    const ansM = ln.match(/^(正确答案|标准答案|参考答案|答案)\s*[:：]?\s*(.+)$/);
    if (ansM) { if (cur) { /* m64-nE 内联形态: 题干行尾自带选项串(A标记仍在串内·无consumed·从65起步)→剥离+拆入(坐标出生)·独立行形态无害 */
        let _q = cur;
        const _st = stripOptsTail(_q);
        if (_st !== _q && _st.length >= 8) { const _io = parseInlineOpts(_q.slice(_st.length)); if (_io.filter(Boolean).length >= 2) { for (let _i = 0; _i < _io.length; _i++) if (_io[_i] && !curOpts[_i]) curOpts[_i] = _io[_i]; _q = _st; } }
        push(_q, ansM[2], ansM[1] === '答案' ? 0 : 1, curOpts, buildAt(ansM[2], curOpts)); cur = ''; curOpts = []; } continue; } /* m60-nA */
    if (/^(您的答案|我的答案|参考解析|答案解析|试题解析|解析|难度|出处|得分|来源)\s*[:：]?/.test(ln)) continue;
    const numM = ln.match(/^(\d{1,3})[.、．)]\s*(.+)$/);
    if (numM) { cur = numM[2]; curOpts = []; continue; } /* m60-nA 新题开始·清空坐标 */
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
