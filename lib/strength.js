// strength presets + live-bound current strength (sync read, no await needed)
export const STRENGTH_PRESETS = {
  ultra: { thinking: { type: 'enabled'  }, temperature: 0.1, label: '极致（默认）· 深度思考 + 低温' },
  deep:  { thinking: { type: 'enabled'  }, temperature: 0.3, label: '深度 · 深度思考' },
  fast:  { thinking: { type: 'disabled' }, temperature: 0.6, label: '极速 · 关闭思考直答' },
};
export const DEFAULT_STRENGTH = 'ultra';
export let KB_STRENGTH = DEFAULT_STRENGTH;

if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) chrome.storage.sync.get({ strength: DEFAULT_STRENGTH }, d => {
  KB_STRENGTH = (d.strength in STRENGTH_PRESETS) ? d.strength : DEFAULT_STRENGTH;
});
if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'sync' && ch.strength) KB_STRENGTH = ch.strength.newValue;
});

export function preset(name) {
  return STRENGTH_PRESETS[name] || STRENGTH_PRESETS[DEFAULT_STRENGTH];
}
export async function currentStrength() {
  if (typeof chrome === "undefined" || !chrome.storage) return DEFAULT_STRENGTH; const { strength } = await chrome.storage.sync.get({ strength: DEFAULT_STRENGTH });
  return strength;
}
