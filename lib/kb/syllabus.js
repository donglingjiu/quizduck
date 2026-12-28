/* ===== v97: 大纲管线v3 —— 双模式 + URL自动开标签渲染抓取（SPA免疫） ===== */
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
    if (!r.ok) { const _jr = await sylReader(url, timeoutMs); if (_jr) return _jr; return { ok: false, status: r.status }; } /* m70-B 硬拒→Reader */
    const html = await r.text();
 if (sylStrip(html).length < 400) { const _jr2 = await sylReader(url, timeoutMs); if (_jr2) return _jr2; } /* m70-B 壳页→Reader */
    return { ok: true, text: sylStrip(html) };
  } catch (e) { return { ok: false, err: String((e && e.message) || e) }; }
  finally { clearTimeout(tm); }
}
async function sylReader(url, timeoutMs) { /* m70-B Jina Reader兜底: 反爬页(403/521)/SPA壳 → r.jina.ai 转Markdown·免费档·对标铁律② */
 try {
  if (sylReader._dead) return null; /* m71 熔断器: 连续2败→本次运行禁用 */
  const ctl = new AbortController();
  const tm = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 7000); /* m71 快败7s(中国网络jina常不可达·长超时=时间黑洞·RunE实证) */
  const r = await fetch('https://r.jina.ai/' + url, { signal: ctl.signal, credentials: 'omit' });
  clearTimeout(tm);
  if (!r.ok) { sylReader._fails = (sylReader._fails || 0) + 1; if (sylReader._fails >= 2) sylReader._dead = true; return null; } /* m71 熔断计数 */
  const md = await r.text();
  if (!md || md.length < 300) { sylReader._fails = (sylReader._fails || 0) + 1; if (sylReader._fails >= 2) sylReader._dead = true; return null; } /* m71 熔断计数 */
  sylReader._fails = 0; /* m71 成功清零 */
  return { ok: true, text: md.slice(0, 20000), via: 'jina' };
 } catch (e) { sylReader._fails = (sylReader._fails || 0) + 1; if (sylReader._fails >= 2) sylReader._dead = true; return null; } /* m71 熔断计数 */
}
async function sylRenderGrab(url) {
  try {
    const tab = await chrome.tabs.create({ url: String(url), active: false });
    const grab97 = async function () {
      try {
        const o97 = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: function () { return String((document.body && document.body.innerText) || ''); } });
        return ((o97 || []).map(function (x) { return x && x.result; }).filter(Boolean).find(function (t) { return t && t.length > 300; })) || '';
      } catch (e97) { return ''; }
    };
    await new Promise(function (r) { setTimeout(r, 8000); }); /* m70 渲染等待+2s */
    let t97 = await grab97();
    if ((t97 || '').length < 800) { await new Promise(function (r) { setTimeout(r, 8000); }); /* m70 渲染二等+3s */ t97 = await grab97(); }
    try { await chrome.tabs.remove(tab.id); } catch (e97b) {}
    return t97 || '';
  } catch (e97c) { return ''; }
}
function sylJSONRepair(txt) { /* M72REPAIR m72 AI输出JSON容错修复: 截取→直parse→括号深度扫描截到最后完整元素(截断数组抢救·部分好过报废·对标成熟产品容错解析) */
  var t = String(txt || '').trim();
  var a = t.indexOf('['), o = t.indexOf('{');
  var st = (a >= 0 && (o < 0 || a < o)) ? a : o;
  if (st < 0) return null;
  var en = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
  if (en <= st) return null;
  t = t.slice(st, en + 1);
  try { return JSON.parse(t); } catch (e0) {}
  var d = 0, last = -1, inS = false, esc = false;
  for (var i = 0; i < t.length; i++) {
    var c = t.charAt(i);
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inS = !inS; continue; }
    if (inS) continue;
    if (c === '{' || c === '[') d++;
    else if (c === '}' || c === ']') { d--; if (d === 0) last = i; }
  }
  /* m74 修复器v2: 顶级多对象切分+截断补全+尾逗号清理(RunH批3真货抢救·M74FIXA) */
  function _p74(s) { try { return JSON.parse(String(s).replace(/,\s*([}\]])/g, '$1')); } catch (e74p) { return null; } }
  var st74 = [], objs74 = [], segStart = -1, inS74 = false, esc74 = false;
  for (var i74 = 0; i74 < t.length; i74++) {
    var c74 = t.charAt(i74);
    if (esc74) { esc74 = false; continue; }
    if (c74 === '\\') { esc74 = true; continue; }
    if (c74 === '"') { inS74 = !inS74; continue; }
    if (inS74) continue;
    if (c74 === '{' || c74 === '[') { if (!st74.length) segStart = i74; st74.push(c74); }
    else if (c74 === '}' || c74 === ']') { st74.pop(); if (!st74.length && segStart >= 0) { var seg74 = _p74(t.slice(segStart, i74 + 1)); if (seg74) objs74.push(seg74); segStart = -1; } }
  }
  if (objs74.length) { var out74 = []; for (var k74 = 0; k74 < objs74.length; k74++) { if (Array.isArray(objs74[k74])) out74 = out74.concat(objs74[k74]); else out74.push(objs74[k74]); } return (out74.length === 1 && !Array.isArray(objs74[0])) ? objs74[0] : out74; }
  if (segStart >= 0) { var tail74 = inS74 ? '"' : ''; for (var q74 = st74.length - 1; q74 >= 0; q74--) tail74 += (st74[q74] === '{') ? '}' : ']'; var fix74 = _p74(t.slice(segStart) + tail74); if (fix74) return Array.isArray(fix74) ? fix74 : [fix74]; }
  return null;
}
async function sylAI(cfg, prompt, maxTok, _a70) { /* m70 第4参=退避重试标记 */
  const r = await fetch(String(cfg.baseUrl || '').replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
    body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: maxTok || 16384, thinking: { type: 'enabled' }, reasoning_effort: 'low' })
  });
  if (!r.ok) { if ((r.status === 429 || r.status >= 500) && !_a70) { await new Promise(function (r2) { setTimeout(r2, 3000); }); return sylAI(cfg, prompt, maxTok, 1); } throw new Error('AI HTTP ' + r.status + (r.status === 429 ? '（限流——免费档RPM限制·稍后再试）' : '')); } /* m70 诊断化+退避重试 */
  const j = await r.json();
  const c = String((((j.choices || [])[0] || {}).message || {}).content || '');
  const m = c.match(/\{[\s\S]*\}/) || c.match(/\[[\s\S]*\]/);
  if (!m) { var _raw74 = c; /* M78RAW 接真(实名c·B段L106·m74猜txt死码·第四例自纠) */ var _r74 = sylJSONRepair(_raw74); if (_r74) { _m73tr('🛠 raw兜底修复成功(未匹配但修复器救回)'); return _r74; } if (!_a70) return sylAI(cfg, prompt + '\n【重试要求】上一次输出未检测到JSON。请只输出纯JSON数组，第一个字符必须是[，不要解释、不要markdown围栏。', maxTok, 1); throw new Error('AI输出未含JSON(重试后仍失败·model=' + ((cfg && cfg.model) || '?') + '·输出头: ' + ((_raw74 || ('(content空·j头:' + JSON.stringify(j).slice(0, 110) + ')'))).slice(0, 140) + ')'); } /* m74 raw兜底+输出头·M74FIXB */
  var _j72 = sylJSONRepair(m[0]);
  if (!_j72) { if (!_a70) return sylAI(cfg, prompt + '\n【重试要求】上一次输出的JSON损坏被弃用。请输出合法JSON数组：元素间逗号齐全、字符串内引号需转义、不要截断、不要markdown围栏、不要解释。', maxTok, 1); throw new Error('AI输出JSON无法修复(重试后仍失败)·输出头: ' + String(m[0]).slice(0, 100)); }
  return _j72; /* m72 容错修复+带反馈重试+错误全文化 */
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
    if (busy) { tk('🚧 答题进行中 → 大纲爬取拒绝（防互踩）'); return { ok: false, msg: '答题进行中——请先停止作答再爬大纲' }; }
    url = String(url || '').trim();
    const srcText = String((opts && opts.text) || '').trim();
    if (!srcText && !/^https?:\/\/\S+/i.test(url)) {
      tk('📜 URL无效: 「' + url.slice(0, 80) + '」——需 http(s):// 开头');
      return { ok: false, msg: 'URL格式无效——请粘贴 http(s):// 开头的完整课程详情页链接' };
    }
    let syll = '';
    if (srcText.length > 500) {
      syll = srcText;
      tk('📜 当前页模式: 直采渲染文本 ' + syll.length + ' 字（登录态/SPA免疫）· 页=' + url.slice(0, 90));
    } else {
      tk('📜 URL模式: fetch ' + url.slice(0, 90));
      const p1 = await sylFetch(url, 15000);
      if (!p1.ok) tk('📜 fetch失败: ' + (p1.status ? 'HTTP ' + p1.status : (p1.err || '网络错误')));
      else { tk('📜 fetch正文 ' + (p1.text || '').length + ' 字'); _m73tr('fetch正文' + (p1.text || '').length + '字'); }
 if (p1.via) tk('📑 Reader兜底成功（r.jina.ai · Markdown ' + (p1.text || '').length + ' 字）'); /* m70-B */
      if (!p1.ok || (p1.text || '').length < 800) {
        tk('📜 裸fetch不足 → 自动开后台标签渲染抓取（SPA免疫）…');
        const rt97 = await sylRenderGrab(url);
        tk('📜 渲染抓取: ' + (rt97 || '').length + ' 字（后台标签已自动关闭）');
        if ((rt97 || '').length < 800) {
          return { ok: false, needRender: true, msg: '自动渲染抓取也拿不到正文——请手动打开该页后用【当前页模式】（点确定）' };
        }
        syll = rt97;
      } else { syll = p1.text; }
    }
    /* m56-n7 syllabus复活: kbApiConfig已被M2.4自愈移除(M2.8收编漏了本文件)——改走两段式配置(apiSettings→apiCredentials·kbApiConfig兜底) */
  let cfg = null;
  try { const c0 = await (await import('../c1/api.js')).resolveConfig(); cfg = { baseUrl: c0.baseUrl, apiKey: c0.key, model: c0.model }; } catch (eSylCfg) { cfg = null; }
    if (!cfg || !cfg.apiKey || !cfg.baseUrl || !cfg.model) return { ok: false, msg: 'API 未配置——先在设置页配置模型' };
    const dir = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || '');
    tk('🧠 AI 提取知识点…');
    const kp = await sylAI(cfg, '从以下认证考试页面文本提取知识点。忽略导航/页脚/广告/推荐课程。只输出JSON：{"direction":"认证名","meta":{"questionTypes":"题型与数量(如 单选60题/判断40题)","duration":"时长"},"points":[{"chapter":"章节","point":"知识点","kws":["搜索词1","搜索词2"]}]}。kws用于搜题（中文，每知识点2个），points最多15个。页面文本：' + syll.slice(0, 15000), 4096);
    const points = ((kp && kp.points) || []).slice(0, 15);
    if (!points.length) { tk('🧠 未提取到知识点——请确认打开的是大纲/课程详情页（含章节与考核内容）'); return { ok: false, msg: 'AI未提取到知识点——请确认页面是考试大纲/课程详情页' }; }
    tk('🧠 提取 ' + points.length + ' 个知识点' + (kp && kp.meta && kp.meta.questionTypes ? ' · 题型=' + kp.meta.questionTypes : '') + (kp && kp.direction ? ' · 识别方向=' + kp.direction : '') + (dir ? ' · 入库方向=' + dir : ' ⚠ 当前未设方向——请先切换方向，否则条目无归属'));
    const dirHint = (kp && kp.direction) || '';
    const seen = new Set();
    const corpus = [];
    let pages = 0;
    const MAX_PAGES = 18;
    for (let pi = 0; pi < points.length; pi++) {
      if (pages >= MAX_PAGES) break;
      const pt = points[pi];
      const kw = (pt.kws && pt.kws[0]) || pt.point;
      if (!_M73FG) _m73tr('🔍 ' + String(kw || '').slice(0, 24));
const hits = (_M73FG) ? [] : await sylBing(String(kw) + ' 真题 题库 试题 ' + String(pt.chapter || '') + ' ' + String(dirHint || '')); /* m74 fastGen反转修复(m73写反·RunH pages:6实证) */
      tk('🕸️ [' + (pi + 1) + '/' + points.length + '] 「' + String(kw).slice(0, 24) + '」→ 搜索命中 ' + hits.length);
      var _qE73 = _qE73 || []; /* m73 页失败收集(函数域var提升) */
var _t70s = _t70s || Date.now(); /* M71DEADLINE m71-A 语料deadline计时(惰性·生成为主) */
if (!_M73FG && Date.now() - _t70s > 120000) { hits.length = 0; if (!_t70w) { _t70w = 1; tk('⏱ 语料deadline(2min)到——页取收工·直奔生成主路'); _m73tr('⏱ deadline——直奔生成'); } } /* m73 fastGen免警示 */
hits.sort(function (a, b) { return sylTier(b.l).t - sylTier(a.l).t; }); /* m70-C 官方层优先 */
for (const h of hits.slice(0, 3)) {
        if (pages >= MAX_PAGES) break;
        const key = String(h.l).replace(/[?#].*$/, '');
        if (seen.has(key)) continue;
        seen.add(key);
        const tier = sylTier(h.l);
        if (tier.k === 'tieba') continue;
if (/pixabay|pexels|freepik|unsplash|flickr|youtube|youtu\.be|bilibili\.com|douyin|ixigua|ximalaya|iqiyi|youku/i.test(String(h.l))) continue; /* m70-C 媒体噪声域黑名单(pixabay实锤) */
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
    tk('🕸️ 定向爬取: 命中题页 ' + corpus.length + ' 页 · 分层 ' + JSON.stringify(tierStat));
    const st = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
    const before = Object.keys(st).length;
    let added = 0; const c1q = []; /* m67-nJ C1库镜像缓冲 */
    for (const c of corpus) {
      try {
        const qs = await sylAI(cfg, '从网页文本提取考试题（单选/多选/判断）。只输出JSON数组：[{"q":"题干","opts":{"A":"…","B":"…","C":"…","D":"…"},"ans":"B或null"}]。只要带完整选项的题，最多8道；文本无题输出[]。文本：' + c.text.slice(0, 7000), 4096);
        if (Array.isArray(qs)) {
          for (const q0 of qs.slice(0, 8)) {
            const k = String(q0 && q0.q || '').replace(/\s+/g, '').slice(0, 60);
            if (!k || !q0.opts) continue;
        if (st[k]) { c1q.push({ q: String(q0.q || ''), opts: q0.opts, ans: String(q0.ans || '').trim().toUpperCase().replace(/[^A-F]/g, ''), src: 'syl:' + c.host }); continue; } /* m67-nJ 已知题亦镜像(幂等·存量迁移路径) */
            const ans = String(q0.ans || '').trim().toUpperCase().replace(/[^A-F]/g, '');
            st[k] = { q: String(q0.q).slice(0, 200), a: ans, opts: q0.opts, src: 'web:' + c.host, tier: c.tv, at: Date.now(), v: 0, d: dir };
            added++; c1q.push({ q: String(q0.q || ''), opts: q0.opts, ans: String(q0.ans || '').trim().toUpperCase().replace(/[^A-F]/g, ''), src: 'syl:' + c.host }); /* m67-nJ */
          }
        }
      } catch (eQ) { var _qe73 = '题页[' + String(c.host).slice(0, 28) + ']: ' + String((eQ && eQ.message) || eQ).slice(0, 110); tk('⚠ ' + _qe73); _m73tr('⚠ ' + _qe73); (_qE73 = _qE73 || []).push(_qe73); } /* m73 页失败进结果 */
      await new Promise(function (r) { setTimeout(r, 400); });
    }
    /* ===== M70GEN m70-A 生成主路(对标铁律①·语料优先生成为主): 知识点直生MCQ → genQ 并入 c1q → ingestExternal(prov=L4·坐标出生·真值守卫) ===== */
const genQ = [];
let genCalls = 0, genFails = 0; const genErrs = []; /* m73 失败明细 */
const dirName = ((kp && kp.direction) || dir || '通用认证');
for (let gi = 0; gi < points.length; gi += 5) {
  const batch = points.slice(gi, gi + 5);
  const pd = batch.map(function (p) { return '- 章节:' + String(p.chapter || '') + ' · 知识点:' + String(p.point || '') + ((p.kws && p.kws.length) ? ' · 词:' + p.kws.join('/') : ''); }).join('\n');
  try {
    const gs = await sylAI(cfg, '你是「' + dirName + '」认证命题专家。基于以下知识点各出1道考试选择题（单选为主，可含1道多选）。只输出JSON数组：[{"q":"题干（明确考核该知识点）","opts":{"A":"…","B":"…","C":"…","D":"…"},"ans":"B"}]。要求：干扰项合理且互不雷同，每题必含ans，总数≤6。输出纪律：第一个字符必须是[，最后一个字符必须是]，对象间用逗号分隔，字符串内双引号需转义，禁止解释、禁止markdown围栏。知识点：\n' + pd, 4096);
    genCalls++;
    const _gq0 = genQ.length; /* m71 批次基线 */
    if (gs && !Array.isArray(gs) && gs.q) gs = [gs]; /* m72 单对象兜底 */
    if (Array.isArray(gs)) { for (const g0 of gs.slice(0, 8)) { const gq = String((g0 && g0.q) || '').trim(); if (gq && g0.opts && g0.ans) genQ.push({ q: gq, opts: g0.opts, ans: String(g0.ans || '').trim().toUpperCase().replace(/[^A-F]/g, ''), src: 'gen:syllabus' }); } if (genQ.length === _gq0) tk('⚠ 生成批次' + (Math.floor(gi / 5) + 1) + ': AI返回数组但0题合格'); } else { genFails++; tk('⚠ 生成批次' + (Math.floor(gi / 5) + 1) + ': AI返回非数组(' + typeof gs + '): ' + JSON.stringify(gs).slice(0, 110)); } /* m71 静默点点亮 */
  } catch (eG) { genFails++; const _ge73 = '批' + (Math.floor(gi / 5) + 1) + ': ' + String((eG && eG.message) || eG).slice(0, 150); tk('⚠ 生成' + _ge73); _m73tr('⚠ 生成' + _ge73); genErrs.push(_ge73); } /* m73 批失败进结果 */
  await new Promise(function (r) { setTimeout(r, (!_M73FG) ? 8000 : 4000); }); /* m73 fastGen节流4s */
}
tk('🧬 生成主路: ' + genCalls + ' 批' + (genFails ? ' · 失败' + genFails : '') + ' → 候选 ' + genQ.length + ' 题'); _m73tr('🧬 ' + genCalls + '批→' + genQ.length + '题' + (genFails ? ' 失败' + genFails : ''));
for (const g1 of genQ) c1q.push({ q: g1.q, opts: g1.opts, ans: g1.ans, src: g1.src }); /* 生成题随镜像入库 */
if (false) { /* M78NEUT m78拆雷: 守卫恒假死码——VAR是下方try块内声明·此插入点不可达(作用域可达性=锚点纪律第二条件)·实际入库由下方统一ingest承担(c1q已含生成题)·真病灶=记账两bug(针①已修) */ /* M76ING m76 生成题入库补链: m70生成块插在ingestExternal之后=生成15入库0(RunJ自纠·锚点数据流顺序教训) */
 try { const ir76 = await _bk.ingestExternal(genQ.map(function (g) { return { q: g.q, opts: g.opts, ans: g.ans, src: g.src }; }), dir);
  const ad76 = (ir76 && ir76.added) || 0; added += ad76;
  tk('📥 C1库镜像(生成): 新增 ' + ad76 + '/' + genQ.length + ((ir76 && ir76.size != null) ? '（库→' + ir76.size + '）' : '')); _m73tr('📥 生成镜像+' + ad76); }
 catch (eI76) { tk('⚠ 生成题镜像失败: ' + String((eI76 && eI76.message) || eI76).slice(0, 90)); _m73tr('⚠ 生成镜像失败'); } }
await chrome.storage.local.set({ kbBankStore: st });
  try { const _bk = await import('../c1/bank.js'); const _dN78 = String((kp && kp.direction) || dir); const _dF78 = /华为|鸿蒙|harmony/i.test(_dN78) ? 'huawei-harmonyos' : (/阿里|alibaba/i.test(_dN78) ? 'alibaba-cloud' : _dN78); const _rI = await _bk.ingestExternal(c1q, _dF78); added += (_rI && _rI.added) || 0; _m73tr('📥 镜像+' + ((_rI && _rI.added) || 0)); /* M78BOOK m78真账 */ tk('📥 C1库镜像: 新增 ' + ((_rI && _rI.added) || 0) + '/' + c1q.length + '（库 →' + ((_rI && _rI.size) || '?') + '）'); } catch (_eC1) { tk('⚠ C1库镜像失败: ' + String((_eC1 && _eC1.message) || _eC1).slice(0, 60)); } /* m67-nJ */
    tk('📥 入库完成: 新增 ' + added + ' 条· 全部v0候选（c1库数以镜像行为准） · 被成绩页导入命中时G1升级v1');
if (genQ.length) tk('🧬 其中生成题 ' + genQ.length + ' 条已随镜像入库（prov=L4·待成绩导入升级真值）'); /* m70-A */
    return { ok: true, points: points.length, pages: corpus.length, added: added, generated: genQ.length, genCalls: genCalls, genFails: genFails, genErrs: genErrs.slice(0, 4), qErrs: (_qE73 || []).slice(0, 4), readerDead: sylReader._dead ? 1 : 0, trace: _M73TR.slice(-12), direction: (kp && kp.direction) || dir, meta: (kp && kp.meta) || null }; /* m73 失败明细+trace入结果(kbOut零跳转定位) */
  } catch (e) {
    const msg = String((e && e.message) || e);
    tk('📜 大纲管线异常: ' + msg);
    return { ok: false, msg: msg };
  }
}

/* ===== M73TRC m73 trace收集+fastGen开关(模块级·var提升至模块顶·函数加载后即可用) ===== */
var _M73FG = false;
var _M73TR = [];
function _m73tr(msg) { try { _M73TR.push(String(msg).slice(0, 160)); if (_M73TR.length > 80) _M73TR.shift(); } catch (e73t) {} }
export function sylLastTrace() { return _M73TR.slice(-40); }
export function sylFastGen(v) { _M73FG = !!v; _M73TR.length = 0; _m73tr(_M73FG ? '⚡ fastGen=ON(跳语料直奔生成)' : '⚡ fastGen=OFF'); } /* m74 trace运行期清空 */
