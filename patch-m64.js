'use strict';
/* patch-m64.js — m64-n1 答案盲judge第7票 · 两阶段·幂等·语法自检 */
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
const MARK = '/* m64-n1 答案盲judge第7票 */';
const cntAnchor = src.split(ANCHOR).length - 1;
const cntMark = src.split(MARK).length - 1;
out.push('锚点计数: ' + cntAnchor + ' | m64标记: ' + cntMark);

const SNIPPET = [
  '  ' + MARK,
  '  try {',
  '    if (top5 && consensus5 < 0.8 && Object.keys(votes5).length >= 2 && Object.values(votes5).reduce(function (aJ, bJ) { return aJ + bJ; }, 0) === okN5) {',
  '      const _pkJ = _chatPick(1);',
  '      const rJ = _pkJ ? await chat([{ role: \'system\', content: _sysV(1) }, { role: \'user\', content: usr }], { temperature: 0.1, model: _pkJ.model, cfgOverride: _pkJ, timeoutMs: 60000 })',
  '        : await chat([{ role: \'system\', content: _sysV(1) }, { role: \'user\', content: usr }], { temperature: 0.1, thinking: { type: \'enabled\' }, timeoutMs: 60000 });',
  '      if (rJ && rJ.text) {',
  '        const jJ = extractJson(rJ.text) || {};',
  '        const mJ = String(jJ.letters || jJ.answer || \'\').toUpperCase().replace(/[^A-F]/g, \'\');',
  '        const vJ = Array.from(new Set(mJ.split(\'\'))).sort().join(\'\');',
  '        if (vJ) {',
  '          votes5[vJ] = (votes5[vJ] || 0) + 1;',
  '          okN5++;',
  '          const keysJ = Object.keys(votes5).sort(function (aJ2, bJ2) { return votes5[bJ2] - votes5[aJ2]; });',
  '          top5 = keysJ[0] || top5;',
  '          topN5 = top5 ? votes5[top5] : 0;',
  '          consensus5 = okN5 ? topN5 / okN5 : 0;',
  "          traceC1('solve', '⚖ m64 judge: 独立解=' + vJ + ' → ' + topN5 + '/' + okN5 + ' → ' + top5 + ' · 共识' + Math.round(consensus5 * 100) + '%');",
  '        }',
  '      }',
  '    }',
  '  } catch (eJ) { traceC1(\'solve\', \'⚖ m64 judge 异常: \' + String((eJ && eJ.message) || eJ).slice(0, 80)); }',
  ''
].join('\n');

const iA = src.indexOf(ANCHOR);
out.push('──── 锚点上下文 ────');
out.push(src.slice(Math.max(0, iA - 250), iA + ANCHOR.length + 120));
out.push('──── 将插入片段（首尾各3行预览） ────');
const sl = SNIPPET.split('\n');
out.push(sl.slice(0, 4).join('\n') + '\n  ...（共 ' + sl.length + ' 行）\n' + sl.slice(-3).join('\n'));

if (cntMark > 0) { out.push('⏭ 已落针·幂等跳过'); console.log(out.join('\n')); process.exit(0); }
if (cntAnchor !== 1) { out.push('✗ 锚点非唯一(' + cntAnchor + ')·中止'); console.log(out.join('\n')); process.exit(1); }

if (!PATCH) { out.push('— probe 模式·未落针。确认无误后执行: node patch-m64.js patch'); console.log(out.join('\n')); process.exit(0); }

const patched = src.replace(ANCHOR, SNIPPET + ANCHOR);
let ok = true, err = null;
try {
  const checkable = patched.replace(/^export\s+/gm, '').replace(/^import[^;\n]*;?\s*$/gm, '');
  new vm.Script(checkable, { filename: 'solve-m64-syntax-check.js' });
} catch (e) { ok = false; err = e; }
if (!ok) { out.push('✗ 语法自检失败: ' + err.message + '·未写入'); console.log(out.join('\n')); process.exit(1); }

fs.writeFileSync(path.join(ROOT, P), patched, 'utf8');
out.push('✅ 已落针·语法自检通过');
console.log(out.join('\n'));
