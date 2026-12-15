/* ===== C1 bank — 统一身份系统 =====
   唯一键 = normalizeString(cleanStem(题干)).slice(0,60)
   采集端（成绩页/文档/全网）与查询端（求解）共用同一指纹 */
import { normalizeString } from '../core/similarity.js';
import { cleanStem } from '../stem-clean.js';
import { traceC1 } from './trace.js';

const KEY = 'c1Bank', MAX = 3000;
export const normKey = (stem) => normalizeString(cleanStem(String(stem || ''))).slice(0, 60);
const normText = (t) => normalizeString(String(t || ''));

async function load() { const d = await chrome.storage.local.get(KEY); return d[KEY] || {}; }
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
    if (sc > bestScore || (sc + 0.02 >= bestScore && (e.v || 0) > bestV)) { bestScore = sc; bestV = e.v || 0; best = e; }
  }
  return { hit: best, score: bestScore };
}

/* 判分凭证：entries=[{q,a,pv}] → pv≥1 升 v1 */
export async function applyGrades(entries) {
  let up = 0, add = 0, fix = 0;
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
      if ((en.pv || 0) >= 1 && newL && newL !== old.letters) { fix++; traceC1('bank', '🔧 凭证修复: 「' + String(old.q || '').slice(0, 24) + '」 ' + (old.letters || '∅') + '→' + newL); old.letters = newL; }
      else if (!old.letters && newL) old.letters = newL;
      old.ts = Date.now();
    } else {
      bank[key] = { key: key, q: String(en.q).slice(0, 300), opts: [], letters: String(en.a).replace(/[^A-F]/g, ''), answerText: '', v: (en.pv || 0) >= 1 ? 1 : 0, pv: en.pv || 0, src: 'grade', prov: 0, d: '', ts: Date.now() }; /* m54-n2 */
      add++;
    }
  }
  await save(bank);
  traceC1('bank', '🏦 判分导入: 升级v1 ' + up + ' · 新增 ' + add + ' · 修复 ' + fix + '（库 ' + Object.keys(bank).length + '）');
  try { const _vM57 = await import('./disk-vault.js'); const _vS57 = await _vM57.autoSyncIfPossible(); if (_vS57 && _vS57.ok) traceC1('bank', '💾 判分导入→金库自动同步 c1Bank=' + ((_vS57.counts || {}).c1Bank || '?')); } catch (_vE57) {} /* m57-n9 */
  return { ok: true, up: up, add: add, fixed: fix, size: Object.keys(bank).length };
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
