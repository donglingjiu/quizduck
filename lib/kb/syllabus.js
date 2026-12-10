/* ===== v96: 大纲管线v2 —— 双模式（当前页渲染直采/URL静态fetch）+ URL校验 + 全程trace =====
   当前页模式: 直采渲染DOM（免疫SPA+登录态）——华为开发者站等SPA页的正解
   URL模式: 无凭据fetch，仅静态页有效；失败时给出两步指引而非静默死 */
const SYL_TIER = { official: 3, csdn: 2, blog: 1.5, forum: 1, tieba: 0.5, unknown: 1 };
function sylTier(url) {
  const u = String(url || '').toLowerCase();
  if (/tieba\.baidu\.com/.test(u)) return { k: 'tieba', t: SYL_TIER.tieba };
  if (/blog\.csdn\.net/.test(u)) return { k: 'csdn', t: SYL_TIER.csdn };
  if (/(^|\.)huawei\.com|harmonyos\.com/.test(u)) return { k: 'official', t: SYL_TIER.official };
  if (/(juejin\.cn|segmentfault\.com|cnblogs\.com|zhihu\.com|jianshu\.com|51cto\.com|nowcoder\.com)/.test(u)) return { k: 'blog', t: SYL_TIER.blog };
  if (/bbs\.|club\.huawei|forum/.test(u)) return { k: 'forum', t: SYL_TIER.forum };
  return { k: 'unknown', t: SYL_TIER.unknown };
}
function sylStrip(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
async function sylFetch(url, timeoutMs) {
  const ctl = new AbortController();
  const tm = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, timeoutMs || 12000);
  try {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    if (!r.ok) return { ok: false, status: r.status };
    const html = await r.text();
    return { ok: true, text: sylStrip(html) };
  } catch (e) { return { ok: false, err: String((e && e.message) || e) }; }
  finally { clearTimeout(tm); }
}
async function sylAI(cfg, prompt, maxTok) {
  const r = await fetch(String(cfg.baseUrl || '').replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
    body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: maxTok || 4096 })
  });
  if (!r.ok) throw new Error('AI HTTP ' + r.status);
  const j = await r.json();
  const c = String((((j.choices || [])[0] || {}).message || {}).content || '');
  const m = c.match(/\{[\s\S]*\}/) || c.match(/\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}
async function sylBing(q) {
  try {
    const r = await fetch('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&format=rss&count=10', { credentials: 'omit' });
    if (!r.ok) return [];
    const xml = await r.text();
    const out = [];
    const re = /<item>[\s\S]*?<\/item>/g;
    let m;
    while ((m = re.exec(xml)) && out.length < 6) {
      const t = ((m[0].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
      const l = ((m[0].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
      if (l && /^https?:\/\//.test(l)) out.push({ t: t, l: l });
    }
    return out;
  } catch (e) { return []; }
}
export async function runSyllabusPipeline(url, opts) {
  const tk = function (msg) { try { import('./kb-trace.js').then(function (m) { try { m.traceKb('syl', msg); } catch (e) {} }).catch(function () {}); } catch (e) {} };
  try {
    const busy = ((globalThis.__kbSolveStart75 || 0) > (globalThis.__kbSolveEnd75 || 0)) || ((Date.now() - (globalThis.__kbSolveEnd75 || 0)) < 8000) || ((Date.now() - (globalThis.__kbFillStart73 || 0)) < 12000);
    if (busy) { tk('🚧 答题进行中 → 大纲爬取拒绝（防互踩）'); return { ok: false, msg: '答题进行中——请先停止作答再爬大纲（防互踩）' }; }
    url = String(url || '').trim();
    const srcText = String((opts && opts.text) || '').trim();
    if (!srcText && !/^https?:\/\/\S+/i.test(url)) {
      tk('📜 URL无效: 「' + url.slice(0, 80) + '」——需 http(s):// 开头');
      return { ok: false, msg: 'URL格式无效——请粘贴以 http(s):// 开头的完整课程详情页链接，或改用【当前页模式】（打开大纲页后点确定）' };
    }
    let syll = '';
    if (srcText.length > 500) {
      syll = srcText;
      tk('📜 当前页模式: 直采渲染文本 ' + syll.length + ' 字（登录态/SPA免疫）· 页=' + url.slice(0, 90));
    } else {
      tk('📜 URL模式: fetch ' + url.slice(0, 90));
      const p1 = await sylFetch(url, 15000);
      if (!p1.ok) tk('📜 fetch失败: ' + (p1.status ? 'HTTP ' + p1.status : (p1.err || '网络错误')));
      else tk('📜 fetch正文 ' + (p1.text || '').length + ' 字');
      if (!p1.ok || (p1.text || '').length < 800) {
        tk('📜 URL模式终止——该站疑似SPA/需登录态，裸fetch拿不到正文（华为开发者站即此类）');
        return { ok: false, needRender: true, msg: '直接fetch拿不到该页正文（动态渲染/需登录态）。修法：浏览器打开该大纲页 → 点「大纲爬取」→ 选【确定】抓取当前页（直采渲染DOM，免疫SPA与登录态）' };
      }
      syll = p1.text;
    }
    const cfg = ((await chrome.storage.local.get('kbApiConfig')).kbApiConfig) || null;
    if (!cfg || !cfg.apiKey || !cfg.baseUrl || !cfg.model) return { ok: false, msg: 'API 未配置——先在设置页配置模型' };
    const dir = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || '');
    tk('🧠 AI 提取知识点…');
    const kp = await sylAI(cfg, '从以下认证考试页面文本提取知识点。忽略导航/页脚/广告/推荐课程。只输出JSON：{"direction":"认证名","meta":{"questionTypes":"题型与数量(如 单选60题/判断40题)","duration":"时长"},"points":[{"chapter":"章节","point":"知识点","kws":["搜索词1","搜索词2"]}]}。kws用于搜题（中文，每知识点2个），points最多15个。页面文本：' + syll.slice(0, 15000), 4096);
    const points = ((kp && kp.points) || []).slice(0, 15);
    if (!points.length) { tk('🧠 未提取到知识点——请确认打开的是大纲/课程详情页（含章节与考核内容），而非课程列表页'); return { ok: false, msg: 'AI未提取到知识点——请确认页面是考试大纲/课程详情页（含章节与考核内容）' }; }
    tk('🧠 提取 ' + points.length + ' 个知识点' + (kp && kp.meta && kp.meta.questionTypes ? ' · 题型=' + kp.meta.questionTypes : '') + (kp && kp.direction ? ' · 识别方向=' + kp.direction : '') + (dir ? ' · 入库方向=' + dir : '') + (!dir && kp && kp.direction ? ' ⚠ 当前未设方向——请先在方向选择里切换，否则条目无归属' : ''));
    const dirHint = (kp && kp.direction) || '';
    const seen = new Set();
    const corpus = [];
    let pages = 0;
    const MAX_PAGES = 18;
    for (let pi = 0; pi < points.length; pi++) {
      if (pages >= MAX_PAGES) break;
      const pt = points[pi];
      const kw = (pt.kws && pt.kws[0]) || pt.point;
      const hits = await sylBing(String(kw) + ' 题库 试题 ' + String(pt.chapter || '') + ' ' + String(dirHint || ''));
      tk('🕸️ [' + (pi + 1) + '/' + points.length + '] 「' + String(kw).slice(0, 24) + '」→ 搜索命中 ' + hits.length);
      for (const h of hits.slice(0, 3)) {
        if (pages >= MAX_PAGES) break;
        const key = String(h.l).replace(/[?#].*$/, '');
        if (seen.has(key)) continue;
        seen.add(key);
        const tier = sylTier(h.l);
        if (tier.k === 'tieba') continue;
        const pg = await sylFetch(h.l, 10000);
        await new Promise(function (r) { setTimeout(r, 600); });
        if (!pg.ok || (pg.text || '').length < 400) continue;
        if (!/(下列|选项|试题|题目|单选|多选|判断|[A-D][.、．])/.test(pg.text)) continue;
        pages++;
        corpus.push({ text: pg.text.slice(0, 8000), src: h.l, host: (String(h.l).match(/^https?:\/\/([^\/]+)/) || ['', ''])[1] || '', tier: tier.k, tv: tier.t, point: pt.point });
      }
    }
    const tierStat = {};
    corpus.forEach(function (c) { tierStat[c.tier] = (tierStat[c.tier] || 0) + 1; });
    tk('🕸️ 定向爬取: 命中题页 ' + corpus.length + ' 页（上限' + MAX_PAGES + '）· 分层 ' + JSON.stringify(tierStat));
    const st = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
    const before = Object.keys(st).length;
    let added = 0;
    for (const c of corpus) {
      try {
        const qs = await sylAI(cfg, '从网页文本提取考试题（单选/多选/判断）。只输出JSON数组：[{"q":"题干","opts":{"A":"…","B":"…","C":"…","D":"…"},"ans":"B或null"}]。只要带完整选项的题，最多8道；文本无题输出[]。文本：' + c.text.slice(0, 7000), 4096);
        if (Array.isArray(qs)) {
          for (const q0 of qs.slice(0, 8)) {
            const k = String(q0 && q0.q || '').replace(/\s+/g, '').slice(0, 60);
            if (!k || !q0.opts || st[k]) continue;
            const ans = String(q0.ans || '').trim().toUpperCase().replace(/[^A-F]/g, '');
            st[k] = { q: String(q0.q).slice(0, 200), a: ans, opts: q0.opts, src: 'web:' + c.host, tier: c.tv, at: Date.now(), v: 0, d: dir };
            added++;
          }
        }
      } catch (eQ) {}
      await new Promise(function (r) { setTimeout(r, 400); });
    }
    await chrome.storage.local.set({ kbBankStore: st });
    tk('📥 入库完成: 新增 ' + added + ' 条（库 ' + before + '→' + Object.keys(st).length + '）· 全部v0候选（tier分层）· 这些题干被成绩页导入命中时由G1凭证覆盖升级v1');
    return { ok: true, points: points.length, pages: corpus.length, added: added, direction: (kp && kp.direction) || dir, meta: (kp && kp.meta) || null };
  } catch (e) {
    const msg = String((e && e.message) || e);
    tk('📜 大纲管线异常: ' + msg);
    return { ok: false, msg: msg };
  }
}
