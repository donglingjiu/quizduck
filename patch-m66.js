'use strict';
/* patch-m66.js — m66-n1 方向矛盾检测 · 两阶段·幂等·语法自检 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const PATCH = process.argv[2] === 'patch';
const P = 'lib/c1/solve.js';
const out = [];
function read(p) { try { return fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { return null; } }

const src = read(P);
if (src === null) { console.log('✗ solve.js 不存在'); process.exit(1); }

const ANCHOR = "if (top5 && consensus5 < 0.6) traceC1('solve', '⚠ 低共识(<60%)——建议人工核对');";
const MARK = '/* m66-n1 方向矛盾检测 */';
const cntA = src.split(ANCHOR).length - 1;
const cntM = src.split(MARK).length - 1;
out.push('锚点计数: ' + cntA + ' | m66标记: ' + cntM);

const SNIPPET = [
  '  ' + MARK,
  '  try {',
  '    const _negR = /不正确|错误的是|不属于|不是正确/;',
  '    const _posR = /正确的是|属于|是正确的?/;',
  "    let _negI = -1, _posI = -1, _negV = '', _posV = '';",
  '    outs5.forEach(function (r5m, iVm) {',
  '      if (!r5m || !r5m.text) return;',
  "      const _ai = r5m.text.indexOf('<answer>');",
  '      if (_ai < 0) return;',
  '      const _rs = r5m.text.slice(0, _ai);',
  '      const _n = _negR.test(_rs) && !_posR.test(_rs);',
  '      const _p = _posR.test(_rs) && !_negR.test(_rs);',
  "      if (_n && _negI < 0) { _negI = iVm; const _jn = extractJson(r5m.text); _negV = _jn && _jn.letters ? _jn.letters : ''; }",
  "      if (_p && _posI < 0) { _posI = iVm; const _jp = extractJson(r5m.text); _posV = _jp && _jp.letters ? _jp.letters : ''; }",
  '    });',
  '    if (_negI >= 0 && _posI >= 0 && _negV && _negV === _posV) {',
  "      traceC1('solve', '⚠⚠ m66 方向矛盾: 票' + (_negI + 1) + '(反向) vs 票' + (_posI + 1) + '(正向)·同选' + _negV + '·疑似反向题误读——建议人工核对');",
  "      evidence.push('m66方向矛盾: 票' + (_negI + 1) + '反向 vs 票' + (_posI + 1) + '正向·同选' + _negV + '(表面一致·实为矛盾)');",
  '    }',
  "  } catch (eM66) { traceC1('solve', '⚠ m66 异常: ' + String((eM66 && eM66.message) || eM66).slice(0, 80)); }",
  ''
].join('\n');

const iA = src.indexOf(ANCHOR);
out.push('──── 锚点上下文 ────');
out.push(src.slice(Math.max(0, iA - 260), iA + ANCHOR.length + 160));
out.push('──── 将插入片段（共 ' + SNIPPET.split('\n').length + ' 行·首尾预览） ────');
const sl = SNIPPET.split('\n');
out.push(sl.slice(0, 5).join('\n') + '\n  ...\n' + sl.slice(-3).join('\n'));

if (cntM > 0) { out.push('⏭ 已落针·幂等跳过'); console.log(out.join('\n')); process.exit(0); }
if (cntA !== 1) { out.push('✗ 锚点非唯一(' + cntA + ')·中止'); console.log(out.join('\n')); process.exit(1); }

if (!PATCH) { out.push('— probe 模式·未落针。确认后执行: node patch-m66.js patch'); console.log(out.join('\n')); process.exit(0); }

const patched = src.replace(ANCHOR, SNIPPET + ANCHOR);
let ok = true, err = null;
try {
  const checkable = patched.replace(/^export\s+/gm, '').replace(/^import[^;\n]*;?\s*$/gm, '');
  new vm.Script(checkable, { filename: 'solve-m66-syntax-check.js' });
} catch (e) { ok = false; err = e; }
if (!ok) { out.push('✗ 语法自检失败: ' + err.message + '·未写入'); console.log(out.join('\n')); process.exit(1); }

fs.writeFileSync(path.join(ROOT, P), patched, 'utf8');
out.push('✅ 已落针·语法自检通过');
console.log(out.join('\n'));
