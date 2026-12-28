// QuizDuck 本地知识库：导入→切块→倒排索引→TF-IDF检索（纯JS无依赖）
const KB = { docs: [], index: new Map(), N: 0 };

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
  // 中文按2字滑窗 + 英文按词，兼顾认证术语（如 "OSPF"、"OSI参考"）
  const en = s.toLowerCase().match(/[a-z0-9][a-z0-9.\-]{1,}/g) || [];
  const cn = s.match(/[\u4e00-\u9fa5]{2}/g) || [];
  return [...en, ...cn];
}

function kbAddDoc(title, text) {
  const chunks = kbChunk(text);
  chunks.forEach((seg, ci) => {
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
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, topK)
    .map(([id, s]) => ({ score: +s.toFixed(3), title: KB.docs[id].title, text: KB.docs[id].text }));
}

function kbStats() { return { docs: KB.docs.length, terms: KB.index.size }; }

async function kbSave() {
  try {
    await chrome.storage.local.set({ kbDump: { docs: KB.docs, idx: [...KB.index.entries()] } });
    return true;
  } catch (e) { return false; }
}

async function kbLoad() {
  try {
    const { kbDump } = await chrome.storage.local.get({ kbDump: null });
    if (!kbDump) return 0;
    KB.docs = kbDump.docs; KB.index = new Map(kbDump.idx); KB.N = KB.docs.length;
    return KB.docs.length;
  } catch (e) { return 0; }
}

try { if (typeof module !== 'undefined') module.exports = { kbAddDoc, kbSearch, kbSave, kbLoad, kbStats, KB }; } catch (e) {}