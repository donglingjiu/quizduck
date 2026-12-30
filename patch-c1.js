'use strict';
/* patch-c1.js v4d — m63-n1b 改 keys5b 重算链锚（免 emoji·snap 可过） */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const PROBE = process.argv[2] === 'probe';
const out = [];
function snap(name, code, expr) {
  const wrapped = expr ? ('var _v = (' + code + ');') : ('(function(){\n' + code + '\n})()');
  try { new vm.Script(wrapped, { filename: name }); }
  catch (e) { throw new Error('\u8bed\u6cd5\u81ea\u68c0\u5931\u8d25[' + name + ']\uff1a' + e.message); }
}
function lineOf(src, idx) { return src.slice(0, idx).split('\n').length; }
function lineText(src, idx) { const ls = src.lastIndexOf('\n', idx - 1) + 1; const le = src.indexOf('\n', idx); return src.slice(ls, le < 0 ? undefined : le).trim(); }
function indentOf(src, idx) {
  const ls = src.lastIndexOf('\n', idx - 1) + 1;
  let i = ls; while (i < idx && (src[i] === ' ' || src[i] === '\t')) i++;
  return src.slice(ls, i);
}
function plan(file, steps) {
  const p = path.join(ROOT, file);
  const src0 = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  let src = src0; const logs = [];
  for (const st of steps) {
    const idx0 = src0.indexOf(st.from);
    const has = idx0 < 0 ? 0 : src0.split(st.from).length - 1;
    console.log('\ud83d\udd0d [' + file + '] ' + st.name + ' \u00b7 \u76d8\u4e0a\u8ba1\u6570=' + has + (has > 0 ? (' \u00b7 L' + lineOf(src0, idx0) + ': ' + lineText(src0, idx0)) : ''));
    if (st.marker && src0.indexOf(st.marker) >= 0) { logs.push('\u21b7 ' + st.name + ' \u5df2\u6253\u00b7\u8df3\u8fc7'); continue; }
    if (has === 0) throw new Error(file + ' \u951a\u70b9\u7f3a\u5931[' + st.name + ']\uff1bhint: ' + st.hint);
    if (st.expect !== undefined && has !== st.expect) throw new Error(file + ' \u951a\u70b9\u6570\u91cf\u5f02\u5e38[' + st.name + ']\uff1afound=' + has + ' expect=' + st.expect);
    if (st.lines) snap(st.name, st.lines.join('\n'), false);
    else if (!st.skipSnap) snap(st.name, st.to, !!st.expr);
    if (PROBE) { logs.push('\u2139 probe\u00b7\u4e0d\u66ff\u6362'); continue; }
    if (st.mode === 'beforeSmart') {
      const i = src.indexOf(st.from);
      const ind = indentOf(src, i);
      src = src.replace(st.from, st.lines.map(function (l) { return ind + l; }).join('\n') + '\n' + st.from);
    } else {
      src = src.split(st.from).join(st.to);
    }
    logs.push('\u2713 ' + st.name + ' \u00d7' + has);
  }
  out.push(file + '\uff1a' + logs.join(' | '));
  return { p: p, src: src, orig: src0 };
}

const plans = [];
plans.push(plan('lib/c1/api.js', [
  { name: 'm61-n1 \u8d85\u65f6\u5373\u5f03', hint: 'attempt \u5faa\u73af\u6761\u4ef6\u7247\u6bb5(L37)', marker: 'opts.timeoutMs ? 1 : 3', expr: true,
    from: 'attempt < 3',
    to: 'attempt < (opts.timeoutMs ? 1 : 3)' }
]));
plans.push(plan('lib/c1/solve.js', [
  { name: 'm61-n2 \u601d\u8003\u796860s', hint: '\u4e3b\u6a21\u578b\u7968\u8c03\u7528\u00d72(\u9996\u8f6e+\u52a0\u6295)', marker: 'timeoutMs: 60000', expect: 2, expr: true,
    from: '{ temperature: T5, thinking: { type: \'enabled\' } }',
    to: '{ temperature: T5, thinking: { type: \'enabled\' }, timeoutMs: 60000 }' },
  { name: 'm63-n1a \u9632\u7a00\u91ca\u5feb\u7167', hint: 'm49 trace \u884c\u524d', marker: 'm63-n1 \u9632\u7a00\u91ca\u5feb\u7167', mode: 'beforeSmart',
    from: "traceC1('solve', '\ud83d\udd01 m49\u4e24\u7ea7\u5236: ",
    lines: [ "const _c1st = consensus5, _t1st = top5, _n1st = topN5, _o1st = okN5; /* m63-n1 \u9632\u7a00\u91ca\u5feb\u7167 */" ] },
  { name: 'm63-n1b \u9632\u7a00\u91ca\u6062\u590d', hint: '\u5408\u5e76\u91cd\u7b97\u94fe\u540e\uff08keys5b \u552f\u4e00\u00b7\u514d emoji\uff09', marker: 'm63\u9632\u7a00\u91ca',
    from: 'top5 = keys5b[0] || top5; topN5 = top5 ? votes5[top5] : 0; consensus5 = okN5 ? topN5 / okN5 : 0;',
    to: "top5 = keys5b[0] || top5; topN5 = top5 ? votes5[top5] : 0; consensus5 = okN5 ? topN5 / okN5 : 0; if (typeof _c1st === 'number' && consensus5 < _c1st) { top5 = _t1st; topN5 = _n1st; okN5 = _o1st; consensus5 = okN5 ? topN5 / okN5 : 0; traceC1('solve', '\u2696 m63\u9632\u7a00\u91ca: \u5408\u5e76\u5171\u8bc6\u4f4e\u4e8e\u7b2c\u4e00\u8f6e\u00b7\u53d6\u7b2c\u4e00\u8f6e\u66f4\u4f18'); }" }
]));

if (PROBE) { console.log('=== \u63a2\u6d4b\u6a21\u5f0f\uff1a\u96f6\u5199\u5165\uff08\u884c\u6587\u4e3a\u76d8\u4e0a\u771f\u5b9e\u6001\uff09 ==='); process.exit(0); }
for (const r of plans) { if (r.src !== r.orig) fs.writeFileSync(r.p, r.src, 'utf8'); }
console.log('=== \u843d\u9488\u7ed3\u679c ===');
for (const l of out) console.log(l);
console.log('=== \u5b8c\u6210\uff1agit diff \u76ee\u9a8c \u2192 git add -A \u2192 git commit ===');
