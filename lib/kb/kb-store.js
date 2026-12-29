const DB = 'quizduck-kb', VER = 1, STORE = 'items';
function open() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const s = r.result.createObjectStore(STORE, { keyPath: 'hash' });
      s.createIndex('profileId', 'profileId');
      s.createIndex('source', 'source');
      s.createIndex('at', 'at');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
export async function put(items) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, 'readwrite');
    (items || []).forEach(i => tx.objectStore(STORE).put(i));
    tx.oncomplete = ok; tx.onerror = () => no(tx.error);
  });
}
export async function all(profileId) {
  const db = await open();
  return new Promise((ok, no) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => ok(profileId ? req.result.filter(i => i.profileId === profileId) : req.result);
    req.onerror = () => no(req.error);
  });
}
export async function has(hash) {
  const db = await open();
  return new Promise(ok => {
    const r = db.transaction(STORE).objectStore(STORE).get(hash);
    r.onsuccess = () => ok(Boolean(r.result));
    r.onerror = () => ok(false);
  });
}
export async function del(hash) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(hash);
    tx.oncomplete = ok; tx.onerror = () => no(tx.error);
  });
}
export async function clear(profileId) {
  const items = await all(profileId);
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, 'readwrite');
    items.forEach(i => tx.objectStore(STORE).delete(i.hash));
    tx.oncomplete = ok; tx.onerror = () => no(tx.error);
  });
}
