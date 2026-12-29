/* M3.3 identity — C1银行身份v2: 同题同键(选项尾剥离)+幸存者裁决(pv优先→ts→letters)
   纯函数模块·node可测·bank.js惰性迁移与查询共用·judgement/单选/多选的糊选项题干全部归一 */
import { normalizeString } from '../core/similarity.js';
import { cleanStem } from '../stem-clean.js';

/* 剥离题干尾部糊进的选项串: 从「A:」/「A.」/「A、」起·其后600字内出现B标记即认定选项区 */
export function stripOptsTail(s) {
  const t = String(s || '');
  const m = t.match(/A\s*[:：.、]\s*\S[\s\S]{0,600}?B\s*[:：.、]/);
  if (m && m.index >= 8) return t.slice(0, m.index);
  return t;
}

/* 键v2: 剥选项尾→归一化→截100(导语型题干「阿里云OSS是…」40字导语后子题差异保留) */
export const normKey = (stem) => normalizeString(cleanStem(stripOptsTail(String(stem || '')))).slice(0, 100);

/* 幸存者裁决: pv凭证优先→同pv取新ts→同ts取字母更长(信息量大者)——整条保留·绝不跨条拼装letters */
export function pickSurvivor(a, b) {
  const pa = (a && a.pv) || 0, pb = (b && b.pv) || 0;
  if (pa !== pb) return pa > pb ? a : b;
  const ta = (a && a.ts) || 0, tb = (b && b.ts) || 0;
  if (ta !== tb) return ta > tb ? a : b;
  return String((a && a.letters) || '').length >= String((b && b.letters) || '').length ? a : b;
}

/* m60-nC 内容签名: answerText→归一化文本集签名(#拆·序/大小写免疫)——修复守卫判「同内容异序」vs「真冲突」的纯函数核心 */
export function answerSig(at) {
  return String(at || '').split('#').map(function (s) { return normalizeString(String(s || '').trim()).toLowerCase(); }).filter(Boolean).sort().join('|');
}

/* m65-nF 冻结池清账纯函数: 治愈(bank键已有answerText=坐标已回填)剔除·同key去重留最新ts——applyGrades尾部自动执行·池只留未决名单 */
export function pruneFrozen(frozen, bank) {
  const arr = Array.isArray(frozen) ? frozen : [];
  const latest = {};
  const order = [];
  let removed = 0, dedup = 0;
  for (const f of arr) {
    const k = (f && f.key) || '';
    if (bank && bank[k] && bank[k].answerText) { removed++; continue; }
    if (latest[k]) { dedup++; if ((f.ts || 0) > (latest[k].ts || 0)) latest[k] = f; }
    else { latest[k] = f; order.push(k); }
  }
  return { kept: order.map(function (k) { return latest[k]; }), removed: removed, dedup: dedup };
}

/* m67-nI opts对象→稀疏数组: {A:..,B:..}→坐标数组(键序无关·越界字母丢弃) */
export function optsObjToArr(obj) {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const out = [];
    Object.keys(obj).forEach(function (k) { const L = String(k || '').trim().toUpperCase().charCodeAt(0); if (L >= 65 && L <= 70) out[L - 65] = String(obj[k] || '').replace(/\s+/g, ' ').trim().slice(0, 200); });
    return out;
  }
  return Array.isArray(obj) ? obj.map(function (x) { return String(x || ''); }) : [];
}

/* m67-nI buildAt: 自grades.js整块迁居(顶层追加=结构必顶层·m61/m67双事故根因=嵌套函数无法export·原地加export永不许) */
export function buildAt(aRaw, opts) { /* m60-nA letters→选项文本无损转换(导入时字母与选项同序·转换即坐标系出生) */
  const ls = String(aRaw || '').replace(/[^A-Fa-f]/g, '').toUpperCase();
  if (!opts || !opts.length) return '';
  return ls.split('').map(function (L) { return opts[L.charCodeAt(0) - 65] || ''; }).filter(Boolean).join('#');
}
