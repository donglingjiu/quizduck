// kb-trace v21: serialized trace channel
const KEY = 'kbSolveTrace';
let _chain = Promise.resolve();
export function traceKb(event, msg) {
  _chain = _chain.then(async () => {
    try {
      const d = await chrome.storage.local.get(KEY);
      const list = d[KEY] || [];
      list.push({ at: Date.now(), event: String(event || 'info'), msg: String(msg).slice(0, 220) });
      while (list.length > 2000) list.shift();
      await chrome.storage.local.set({ [KEY]: list });
    } catch (e) {}
  });
  return _chain;
}
export async function clearTrace() { try { await chrome.storage.local.set({ [KEY]: [] }); } catch (e) {} }
