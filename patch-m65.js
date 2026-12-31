'use strict';
/* patch-m65.js — m65-n1 judge同源半票 · 两阶段·幂等·语法自检 */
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

const A1 = '          votes5[vJ] = (votes5[vJ] || 0) + 1;';
const A2 = '          okN5++;';
const ANCHOR = A1 + '\n' + A2;
const MARK = '/* m65-n1 judge同源半票 */';
const cntA = src.split(ANCHOR).length - 1;
const cntM = src.split(MARK).length - 1;
out.push('锚点计数: ' + cntA + ' | m65标记: ' + cntM);

const REPL = [
  '          ' + MARK,
  '          const _wJ = 0.5; /* judge恒同源: 异构开=票1同model·异构关=主模型同源 */',
  '          votes5[vJ] = (votes5[vJ] || 0) + _wJ;',
  '          okN5 += _wJ;',
  "          traceC1('solve', '⚖ m65: judge同源·权重' + _wJ);"
].join('\n');

const iA = src.indexOf(ANCHOR);
out.push('──── 锚点上下文 ────');
out.push(src.slice(Math.max(0, iA - 300), iA + ANCHOR.length + 300));
out.push('──── 替换为 ────');
out.push(REPL);

if (cntM > 0) { out.push('⏭ 已落针·幂等跳过'); console.log(out.join('\n')); process.exit(0); }
if (cntA !== 1) { out.push('✗ 锚点非唯一(' + cntA + ')·中止'); console.log(out.join('\n')); process.exit(1); }

if (!PATCH) { out.push('— probe 模式·未落针。确认后执行: node patch-m65.js patch'); console.log(out.join('\n')); process.exit(0); }

const patched = src.replace(ANCHOR, REPL);
let ok = true, err = null;
try {
  const checkable = patched.replace(/^export\s+/gm, '').replace(/^import[^;\n]*;?\s*$/gm, '');
  new vm.Script(checkable, { filename: 'solve-m65-syntax-check.js' });
} catch (e) { ok = false; err = e; }
if (!ok) { out.push('✗ 语法自检失败: ' + err.message + '·未写入'); console.log(out.join('\n')); process.exit(1); }

fs.writeFileSync(path.join(ROOT, P), patched, 'utf8');
out.push('✅ 已落针·语法自检通过');
console.log(out.join('\n'));
