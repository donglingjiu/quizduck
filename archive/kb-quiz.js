const sleep = ms => new Promise(r => setTimeout(r, ms));

const SYS = '你是题库结构化助手。从文本中抽取完整题目（含选项与答案，若文本中可见）。' +
  '只输出 JSON 数组，每项 {"question":"","options":[],"answer":"","explain":""}。' +
  '文本中无完整题目时输出 []。不得编造答案；答案不可见时 answer 填空字符串。';

function parseArr(text) {
  let t = String(text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a < 0 || b <= a) return [];
  try { const v = JSON.parse(t.slice(a, b + 1)); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}

// cfg: {baseUrl, apiKey, model}; chunkTexts: string[]; onProgress(done, total)
export async function extractQuizzes(cfg, chunkTexts, src, onProgress) {
  const out = [];
  const url = String(cfg.baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
  for (let i = 0; i < chunkTexts.length; i++) {
    const body = {
      model: cfg.model,
      messages: [
        { role: 'system', content: SYS },
        { role: 'user', content: String(chunkTexts[i]).slice(0, 3000) }
      ],
      temperature: 0.1,
      thinking: { type: 'disabled' },
      max_tokens: 2048
    };
    let quizzes = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (cfg.apiKey || '') },
          body: JSON.stringify(body)
        });
        if (res.status === 429 || res.status >= 500) { await sleep(4000); continue; }
        const j = await res.json().catch(() => ({}));
        const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        quizzes = parseArr(content).filter(q => q && q.question);
        break;
      } catch (e) { await sleep(2000); }
    }
    quizzes.forEach(q => out.push({ ...q, src: src || '' }));
    if (onProgress) onProgress(i + 1, chunkTexts.length);
    await sleep(700); // rate-limit friendly pacing
  }
  return out;
}
