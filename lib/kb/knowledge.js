// QuizDuck 本地知识库 v2：ESM导出(Node26/MV3双兼容) + 命中溯源 + 检索增强
const KB = { docs: [], index: new Map(), N: 0, loaded: false, lastHits: [] };

function kbChunk(text, size = 320, overlap = 40) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  const out = [];
  for (let i = 0; i < clean.length; i += size - overlap) {
    const seg = clean.slice(i, i + size);
    if (seg.length > 20) out.push(seg);
  }
  return out;
}

function kbTokenize(s) {
  const en = s.toLowerCase().match(/[a-z0-9][a-z0-9.\-]{1,}/g) || [];
  const cn = s.match(/[\u4e00-\u9fa5]{2}/g) || [];
  return [...en, ...cn];
}

function kbAddDoc(title, text) {
  const chunks = kbChunk(text);
  chunks.forEach((seg) => {
    const id = KB.docs.length;
    const doc = { id, title, text: seg, tf: {} };
    kbTokenize(seg).forEach(t => { doc.tf[t] = (doc.tf[t] || 0) + 1; });
    Object.keys(doc.tf).forEach(t => {
      if (!KB.index.has(t)) KB.index.set(t, []);
      KB.index.get(t).push(id);
    });
    KB.docs.push(doc);
  });
  KB.N = KB.docs.length;
  return chunks.length;
}

function kbSearch(query, topK = 3) {
  const qtf = {};
  kbTokenize(query).forEach(t => { qtf[t] = (qtf[t] || 0) + 1; });
  const scores = new Map();
  for (const [t, qf] of Object.entries(qtf)) {
    const postings = KB.index.get(t);
    if (!postings) continue;
    const idf = Math.log((KB.N + 1) / (new Set(postings).size + 1)) + 1;
    for (const id of postings) {
      const d = KB.docs[id];
      const w = (qf * (d.tf[t] / Math.max(d.text.length, 1) * 100)) * idf;
      scores.set(id, (scores.get(id) || 0) + w);
    }
  }
  const hits = [...scores.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, topK)
    .map(([id, s]) => ({ score: +s.toFixed(3), title: KB.docs[id].title, text: KB.docs[id].text }));
  KB.lastHits = hits;
  return hits;
}

function kbStats() { return { docs: KB.docs.length, terms: KB.index.size }; }

async function kbSave() {
  try { await chrome.storage.local.set({ kbDump: { docs: KB.docs, idx: [...KB.index.entries()] } }); return true; }
  catch (e) { return false; }
}

async function kbLoad() {
  try {
    const { kbDump } = await chrome.storage.local.get({ kbDump: null });
    if (kbDump) { KB.docs = kbDump.docs; KB.index = new Map(kbDump.idx); KB.N = KB.docs.length; }
  } catch (e) {}
  KB.loaded = true;
  return KB.docs.length;
}

async function kbEnsure() { if (!KB.loaded) await kbLoad(); return KB.docs.length; }

async function kbAugOff() {
  try { const d = await chrome.storage.local.get({ kbAugmentOff: false }); return !!d.kbAugmentOff; }
  catch (e) { return false; }
}

async function kbAugmentQuestion(question, topK = 3) {
  try {
    if (await kbAugOff()) return question;
    if (!(await kbEnsure())) return question;
    const hits = kbSearch(question, topK);
    if (!hits.length) return question;
    try { await chrome.storage.local.set({ kbLastSources: { at: Date.now(), hits } }); } catch (e) {}
    const ctx = hits.map(h => '- ' + h.text).join('\n');
    return question + '\n\n[内部参考资料，仅作答题依据]\n' + ctx;
  } catch (e) { return question; }
}

export { KB, kbChunk, kbTokenize, kbAddDoc, kbSearch, kbStats, kbSave, kbLoad, kbEnsure, kbAugmentQuestion };