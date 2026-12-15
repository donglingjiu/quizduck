/* M3.2 disk-vault — c1资产磁盘金库(目录授权)·清缓存/换浏览器/换扩展后即时兜底
   三态: 已授权→自动同步 / 权限过期→ensurePermission一次点击 / 新环境→pickVault重选·金库较富自动恢复
   安全红线: 密钥不落盘(kbApiConfig/apiCredentials/apiSettings排除)·快照=quizduck-c1-vault.json */
const IDB_NAME = 'quizduck-vault', IDB_STORE = 'handles', IDB_KEY = 'vaultDir';
const VAULT_FILE = 'quizduck-c1-vault.json';

function idbOpen() { return new Promise(function (res, rej) { const r = indexedDB.open(IDB_NAME, 1); r.onupgradeneeded = function () { r.result.createObjectStore(IDB_STORE); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
async function idbSet(k, v) { const db = await idbOpen(); return new Promise(function (res, rej) { const tx = db.transaction(IDB_STORE, 'readwrite'); tx.objectStore(IDB_STORE).put(v, k); tx.oncomplete = function () { res(true); }; tx.onerror = function () { rej(tx.error); }; }); }
async function idbGet(k) { const db = await idbOpen(); return new Promise(function (res, rej) { const tx = db.transaction(IDB_STORE, 'readonly'); const q = tx.objectStore(IDB_STORE).get(k); q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }
async function idbDel(k) { const db = await idbOpen(); return new Promise(function (res) { const tx = db.transaction(IDB_STORE, 'readwrite'); tx.objectStore(IDB_STORE).delete(k); tx.oncomplete = function () { res(true); }; }); }

async function tlog(msg) { try { const m = await import('./trace.js'); m.traceC1('vault', msg); } catch (e) {} }

export function buildSnapshotPayload(raw) {
  const out = { v: 1, kind: 'quizduck-c1-vault', exportedAt: new Date().toISOString(), keys: 'excluded(密钥不落盘)', counts: {}, payload: {} };
  const bank = Object.assign({}, raw.c1Bank || {});
  Object.keys(bank).forEach(function (k) { const e = Object.assign({}, bank[k]); if ((e.v || 0) >= 1 && e.prov === undefined) e.prov = 0; bank[k] = e; });
  out.payload.c1Bank = bank; out.counts.c1Bank = Object.keys(bank).length;
  ['c1Trace', 'kbBankStore', 'kbAnswerCache', 'c1FrozenGrades'] /* m60-nD */.forEach(function (k) { if (raw[k] && typeof raw[k] === 'object') { out.payload[k] = raw[k]; out.counts[k] = Object.keys(raw[k]).length; } });
  ['kbExamDir', 'c1Priority', 'kbVerifyModel'].forEach(function (k) { if (raw[k] !== undefined) out.payload[k] = raw[k]; });
  return out;
}

export function mergeBank(local, disk) {
  const L = Object.assign({}, local || {}); const r = { added: 0, upgraded: 0, kept: 0 };
  Object.keys(disk || {}).forEach(function (k) {
    const d = disk[k] || {}, e = L[k];
    if (!e) { L[k] = d; r.added++; return; }
    const dv = d.v || 0, ev = e.v || 0;
    if (dv > ev || (dv === ev && (d.ts || 0) > (e.ts || 0))) { L[k] = d; r.upgraded++; } else r.kept++;
  });
  Object.keys(L).forEach(function (k) { const e = L[k]; if (e && (e.v || 0) >= 1 && e.prov === undefined) L[k] = Object.assign({}, e, { prov: 0 }); });
  return { merged: L, r: r };
}

export async function ensurePermission() {
  const handle = await idbGet(IDB_KEY).catch(function () { return null; });
  if (!handle) throw new Error('未连接金库目录——先执行 pickVault()');
  let p = 'unknown';
  try { p = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { p = 'lost'; }
  if (p === 'prompt') p = await handle.requestPermission({ mode: 'readwrite' });
  if (p !== 'granted') throw new Error('目录权限未授予(' + p + ')——点击页面后重试');
  return handle;
}

export async function readVault(dir) {
  const handle = dir || (await ensurePermission());
  const fh = await handle.getFileHandle(VAULT_FILE, { create: false });
  const txt = await (await fh.getFile()).text();
  const snap = JSON.parse(txt);
  if (!snap || snap.kind !== 'quizduck-c1-vault') throw new Error('快照kind不匹配——不是quizduck金库文件');
  return snap;
}

export async function writeVault(dir, opts) {
  const handle = dir || (await ensurePermission());
  const raw = await chrome.storage.local.get(null);
  const snap = buildSnapshotPayload(raw);
  let prev = null;
  try { prev = await readVault(handle); } catch (e) {}
  if (prev && prev.counts && (prev.counts.c1Bank || 0) > (snap.counts.c1Bank || 0) && !(opts && opts.force)) {
    await tlog('⚠ 金库较富(' + prev.counts.c1Bank + '>' + snap.counts.c1Bank + ')——拒绝覆盖·请走恢复');
    return { ok: false, why: 'disk-richer', disk: prev.counts.c1Bank, local: snap.counts.c1Bank };
  }
  const fh = await handle.getFileHandle(VAULT_FILE, { create: true });
  const w = await fh.createWritable(); await w.write(JSON.stringify(snap)); await w.close();
  await chrome.storage.local.set({ c1BankVaultSyncedAt: Date.now() });
  await tlog('💾 金库同步: ' + VAULT_FILE + ' · c1Bank ' + snap.counts.c1Bank + ' 条');
  return { ok: true, file: VAULT_FILE, counts: snap.counts };
}

export async function restoreFromVault(dir) {
  const handle = dir || (await ensurePermission());
  const snap = await readVault(handle);
  const cur = await chrome.storage.local.get(['c1Bank', 'c1Trace', 'kbBankStore', 'kbAnswerCache']);
  const m = mergeBank(cur.c1Bank, snap.payload.c1Bank || {});
  const set = { c1Bank: m.merged, c1BankVaultRestoredAt: Date.now() };
  ['c1Trace', 'kbBankStore', 'kbAnswerCache', 'c1FrozenGrades'] /* m60-nD */.forEach(function (k) { const d = snap.payload[k]; if (d && (!cur[k] || Object.keys(cur[k]).length < Object.keys(d).length)) set[k] = d; });
  ['kbExamDir', 'c1Priority', 'kbVerifyModel'].forEach(function (k) { if (snap.payload[k] !== undefined && cur[k] === undefined) set[k] = snap.payload[k]; });
  await chrome.storage.local.set(set);
  await tlog('♻️ 金库恢复: +' + m.r.added + ' 升级' + m.r.upgraded + ' 保留' + m.r.kept + ' · c1Bank→' + Object.keys(m.merged).length + ' 条');
  return { ok: true, counts: snap.counts, merge: m.r };
}

export async function pickVault() {
  if (typeof window === 'undefined' || !window.showDirectoryPicker) throw new Error('目录选择需在扩展页面(panel)中执行——SW无window');
  const dir = await window.showDirectoryPicker({ id: 'quizduck-vault', mode: 'readwrite' });
  await idbSet(IDB_KEY, dir);
  let prev = null; try { prev = await readVault(dir); } catch (e) {}
  const curBank = Object.keys(((await chrome.storage.local.get('c1Bank')).c1Bank) || {}).length;
  if (prev && prev.counts && (prev.counts.c1Bank || 0) > curBank) {
    const rr = await restoreFromVault(dir);
    await tlog('📦 金库已连接(' + dir.name + ')·金库较富→自动兜底恢复');
    return { ok: true, name: dir.name, action: 'restored', restore: rr };
  }
  const snap = await writeVault(dir);
  await tlog('📦 金库已连接(' + dir.name + ')·内存较富→已同步快照');
  return { ok: true, name: dir.name, action: 'synced', snap: snap };
}

export async function vaultStatus() {
  const handle = await idbGet(IDB_KEY).catch(function () { return null; });
  const st = await chrome.storage.local.get(['c1Bank', 'c1BankVaultSyncedAt', 'c1BankVaultRestoredAt']);
  const base = { bankCount: Object.keys(st.c1Bank || {}).length, syncedAt: st.c1BankVaultSyncedAt || null, restoredAt: st.c1BankVaultRestoredAt || null };
  if (!handle) return Object.assign({ ok: true, connected: false, hint: '未连接——panel里执行 pickVault()' }, base);
  let perm = 'unknown';
  try { perm = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { perm = 'lost'; }
  return Object.assign({ ok: true, connected: true, dirName: handle.name, perm: perm }, base);
}

export async function autoSyncIfPossible() {
  try {
    const h = await idbGet(IDB_KEY).catch(function () { return null; });
    if (!h) return { ok: false, why: 'not-connected' };
    const p = await h.queryPermission({ mode: 'readwrite' }).catch(function () { return 'lost'; });
    if (p !== 'granted') return { ok: false, why: 'perm-' + p };
    return await writeVault(h);
  } catch (e) { return { ok: false, why: String((e && e.message) || e) }; }
}

export async function disconnectVault() { await idbDel(IDB_KEY); await tlog('🔓 金库目录已断开(磁盘文件保留)'); return { ok: true }; }
