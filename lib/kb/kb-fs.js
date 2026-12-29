// kb-fs.js - local knowledge-base directory (File System Access API)
// dir = source of truth:  <picked>/quizduck-kb/<profileId>/{quiz,doc,web}.jsonl
// IndexedDB = retrieval cache, rebuildable from dir at any time
const FSDB = 'quizduck-kb-fs', FSTORE = 'handles';
const KINDS = ['quiz', 'doc', 'web'];

function openFs() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(FSDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(FSTORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function saveHandle(h) {
  const db = await openFs();
  return new Promise((ok, no) => {
    const tx = db.transaction(FSTORE, 'readwrite');
    tx.objectStore(FSTORE).put(h, 'kbdir');
    tx.oncomplete = ok; tx.onerror = () => no(tx.error);
  });
}
async function loadHandle() {
  const db = await openFs();
  return new Promise(ok => {
    const r = db.transaction(FSTORE).objectStore(FSTORE).get('kbdir');
    r.onsuccess = () => ok(r.result || null);
    r.onerror = () => ok(null);
  });
}
export async function forgetDir() {
  const db = await openFs();
  return new Promise(ok => {
    const tx = db.transaction(FSTORE, 'readwrite');
    tx.objectStore(FSTORE).delete('kbdir');
    tx.oncomplete = ok;
  });
}

export async function pickAndStoreDir() {
  if (!window.showDirectoryPicker) throw new Error('browser-no-fsapi');
  const h = await window.showDirectoryPicker({ id: 'quizduck-kb', mode: 'readwrite' });
  await saveHandle(h);
  return h.name;
}

export async function fsStatus() {
  const h = await loadHandle();
  if (!h) return { dir: null, granted: false };
  let granted = false;
  try { granted = (await h.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) {}
  return { dir: h.name, granted };
}

async function ensurePerm(h) {
  const p = await h.queryPermission({ mode: 'readwrite' });
  if (p === 'granted') return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

async function dirFor(root, profileId) {
  const base = await root.getDirectoryHandle('quizduck-kb', { create: true });
  return base.getDirectoryHandle(profileId, { create: true });
}

async function readHashes(fh) {
  try {
    const t = await (await fh.getFile()).text();
    const set = new Set();
    for (const line of t.split('\n')) {
      if (!line.trim()) continue;
      try { const o = JSON.parse(line); if (o && o.hash) set.add(o.hash); } catch (e) {}
    }
    return set;
  } catch (e) { return new Set(); }
}

async function appendJsonl(fh, items, existing) {
  const fresh = items.filter(i => i && i.hash && !existing.has(i.hash));
  if (!fresh.length) return 0;
  const file = await fh.getFile();
  const w = await fh.createWritable({ keepExistingData: true });
  await w.write({ type: 'write', position: file.size,
    data: fresh.map(i => JSON.stringify(i)).join('\n') + '\n' });
  await w.close();
  return fresh.length;
}

// items: [{hash, text, options?, answer?, explain?, src?, at?, source?}]
export async function appendNew(profileId, kind, items) {
  const h = await loadHandle();
  if (!h) return { added: 0, reason: 'no-dir' };
  if (!(await ensurePerm(h))) return { added: 0, reason: 'permission' };
  const d = await dirFor(h, profileId);
  const fh = await d.getFileHandle(kind + '.jsonl', { create: true });
  const existing = await readHashes(fh);
  const added = await appendJsonl(fh, items, existing);
  return { added };
}

export async function loadProfile(profileId) {
  const h = await loadHandle();
  if (!h) return [];
  if (!(await ensurePerm(h))) throw new Error('permission');
  const d = await dirFor(h, profileId);
  const out = [];
  for (const kind of KINDS) {
    let fh;
    try { fh = await d.getFileHandle(kind + '.jsonl'); } catch (e) { continue; }
    const t = await (await fh.getFile()).text();
    for (const line of t.split('\n')) {
      if (!line.trim()) continue;
      try {
        const o = JSON.parse(line);
        out.push({ hash: o.hash, profileId, source: kind,
          text: o.text || o.question || '',
          options: o.options || [], answer: o.answer || '', answerText: o.answerText || '',
          explain: o.explain || '', src: o.src || '', at: o.at || 0 });
      } catch (e) {}
    }
  }
  return out;
}

export async function clearProfile(profileId) {
  const h = await loadHandle();
  if (!h) return false;
  if (!(await ensurePerm(h))) throw new Error('permission');
  const d = await dirFor(h, profileId);
  for (const kind of KINDS) {
    try { await d.removeEntry(kind + '.jsonl'); } catch (e) {}
  }
  return true;
}
