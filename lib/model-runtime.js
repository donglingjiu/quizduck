// live-bound runtime config written by KB panel; api-client reads synchronously
export let KB_RT = null;
if (typeof chrome !== "undefined" && chrome.storage) { try { chrome.storage.local.get({ kbApiConfig: null }, d => { KB_RT = d.kbApiConfig || null; }); } catch (eMR) {} }
if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.kbApiConfig) KB_RT = ch.kbApiConfig.newValue || null;
});
export async function saveRuntime(cfg) {
  if (typeof chrome === "undefined" || !chrome.storage) return; await chrome.storage.local.set({ kbApiConfig: cfg });
}
export async function readRuntime() {
  if (typeof chrome === "undefined" || !chrome.storage) return null; const d = await chrome.storage.local.get({ kbApiConfig: null });
  return d.kbApiConfig || null;
}
