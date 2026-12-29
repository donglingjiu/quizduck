/* C1 trace — kb-trace v21 结构复用，独立键 c1Trace */
const KEY = 'c1Trace';
let _chain = Promise.resolve();
export function traceC1(event, msg) {
  _chain = _chain.then(async () => {
    try {
      const d = await chrome.storage.local.get(KEY);
      const list = d[KEY] || [];
      list.push({ at: Date.now(), event: String(event || 'info'), msg: String(msg).slice(0, 220) });
      while (list.length > 3000) list.shift();
      await chrome.storage.local.set({ [KEY]: list });
    } catch (e) {}
  });
  return _chain;
}
export async function clearC1Trace() { try { await chrome.storage.local.set({ [KEY]: [] }); } catch (e) {} }
