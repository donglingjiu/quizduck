/* ===== C1 bank — 统一身份系统 =====
   唯一键 = normalizeString(cleanStem(题干)).slice(0,60)
   采集端（成绩页/文档/全网）与查询端（求解）共用同一指纹 */
import { normalizeString } from '../core/similarity.js';
import { cleanStem } from '../stem-clean.js';
import { traceC1 } from './trace.js';

const KEY = 'c1Bank', MAX = 3000;
export { normKey } from './identity.js';
import { normKey, pickSurvivor, answerSig, pruneFrozen, optsObjToArr, buildAt } from './identity.js'; /* m59-n1+m60-nC+m65-nF+m67-nI(均自identity·零grades依赖) */ /* m59-n1 身份v2: 同题同键(剥选项尾)·幸存者裁决 */
const normText = (t) => normalizeString(String(t || ''));

async function load() { /* m59-n2 键v2惰性迁移: 旧键库首次加载按normKey重排·幸存者裁决·一次完成 */
  const d = await chrome.storage.local.get([KEY, 'c1BankKeyV2', 'c1BankDirV1', 'c1BankDirV2']) /* m67-nH */;
  const bank = d[KEY] || {};
    if (d.c1BankKeyV2 && !d.c1BankDirV1) { /* m67-nH 方向回填: census 265全(空)·根因=add路径d硬编码·grade条目按题干证据回填alibaba-cloud */
    let _dn = 0;
    for (const _k of Object.keys(bank)) { const _e = bank[_k] || {}; if (!_e.d && _e.src === 'grade') { _e.d = 'alibaba-cloud'; _dn++; } }
    await chrome.storage.local.set({ [KEY]: bank, c1BankDirV1: Date.now() });
    try { traceC1('bank', '🧭 方向回填: ' + _dn + ' 条grade条目 → alibaba-cloud'); } catch (_dT) {}
    return bank;
  }
  if (d.c1BankKeyV2 && d.c1BankDirV1 && !d.c1BankDirV2) { let _dn2 = 0; for (const _k2 of Object.keys(bank)) { const _e2 = bank[_k2] || {}; if (_e2.d === 'huawei-harmonyos' && /阿里|ecs|oss|slb|云服务器|对象存储/i.test(String(_e2.q || ''))) { _e2.d = 'alibaba-cloud'; _dn2++; } } await chrome.storage.local.set({ [KEY]: bank, c1BankDirV2: Date.now() }); try { traceC1('bank', '🧭 存量方向矫正: ' + _dn2 + ' 条华为桶阿里题 → alibaba-cloud'); } catch (_dT2) {} return bank; } if (d.c1BankKeyV2 && d.c1BankDirV1 && !d.c1BankDirV2) { let _dn2 = 0; for (const _k2 of Object.keys(bank)) { const _e2 = bank[_k2] || {}; if (_e2.d === 'huawei-harmonyos' && /阿里|ecs|oss|slb|云服务器|对象存储/i.test(String(_e2.q || ''))) { _e2.d = 'alibaba-cloud'; _dn2++; } } await chrome.storage.local.set({ [KEY]: bank, c1BankDirV2: Date.now() }); try { traceC1('bank', '🧭 存量方向矫正: ' + _dn2 + ' 条华为桶阿里题 → alibaba-cloud'); } catch (_dT2) {} return bank; } if (d.c1BankKeyV2) return bank;
  const out = {}; let mergedN = 0;
  for (const k of Object.keys(bank)) { const e = bank[k] || {}; const nk = normKey(e.q || k); if (!nk) { mergedN++; continue; } if (!out[nk]) { out[nk] = e; continue; } out[nk] = pickSurvivor(out[nk], e); mergedN++; }
  await chrome.storage.local.set({ [KEY]: out, c1BankKeyV2: Date.now() });
  try { traceC1('bank', '🔑 键v2惰性迁移: ' + Object.keys(bank).length + '→' + Object.keys(out).length + '（合并 ' + mergedN + '）'); } catch (eT) {}
  return out;
}
async function save(bank) {
  const ks = Object.keys(bank);
  if (ks.length > MAX) {
    const dead = ks.sort((a, b) => (bank[a].ts || 0) - (bank[b].ts || 0)).slice(0, ks.length - MAX);
    dead.forEach((k) => delete bank[k]);
  }
  await chrome.storage.local.set({ [KEY]: bank });
}

/* 入库/合并：opts=选项文本数组 letters='A'/'AB' answerText='文本#文本' v=核验级 pv=判分凭证数 */
export async function putEntry(en) {
  const key = normKey(en && en.stem);
  if (!key) return { ok: false, reason: '空题干' };
  const bank = await load();
  const old = bank[key];
  bank[key] = {
    key: key,
    q: String((en && en.stem) || (old && old.q) || '').slice(0, 300),
    opts: Array.isArray(en && en.opts) ? en.opts.map((o) => String(o).slice(0, 200)) : (old && old.opts) || [],
    letters: String((en && en.letters) || (old && old.letters) || '').replace(/[^A-F]/g, ''),
    answerText: String((en && en.answerText) || (old && old.answerText) || '').slice(0, 600),
    v: Math.max((old && old.v) || 0, (en && en.v) || 0),
    pv: Math.max((old && old.pv) || 0, (en && en.pv) || 0),
      prov: (en && en.prov !== undefined) ? en.prov : (old && old.prov !== undefined ? old.prov : ((((en && en.v) || 0) >= 1 || (((old && old.v) || 0) >= 1)) ? 0 : undefined)), /* m57-n8 putEntry prov保留(发现#7): 传入优先→old结转→v1派生L0 */
    src: String((en && en.src) || (old && old.src) || ''),
    d: String((en && en.d) || (old && old.d) || ''),
    ts: Date.now()
  };
  await save(bank);
  return { ok: true, key: key, size: Object.keys(bank).length, merged: Boolean(old) };
}

/* 查询：二元组包含度 max(c1,c2) + 方向过滤 + v 优先平局裁决 */
export async function query(stem, d) {
  const bank = await load();
  const cur = normText(stem).slice(0, 1600);
  if (cur.length < 8) return { hit: null, score: 0 };
  const bg = function (s, n) { const set = new Set(); for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n)); return set; };
  const cb = bg(cur, 2);
  let best = null, bestScore = 0, bestV = 0;
  const ks = Object.keys(bank);
  for (let i = 0; i < ks.length; i++) {
    const e = bank[ks[i]] || {};
    if (d && e.d && e.d !== d) continue;
    const et = normText(e.q).slice(0, 600);
    if (et.length < 30) continue;
    if (Math.min(cur.length, et.length) / Math.max(cur.length, et.length) < 0.35) continue;
    const eb = bg(et, 2);
    let inter = 0; eb.forEach(function (g) { if (cb.has(g)) inter++; });
    const c1 = cb.size ? inter / cb.size : 0;
    const c2 = eb.size ? inter / eb.size : 0;
    const negCount = function (s) { let n = 0; const RE = /(不|非|无|勿|没有|不能|不得|并非|错误)/g; let m; while ((m = RE.exec(s))) n++; return n; };
    const negDiff = Math.abs(negCount(cur) - negCount(et));
    const sc = negDiff > 0 ? Math.max(c1, c2) * 0.7 : Math.max(c1, c2);
    const scJ = sc + (((e.pv || 0) >= 1) ? 0.03 : 0) + (((e.v || 0) >= 1) ? 0.02 : 0); /* m59-n3 凭证加分: 对冲裸题干垃圾的字面相似优势 */
      if (scJ > bestScore || (scJ + 0.02 >= bestScore && (e.v || 0) > bestV)) { bestScore = scJ; bestV = e.v || 0; best = e; }
  }
  return { hit: best, score: bestScore };
}

/* 判分凭证：entries=[{q,a,pv}] → pv≥1 升 v1 */
export async function applyGrades(entries) {
  let up = 0, add = 0, fix = 0, frozen = 0, coord = 0, perm = 0; /* m59-n4+m60-nB */
  const bank = await load();
  for (const en of entries || []) {
    const key = normKey(en && en.q);
    if (!key || !en.a) continue;
    const old = bank[key];
    if (old) {
      const pvN = Math.max(old.pv || 0, en.pv || 0);
      if ((old.v || 0) < 1 && pvN >= 1) { old.v = 1; up++; }
      old.pv = pvN; if (pvN >= 1) old.prov = 0; /* m54-n2 */
      const newL = String(en.a || '').replace(/[^A-F]/g, '');
      const _oldHadAt = Boolean(old.answerText); /* m60-nB letters无坐标·answerText有坐标 */
const _enCoord = (en.pv || 0) >= 1 && Boolean(en.answerText) && Array.isArray(en.opts) && en.opts.length >= 2;
if ((en.pv || 0) >= 1 && newL && newL !== old.letters) { /* m60-nB 内容感知修复守卫(接替m59-n4) */
  if (_oldHadAt && _enCoord) {
    const _sO = answerSig(old.answerText), _sE = answerSig(en.answerText);
    if (_sO && _sO === _sE) { perm++; traceC1('bank', '🔀 异序重排(内容一致·letters不动·映射层处理): 「' + String(old.q || '').slice(0, 24) + '」 ' + old.letters + ' vs ' + newL); }
    else { fix++; old.letters = newL; old.answerText = en.answerText; if (Array.isArray(en.opts) && en.opts.length) old.opts = en.opts.map(function (o) { return String(o || ''); }); traceC1('bank', '🔧 内容纠错(坐标齐改): 「' + String(old.q || '').slice(0, 24) + '」→[' + newL + ']'); }
  } else if (_enCoord && !_oldHadAt) {
    coord++; old.letters = newL; old.opts = en.opts.map(function (o) { return String(o || ''); }); old.answerText = en.answerText; traceC1('bank', '🧭 坐标回填(整组覆写·修复历史异序腐化): 「' + String(old.q || '').slice(0, 24) + '」→[' + newL + ']'); }
  else if ((en.pv || 0) > (old.pv || 0)) {
    fix++; traceC1('bank', '🔧 凭证修复: 「' + String(old.q || '').slice(0, 24) + '」 ' + (old.letters || '∅') + '→' + newL); old.letters = newL; }
  else {
    fix++; try { const _fzD = await chrome.storage.local.get('c1FrozenGrades'); const _fz = _fzD.c1FrozenGrades || []; _fz.push({ key: key, q: String(en.q || '').slice(0, 200), letters: newL, oldLetters: old.letters, ts: Date.now(), covered: 1 }); old.letters = newL; while (_fz.length > 200) _fz.shift(); await chrome.storage.local.set({ c1FrozenGrades: _fz }); } catch (_fzE) {} traceC1('bank', '♻️ 判卷覆盖(同级真值·新判卷为准·旧值留痕): 「' + String(old.q || '').slice(0, 24) + '」→[' + newL + ']'); }
}
else if ((en.pv || 0) >= 1 && _enCoord && !_oldHadAt && newL && newL === old.letters) {
  old.opts = en.opts.map(function (o) { return String(o || ''); }); old.answerText = en.answerText; coord++; traceC1('bank', '🧭 坐标补全(letters未变): 「' + String(old.q || '').slice(0, 24) + '」'); }
else if (!old.letters && newL) old.letters = newL;
      old.ts = Date.now();
    } else {
      bank[key] = { key: key, q: String(en.q).slice(0, 300), opts: Array.isArray(en.opts) ? en.opts.map(function (o) { return String(o || ''); }) : [], letters: String(en.a).replace(/[^A-F]/g, ''), answerText: String(en.answerText || ''), v: (en.pv || 0) >= 1 ? 1 : 0, pv: en.pv || 0, src: 'grade', prov: 0, d: String(en.d || ''), ts: Date.now() }; /* m67-nH 方向落库 */ /* m54-n2+m60-nB 新增即带坐标 */
      add++;
    }
  }
  await save(bank);
  traceC1('bank', '🏦 判分导入: 升级v1 ' + up + ' · 新增 ' + add + ' · 修复 ' + fix + ' · 坐标' + coord + ' · 异序' + perm + '（库 ' + Object.keys(bank).length + '）');
  try { const _vM57 = await import('./disk-vault.js'); const _vS57 = await _vM57.autoSyncIfPossible(); if (_vS57 && _vS57.ok) traceC1('bank', '💾 判分导入→金库自动同步 c1Bank=' + ((_vS57.counts || {}).c1Bank || '?')); } catch (_vE57) {} /* m57-n9 */
  try { const _frD = await chrome.storage.local.get('c1FrozenGrades'); const _fr = _frD.c1FrozenGrades || []; /* m65-nF 冻结池自清账: 治愈剔除+同key去重留最新·池只留未决 */
  const _pr = pruneFrozen(_fr, bank);
  if (_pr.removed > 0 || _pr.dedup > 0) { await chrome.storage.local.set({ c1FrozenGrades: _pr.kept }); traceC1('bank', '🧹 冻结池清账: 治愈剔除 ' + _pr.removed + ' · 去重 ' + _pr.dedup + ' · 剩 ' + _pr.kept.length); }
} catch (_frE) {}
  return { ok: true, up: up, add: add, fixed: fix, frozen: frozen, coord: coord, perm: perm, size: Object.keys(bank).length }; /* m59-n4+m60-nB */
}

/* 旧库迁移：kbBankStore → c1Bank，重算统一指纹 */
export async function migrateFromLegacy() {
  const legacy = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
  const bank = await load();
  if (Object.keys(bank).length) return { ok: true, skipped: true, size: Object.keys(bank).length };
  let n = 0;
  for (const k of Object.keys(legacy)) {
    const e = legacy[k] || {};
    const key = normKey(e.q || k);
    if (!key) continue;
    if (bank[key]) { const o = bank[key]; o.v = Math.max(o.v || 0, e.v || 0); o.pv = Math.max(o.pv || 0, e.pv || 0); continue; }
    bank[key] = { key: key, q: String(e.q || k).slice(0, 300), opts: Array.isArray(e.opts) ? e.opts : [], letters: String(e.a || '').replace(/[^A-F]/g, ''), answerText: String(e.answerText || ''), v: e.v || 0, pv: e.pv || 0, src: String(e.src || 'legacy'), d: String(e.d || ''), ts: e.at || Date.now() };
    n++;
  }
  await save(bank);
  traceC1('bank', '🏦 旧库迁移: ' + n + ' 条 → c1Bank（统一指纹）');
  return { ok: true, migrated: n, size: Object.keys(bank).length };
}

export async function size() { return Object.keys(await load()).length; }

export async function remapBank() { /* m59-n5 键v2显式重排(幂等·观察用) */
  const bank = await load();
  const out = {}; let mergedN = 0;
  for (const k of Object.keys(bank)) { const e = bank[k] || {}; const nk = normKey(e.q || k); if (!nk) { mergedN++; continue; } if (!out[nk]) { out[nk] = e; continue; } out[nk] = pickSurvivor(out[nk], e); mergedN++; }
  await chrome.storage.local.set({ [KEY]: out, c1BankKeyV2: Date.now() });
  traceC1('bank', '🔑 键v2重排(手动): ' + Object.keys(bank).length + '→' + Object.keys(out).length + '（合并 ' + mergedN + '）');
  return { ok: true, before: Object.keys(bank).length, after: Object.keys(out).length, merged: mergedN };
}


export async function bankHealth() { /* m65-nG 银行健康读数(panel/console通用) */
  const bank = await load();
  let at = 0, op = 0, n = 0;
  Object.keys(bank).forEach(function (k) { const e = bank[k] || {}; n++; if (e.answerText) at++; if (Array.isArray(e.opts) && e.opts.length >= 2) op++; });
  const frD = await chrome.storage.local.get('c1FrozenGrades');
  const vsD = await chrome.storage.local.get(['c1BankVaultSyncedAt', 'c1BankVaultRestoredAt']);
  return { total: n, withAt: at, atPct: n ? Math.round(at / n * 100) : 0, withOpts: op, optsPct: n ? Math.round(op / n * 100) : 0, frozenPool: (frD.c1FrozenGrades || []).length, vaultSyncedAt: vsD.c1BankVaultSyncedAt || null, vaultRestoredAt: vsD.c1BankVaultRestoredAt || null };
}

export async function ingestExternal(list, dir) { /* m67-nI 外部摄取: syllabus/web题库→c1Bank·坐标出生(opts+answerText)·v0/pv0/prov=L4未验证候选·真值守卫 */
  const bank = await load();
  const dflt = String(dir || '');
  const arr = Array.isArray(list) ? list : [];
  let add = 0, kept = 0, noans = 0;
  for (const it of arr) {
    const q = String((it && it.q) || '').trim();
    if (!q) continue;
    const opts = optsObjToArr(it && it.opts);
    const letters = String((it && it.ans) || '').toUpperCase().replace(/[^A-F]/g, '');
    const key = normKey(q);
    if (!key) continue;
    const old = bank[key];
    if (old && (old.pv || 0) >= 1) { kept++; continue; } /* 平台真值不被web猜测覆写 */
    if (old && old.letters && !letters) { kept++; continue; } /* 信息损失守卫 */
    const cand = { key: key, q: q.slice(0, 300), opts: opts, letters: letters, answerText: buildAt(letters, opts), v: 0, pv: 0, src: String((it && it.src) || 'syl:web').slice(0, 40), prov: 4, d: String((it && it.d) || dflt || ''), ts: Date.now() };
    if (!letters) noans++;
    bank[key] = cand; add++;
  }
  await chrome.storage.local.set({ [KEY]: bank });
  traceC1('bank', '📥 外部摄取: ' + arr.length + ' 题 · 新增 ' + add + ' · 真值保留 ' + kept + (noans ? ' · 无答案 ' + noans : '') + '（库 ' + Object.keys(bank).length + '）');
  return { ok: true, total: arr.length, added: add, kept: kept, size: Object.keys(bank).length };
}
