const VENDOR = chrome.runtime.getURL('lib/vendor/');

async function loadMammoth() {
  if (window.mammoth) return window.mammoth;
  await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = VENDOR + 'mammoth.browser.min.js';
    s.onload = ok; s.onerror = () => no(new Error('mammoth load fail'));
    document.head.append(s);
  });
  return window.mammoth;
}
async function pdfText(file) {
  const pdfjs = await import(VENDOR + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = VENDOR + 'pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    out += tc.items.map(i => i.str).join(' ') + '\n';
  }
  if (!out.trim()) throw new Error('PDF 无文本层（扫描版），OCR 为 P2 功能');
  return out;
}
async function docxText(file) {
  const m = await loadMammoth();
  return (await m.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
}
export async function extractText(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'pdf')  return pdfText(file);
  if (ext === 'docx') return docxText(file);
  if (['txt','md','json'].includes(ext)) return file.text();
  if (ext === 'doc') throw new Error('.doc 老格式请先在 Word 里另存为 .docx');
  throw new Error('不支持的格式: ' + ext);
}
export function chunk(text, size = 800, overlap = 100) {
  const out = [];
  for (let i = 0; i < text.length; i += size - overlap)
    out.push(text.slice(i, i + size));
  return out.filter(t => t.trim().length > 40);
}
export async function sha1(s) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
