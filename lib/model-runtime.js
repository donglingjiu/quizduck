// live-bound runtime config written by KB panel; api-client reads synchronously
export let KB_RT = null;
chrome.storage.local.get({ kbApiConfig: null }, d => { KB_RT = d.kbApiConfig || null; });
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.kbApiConfig) KB_RT = ch.kbApiConfig.newValue || null;
});
export async function saveRuntime(cfg) {
  await chrome.storage.local.set({ kbApiConfig: cfg });
}
export async function readRuntime() {
  const d = await chrome.storage.local.get({ kbApiConfig: null });
  return d.kbApiConfig || null;
}
