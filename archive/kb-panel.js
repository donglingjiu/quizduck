import { extractText, chunk } from './kb-doc.js';
import { CATALOG, DEFAULT_PROVIDER } from '../model-catalog.js';
import * as KBFS from './kb-fs.js';
import { classifySource } from './source-trust.js';
import { PRESET_ROLES } from './kb-roles.js';

export async function mountKbPanel(host) {
  if (!host) host = document.body;
  const sec = document.createElement('section');
  sec.id = 'kb-panel';
  sec.style.cssText = 'margin-top:10px;font-size:13px;color:#333';
  sec.innerHTML = `
  <style>
    #kb-panel .kb-card{border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin-bottom:10px;background:#fff}
    #kb-panel .kb-card h3{margin:0 0 8px;font-size:13px}
    #kb-panel label{display:block;margin:4px 0}
    #kb-panel button{cursor:pointer}
    #kb-panel .badge{display:inline-block;padding:2px 8px;border-radius:10px;font-size:12px}
    #kb-panel .badge.ok{background:#dcfce7;color:#166534}
    #kb-panel .badge.err{background:#fee2e2;color:#991b1b}
    #kb-panel .badge.idle{background:#f3f4f6;color:#6b7280}
    #kb-panel .kb-stats{background:#f8fafc;border-radius:8px;padding:8px;margin:6px 0;font-size:12px;color:#475569}
    #kb-panel .kb-hint{color:#64748b;font-size:12px;line-height:1.6;margin:6px 0}
    #kb-panel .kb-item{border-bottom:1px dashed #e2e8f0;padding:6px 0;font-size:12px}
    #kb-panel .kb-item .tag{background:#eef2ff;color:#4338ca;border-radius:4px;padding:1px 5px;margin-right:6px}
    #kb-panel .kb-item .del{color:#dc2626;cursor:pointer;margin-left:8px}
    #kb-panel #kb-log{background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;height:170px;overflow:auto;padding:8px;font-size:12px;white-space:pre-wrap;line-height:1.6;word-break:break-all}
    #kb-panel #kb-log .ok{color:#16a34a}
    #kb-panel #kb-log .err{color:#dc2626}
    #kb-panel #kb-log .warn{color:#d97706}
    #kb-panel .kb-row{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}
  </style>

  <div class="kb-card">
    <h3>🔌 AI 模型设置（唯一入口） <span id="kb-apistatus" class="badge idle">未验证</span></h3>
    <label>服务商：<select id="kb-provider"></select>
      <a id="kb-keylink" href="#" style="margin-left:6px">获取 Key ↗</a></label>
    <label>模型：<input id="kb-model" list="kb-model-list" style="width:220px">
      <datalist id="kb-model-list"></datalist></label>
    <div id="kb-quick" style="display:none;margin:2px 0"><span style="font-size:12px;color:#64748b">免费备选：</span><button type="button" class="kb-quick-model" data-m="glm-4.5-flash">glm-4.5-flash</button> <button type="button" class="kb-quick-model" data-m="glm-4-flash">glm-4-flash</button></div>
    <label>Base URL：<input id="kb-baseurl" style="width:220px"></label>
    <label>API Key：<input id="kb-key" type="password" style="width:160px">
      <button id="kb-eye" type="button">👁</button></label>
    <div id="kb-notice" style="color:#b45309;font-size:12px;min-height:15px"></div>
    <div id="kb-conn" style="color:#64748b;font-size:12px;min-height:15px"></div>
    <div id="kb-keyhint" style="color:#94a3b8;font-size:12px"></div>
    <div class="kb-row">
      <button id="kb-test-api">🧪 测试并保存</button>
      <button id="kb-diag">🩺 诊断配置</button>
    </div>
    <div class="kb-hint">本卡是 AI 设置的唯一入口。测试成功即自动保存，顶部横幅与学习台连接状态将自动同步；原生 设置→模型连接 页面之后转为只读展示，无需再填。</div>
  </div>

  <div class="kb-card">
    <h3>⚡ 分析强度（默认极致）</h3>
    <label><input type="radio" name="kb-strength" value="ultra" checked> 极致 · 深度思考 + 低温（最准，稍慢）</label>
    <label><input type="radio" name="kb-strength" value="deep"> 深度 · 深度思考</label>
    <label><input type="radio" name="kb-strength" value="fast"> 极速 · 关闭思考（快，准确率略降）</label>
  </div>

  <div class="kb-card">
    <h3>🎯 考试方向 & 知识库 <span id="kb-kbstatus" class="badge idle">未加载</span></h3>
    <label>方向：<select id="kb-profile">
      <option value="harmonyos-hcia">华为鸿蒙应用开发者认证</option>
      <option value="alibaba-cloud">阿里云认证（ACE/ACA）</option>
      <option value="custom-new">＋ 自定义方向…</option>
    </select></label>
    <div id="kb-custom-area" style="display:none;border:1px dashed #cbd5e1;padding:8px;border-radius:8px;margin:6px 0">
      <label>方向名称：<input id="kb-cname" style="width:200px" placeholder="如：软考系统架构设计师"></label>
      <label>搜索关键词：<input id="kb-ckw" style="width:200px" placeholder="空格分隔"></label>
      <label>自定义网址（可选，每行一个，优先抓取）：</label>
      <textarea id="kb-curls" rows="2" style="width:100%" placeholder="https://..."></textarea>
      <button id="kb-csave">保存方向</button>
    </div>
    <div id="kb-fs-status" class="kb-stats">知识库目录：未选择</div>
    <div class="kb-row">
      <button id="kb-pickdir">📁 选择知识库目录</button>
      <button id="kb-rebuild">🔄 从目录重建缓存</button>
    </div>
    <div id="kb-kbstats" class="kb-stats">知识库状态未加载</div>
    <div class="kb-hint">📚 优先级：上传文档 > 官网 > CSDN > 博客/社区 > 贴吧（默认不参与答题）。上传文档准确性由您自行保证；网络资料按来源可信度自动分层
      （quizduck-kb/方向/quiz|doc|web.jsonl 纯文本，可备份可迁移）；浏览器内仅存检索缓存，缓存丢失可点「从目录重建缓存」，重装扩展不丢数据。</div>
    <div class="kb-row">
      <button id="kb-view">查看知识库</button>
      <button id="kb-clear">清空当前方向</button>
    </div>
    <div id="kb-list"></div>
    <label style="margin-top:6px"><input type="checkbox" id="kb-enable" checked> 答题时参考知识库</label>
    <label><input type="checkbox" id="kb-quiz-switch" checked> 入库时 AI 智能抽题（更准，消耗少量 token）</label>
    <label><input type="checkbox" id="kb-tieba"> 包含贴吧等低可信来源（默认关闭，开启后仅作交叉验证参考）</label>
    <div class="kb-row">
      <button id="kb-init">拉取网络资料入库</button>
      <button id="kb-upload">上传文档(Word/PDF)</button>
      <input type="file" id="kb-file" multiple accept=".pdf,.docx,.txt,.md" style="display:none">
    </div>
  </div>

  <div class="kb-card">
    <h3>🎭 答题角色（提示词预设） <span id="kb-role-status" style="font-weight:normal;font-size:12px;color:#64748b"></span></h3>
    <label>角色：<select id="kb-role-sel" style="width:220px"></select>
      <input id="kb-role-name" placeholder="自定义名称(新增时填)" style="width:150px"></label>
    <textarea id="kb-role-ta" rows="5" style="width:100%;font-size:12px"></textarea>
    <div class="kb-row">
      <button id="kb-role-apply">启用此角色</button>
      <button id="kb-role-del">删除自定义</button>
    </div>
    <div class="kb-row">
      <button id="kb-role-pack">📦 内置精选库</button>
      <button id="kb-role-url">🌐 从URL导入</button>
      <button id="kb-role-paste">📋 粘贴导入</button>
    </div>
    <div id="kb-role-import" style="display:none">
      <input id="kb-role-url-input" placeholder="https://gitee.com/xxx/raw/master/prompts.json（或 CSV 直链）" style="width:100%">
      <textarea id="kb-role-paste-ta" rows="4" style="width:100%;font-size:12px" placeholder="粘贴 JSON 数组 / CSV / 多行(名称|提示词, 多角色用 --- 分隔)"></textarea>
      <div class="kb-row"><button id="kb-role-import-go">执行导入</button><span id="kb-role-import-hint" style="font-size:12px;color:#64748b"></span></div>
    </div>
    <div class="kb-hint">启用后每次答题自动注入该提示词（答案优先、口径锁定官方文档、输出规整），减少跑题与废话。内置预设按考试方向筛选；网上看到的好提示词可直接粘贴为自定义。</div>
  </div>

  <div class="kb-card">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 6px 0"><h3 style="margin:0;flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔬 求解分析（实时）</h3><span id="kb-solve-timer" style="font-size:12px;color:#b45309;font-weight:normal;flex-shrink:0"></span><button id="kb-solverdump" style="padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0">🔍诊断</button><button id="kb-traceclear" style="padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0">清空</button></div>
    <div id="kb-trace-list" style="max-height:150px;overflow:auto;font-size:12px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:8px;line-height:1.5"></div>
    <div class="kb-hint">显示每次答题的：模式判定 → 知识库命中/注入 → 模型请求状态·耗时·重试。答题卡住时先看这里。</div>
  </div>

  <div class="kb-card">
    <h3>📜 运行日志 <button id="kb-logclear" style="float:right">清空日志</button></h3>
    <div id="kb-log"></div>
  </div>`;
  host.append(sec);

  const $ = id => sec.querySelector('#' + id);
  const logEl = $('kb-log');
  const log = (m, cls) => {
    const line = document.createElement('div');
    if (cls) line.className = cls;
    line.textContent = (cls === 'ok' ? '✅ ' : cls === 'err' ? '❌ ' : cls === 'warn' ? '⚠ ' : '') + m;
    logEl.append(line); logEl.scrollTop = 1e6;
  };
  const send = msg => chrome.runtime.sendMessage(msg);

  // --- v10: native UI sanitizer (bridge cards hidden, model-connection card read-only) ---
  function kbFindCard(words, maxLen) {
    let best=null, bestLen=Infinity;
    for (const el of document.querySelectorAll('div,section,article')) {
      const t=el.textContent||'';
      if (t.length>maxLen) continue;
      let hit=true;
      for (const w of words) if (t.indexOf(w)<0){hit=false;break;}
      if (hit && t.length<bestLen){best=el;bestLen=t.length;}
    }
    return best;
  }
  function kbHideCard(words, maxLen) {
    const el=kbFindCard(words, maxLen);
    if (el){el.style.display='none';return true;}
    return false;
  }
  function sanitizeNativeUI() {
    chrome.storage.local.get({ kbApiConfig: null }).then(s => {
      const c=s.kbApiConfig||{};
      if (!(c.apiKey && c.baseUrl && c.model)) return; // API 未就绪时保留原生 UI
      kbHideCard(['本地桥未连接','Codex CLI'], 600);
      kbHideCard(['本地桥连接需要恢复'], 600);
      kbHideCard(['无法连接本地','connectNative'], 800);
      kbHideCard(['设置本地桥'], 600);
      kbHideCard(['native-setup'], 900);
      const card=kbFindCard(['刷新连接','使用方式'], 800);
      if (card && card.dataset.kbDone !== '1') {
        card.dataset.kbDone='1';
        card.innerHTML='<div style="padding:10px;font-size:13px;color:#166534">✅ 模型已连接：'+c.model+
          '<br><span style="color:#64748b;font-size:12px">由下方「AI 模型设置（唯一入口）」统一配置；如需修改请到那里测试并保存</span></div>';
      }
    }).catch(()=>{});
  }
  if (!window.__kbSanitizeTimer) {
    sanitizeNativeUI();
    window.__kbSanitizeTimer=setInterval(sanitizeNativeUI, 2000);
  }

  const providerSel = $('kb-provider'), modelInput = $('kb-model'),
        listEl = $('kb-model-list'), baseUrlInput = $('kb-baseurl'),
        keyInput = $('kb-key'), keyLink = $('kb-keylink'),
        noticeEl = $('kb-notice'), hintEl = $('kb-keyhint'),
        profileSel = $('kb-profile'), customArea = $('kb-custom-area'),
        apiBadge = $('kb-apistatus'), kbBadge = $('kb-kbstatus'),
        statsEl = $('kb-kbstats'), listView = $('kb-list'),
        fsStatusEl = $('kb-fs-status');

  const ZH_ERR = {
    'no-useful-content': '页面为JS渲染/需登录，未取得正文（换源或改用文档上传）',
    'tab-load-timeout': '渲染超时(30s)',
    'rendered-too-short': '渲染内容过短',
    'HTTP 403': '站点拒绝抓取(403)', 'HTTP 404': '页面不存在(404)'
  };
  const zhErr = e => { const s = String(e || '');
    for (const k of Object.keys(ZH_ERR)) if (s.indexOf(k) >= 0) return ZH_ERR[k];
    return s; };
  const viaZh = v => String(v || '').replace('tab-render', '渲染抓取').replace('fetch-fallback', '静态回退');

  Object.entries(CATALOG).forEach(([id, c]) => {
    const o = document.createElement('option'); o.value = id; o.textContent = c.label; providerSel.append(o);
  });

  function fillProvider(pid) {
    const cat = CATALOG[pid]; if (!cat) return;
    listEl.innerHTML = '';
    (cat.models || []).forEach(m => { const o = document.createElement('option'); o.value = m.id; o.label = m.label; listEl.append(o); });
    if (cat.models && cat.models.length) modelInput.value = cat.defaultModel || '';
    baseUrlInput.value = cat.baseUrl || '';
    keyLink.href = cat.keyHelpUrl || '#';
    hintEl.textContent = cat.keyHint || '';
    const qk = $('kb-quick'); if (qk) qk.style.display = (pid === 'zhipu') ? 'block' : 'none';
    updateNotice();
  }
  sec.querySelectorAll('.kb-quick-model').forEach(b => {
    b.onclick = () => { modelInput.value = b.dataset.m; updateNotice(); const sb = [...sec.querySelectorAll('button')].find(x => /测试并保存/.test(x.textContent || '')); if (sb) { sb.click(); log('已自动选择并保存备选模型 ' + b.dataset.m, 'ok'); } else { log('已选择 ' + b.dataset.m + '，请手动点「测试并保存」', 'warn'); } };
  });

  function updateNotice() {
    const cat = CATALOG[providerSel.value]; if (!cat) return;
    const m = (cat.models || []).find(x => x.id === modelInput.value.trim());
    noticeEl.textContent = (m && m.notice) ? '⚠ ' + m.notice : '';
  }

  const st = await chrome.storage.local.get({ kbApiConfig: null });
  const saved = st.kbApiConfig;
  if (saved && CATALOG[saved.provider]) {
    providerSel.value = saved.provider; fillProvider(saved.provider);
    if (saved.model) modelInput.value = saved.model;
    if (saved.baseUrl) baseUrlInput.value = saved.baseUrl;
    if (saved.apiKey) keyInput.value = saved.apiKey;
    apiBadge.textContent = '已保存 · 未验证'; apiBadge.className = 'badge idle';
    log('已加载 API 配置: ' + saved.provider + ' / ' + (saved.model || ''));
  } else { providerSel.value = DEFAULT_PROVIDER; fillProvider(DEFAULT_PROVIDER); }

  providerSel.onchange = () => {
    fillProvider(providerSel.value);
    keyInput.value = '';
    apiBadge.textContent = '未验证'; apiBadge.className = 'badge idle';
    log('已切换服务商，请重新填写该服务商的 API Key', 'warn');
  };
  modelInput.oninput = updateNotice;
  $('kb-eye').onclick = () => { keyInput.type = keyInput.type === 'password' ? 'text' : 'password'; };
  keyLink.onclick = e => {
    e.preventDefault();
    const cat = CATALOG[providerSel.value];
    if (cat && cat.keyHelpUrl) { try { chrome.tabs.create({ url: cat.keyHelpUrl }); } catch (_) { window.open(cat.keyHelpUrl, '_blank'); } }
  };

  // merged: test + save in one action (single settings entry)
  let testing = false;
  $('kb-test-api').onclick = async () => {
    if (testing) return;
    testing = true; $('kb-test-api').disabled = true;
    apiBadge.textContent = '测试中…'; apiBadge.className = 'badge idle';
    try {
      const cfg = {
        provider: providerSel.value, model: modelInput.value.trim(),
        baseUrl: baseUrlInput.value.trim(), apiKey: keyInput.value.trim(),
        kbEnable: $('kb-enable').checked,
        profileId: profileSel.value === 'custom-new' ? '' : profileSel.value
      };
      if (!cfg.model) { apiBadge.textContent = '❌ 未填模型'; apiBadge.className = 'badge err'; return log('模型名不能为空', 'err'); }
      const r = await send({ type: 'kbTestApi', baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model });
      if (r && r.ok) {
        apiBadge.textContent = '✅ 已连接'; apiBadge.className = 'badge ok';
        log('连接成功' + (r.sample ? ': ' + r.sample : ''), 'ok');
        await send({ type: 'kbSaveApi', cfg });
        log('已保存并同步原生 apiConfig（顶部/学习台状态将随之刷新）', 'ok');
      } else {
        apiBadge.textContent = '❌ 失败'; apiBadge.className = 'badge err';
        let em = (r && r.error) || String(r);
        if ((r && r.status === 429) || /速率限制|访问量过大|rate.?limit/i.test(em))
          em += ' ｜ 免费档限流：稍候重试 / 换付费模型 / 降低频率';
        log('失败: ' + em, 'err');
      }
    } finally { testing = false; $('kb-test-api').disabled = false; }
  };

  $('kb-diag').onclick = async () => {
    log('--- 配置诊断：请把下面两行原样复制给开发者 ---', 'warn');
    const mask = v => (typeof v === 'string' && v.length > 8) ? v.slice(0, 4) + '***(' + v.length + ')' : v;
    const fmt = o => { try { return JSON.stringify(o, (k, v) => /key|token|secret/i.test(k) ? mask(v) : v); } catch (e) { return String(e); } };
    try { log('[sync] ' + fmt(await chrome.storage.sync.get(null))); } catch (e) { log('[sync] err ' + e.message, 'err'); }
    try { log('[local] ' + fmt(await chrome.storage.local.get(null))); } catch (e) { log('[local] err ' + e.message, 'err'); }
    log('--- 诊断结束 ---', 'warn');
  };

  async function loadCustomProfiles() {
    const { customProfiles = {} } = await chrome.storage.local.get('customProfiles');
    [...profileSel.options].forEach(o => { if (o.value.startsWith('custom-') && o.value !== 'custom-new') o.remove(); });
    Object.values(customProfiles).forEach(p => {
      const o = document.createElement('option'); o.value = p.id; o.textContent = '📌 ' + p.name; profileSel.append(o);
    });
    return customProfiles;
  }
  await loadCustomProfiles();

  profileSel.onchange = async () => {
    customArea.style.display = profileSel.value === 'custom-new' ? 'block' : 'none';
    await send({ type: 'kbSaveApi', cfg: { profileId: profileSel.value === 'custom-new' ? '' : profileSel.value } }); try { await chrome.storage.local.set({ kbExamDir: profileSel.value === 'custom-new' ? '' : profileSel.value }); } catch (_bdE1) {}
    refreshStats();
  };
  $('kb-csave').onclick = async () => {
    const name = $('kb-cname').value.trim(), kw = $('kb-ckw').value.trim();
    const urls = $('kb-curls').value.split('\n').map(s => s.trim()).filter(s => /^https?:\/\//.test(s));
    if (!name) return log('请填写方向名称', 'err');
    if (!kw && !urls.length) return log('关键词与网址至少填一项', 'err');
    const cps = await loadCustomProfiles();
    const ex = Object.values(cps).find(p => p.name === name);
    const id = ex ? ex.id : 'custom-' + Date.now();
    cps[id] = { id, name, keywords: kw ? kw.split(/[\s,，、]+/).filter(Boolean) : [], urls };
    await chrome.storage.local.set({ customProfiles: cps });
    await loadCustomProfiles();
    profileSel.value = id; customArea.style.display = 'none';
    await send({ type: 'kbSaveApi', cfg: { profileId: id } }); try { await chrome.storage.local.set({ kbExamDir: String(id || '') }); } catch (_bdE2) {}
    log('已保存方向「' + name + '」', 'ok');
    refreshStats();
  };

  async function refreshStats() {
    const pid = profileSel.value;
    if (pid === 'custom-new') { statsEl.textContent = '请先填写并保存自定义方向'; kbBadge.textContent = '未就绪'; kbBadge.className = 'badge idle'; return; }
    const r = await send({ type: 'kbStats', profileId: pid });
    if (r && !r.error) {
      statsEl.innerHTML = '📚 上传文档 <b>' + r.doc + '</b> 条 · 🌐 网络资料 <b>' + r.web + '</b> 条 · 🧩 抽取题目 <b>' + r.quiz + '</b> 条' +
        (r.lastAt ? '<br>最后更新：' + new Date(r.lastAt).toLocaleString() : '<br>（知识库为空，先拉取资料或上传文档）');
      const total = r.doc + r.web + r.quiz;
      kbBadge.textContent = total ? ('已就绪 · ' + total + ' 条') : '空';
      kbBadge.className = 'badge ' + (total ? 'ok' : 'idle');
    }
  }

  async function refreshFs() {
    try {
      const s = await KBFS.fsStatus();
      fsStatusEl.textContent = s.dir
        ? ('知识库目录：📁 ' + s.dir + (s.granted ? '（已授权）' : '（需重新授权：点击任意入库按钮时确认）'))
        : '知识库目录：未选择（数据暂存浏览器缓存，建议选择目录持久化）';
    } catch (e) { fsStatusEl.textContent = '知识库目录：状态读取失败'; }
  }

  $('kb-pickdir').onclick = async () => {
    try {
      const name = await KBFS.pickAndStoreDir();
      log('已选择知识库目录：' + name + '，后续入库数据将自动写入该目录', 'ok');
    } catch (e) {
      if (String(e && e.message).indexOf('browser-no-fsapi') >= 0) log('当前浏览器不支持目录选择，请使用 Chrome/Edge 最新版', 'err');
      else if (String(e).indexOf('aborted') < 0) log('选择目录失败: ' + (e && e.message || e), 'err');
    }
    refreshFs();
  };

  $('kb-rebuild').onclick = async () => {
    const pid = profileSel.value;
    if (pid === 'custom-new') return log('请先保存方向', 'err');
    try {
      const items = await KBFS.loadProfile(pid);
      if (!items.length) return log('目录中该方向暂无数据（quizduck-kb/' + pid + '/）', 'warn');
      await send({ type: 'kbCommit', items });
      log('已从本地目录重建缓存 ' + items.length + ' 条', 'ok');
      refreshStats();
    } catch (e) { log('重建失败: ' + (e && e.message || e), 'err'); }
  };

  async function persistToLocal(r, pid) {
    const s = await KBFS.fsStatus();
    if (!s.dir) { log('未选择本地目录：数据暂存浏览器缓存（建议点「📁 选择知识库目录」持久化）', 'warn'); return; }
    const groups = { quiz: [], doc: [], web: [] };
    
  const _ka = (x) => Array.isArray(x) ? x : (x && Array.isArray(x.items) ? x.items : (x && Array.isArray(x.list) ? x.list : []));
  if (r.fresh && !Array.isArray(r.fresh)) log('⚠ fresh 字段非数组: ' + (typeof r.fresh) + (typeof r.fresh === 'object' ? ' keys=' + Object.keys(r.fresh).join(',') : ' 值=' + String(r.fresh).slice(0,60)), 'warn');
  (_ka(r.pending)).forEach(i => groups[i.source === 'doc' ? 'doc' : 'web'].push(i));
    (_ka(r.fresh)).forEach(i => groups.doc.push(i));
    (_ka(r.quizItems)).forEach(i => groups.quiz.push(i));
    let any = false;
    for (const k of ['quiz', 'doc', 'web']) {
      if (!groups[k].length) continue;
      try {
        const res = await KBFS.appendNew(pid, k, groups[k]);
        if (res.reason === 'permission') { log('目录授权未确认：请重试一次并在弹窗中允许', 'warn'); return; }
        log('已写入本地目录 ' + k + '.jsonl +' + res.added + ' 条', res.added ? 'ok' : undefined);
        if (res.added) any = true;
      } catch (e) { log('写入目录失败(' + k + '): ' + (e && e.message || e), 'err'); }
    }
    if (!any && !groups.quiz.length && !groups.doc.length && !groups.web.length) log('无新增数据需要写入目录');
  }

  $('kb-view').onclick = async () => {
    const pid = profileSel.value;
    if (pid === 'custom-new') return log('请先保存方向', 'err');
    const r = await send({ type: 'kbList', profileId: pid, limit: 10 });
    if (r && r.error) return log('查询失败: ' + r.error, 'err');
    listView.innerHTML = '';
    if (!r.items || !r.items.length) { listView.innerHTML = '<div class="kb-item">（空）先「拉取网络资料入库」或「上传文档」。</div>'; return; }
    r.items.forEach(i => {
      const d = document.createElement('div'); d.className = 'kb-item';
      const tInfo = i.source === 'web' ? classifySource(i.src) : null;
      const tag = i.source === 'quiz' ? '🧩题目' : i.source === 'doc' ? '📚文档' : '🌐' + (tInfo ? tInfo.label : '网络');
      const body = i.source === 'quiz'
        ? '<b>' + String(i.text).slice(0, 60) + '</b><br>答案: ' + (i.answer || '(未抽取到)') + (i.options && i.options.length ? ' · 选项' + i.options.length + '个' : '')
        : String(i.text || '').slice(0, 80) + '…';
      d.innerHTML = '<span class="tag">' + tag + '</span>' + body + '<span class="del" data-hash="' + i.hash + '">删除</span>';
      listView.append(d);
    });
  };
  listView.onclick = async e => {
    const h = e.target.dataset && e.target.dataset.hash;
    if (!h) return;
    await send({ type: 'kbDelete', hash: h });
    log('已删除 1 条（缓存）；目录文件将在下次全量整理时对齐，或直接编辑 jsonl 删除该行', 'warn');
    $('kb-view').click();
  };

  chrome.storage.sync.get({ strength: 'ultra', kbEnable: true }, d => {
    const r = sec.querySelector('input[name=kb-strength][value="' + d.strength + '"]');
    if (r) r.checked = true;
    $('kb-enable').checked = d.kbEnable !== false;
    if (saved && saved.kbEnable !== undefined) $('kb-enable').checked = saved.kbEnable;
    if (saved && saved.kbIncludeTieba) $('kb-tieba').checked = true;
    if (saved && saved.profileId && [...profileSel.options].some(o => o.value === saved.profileId)) {
      profileSel.value = saved.profileId; customArea.style.display = 'none';
    }
  });
  sec.querySelectorAll('input[name=kb-strength]').forEach(r => {
    r.onchange = () => chrome.storage.sync.set({ strength: r.value });
  });
  $('kb-enable').onchange = e => send({ type: 'kbSaveApi', cfg: { kbEnable: e.target.checked } });
  $('kb-tieba').onchange = e => send({ type: 'kbSaveApi', cfg: { kbIncludeTieba: e.target.checked } });

  $('kb-init').onclick = async () => {
    const pid = profileSel.value;
    if (pid === 'custom-new') return log('请先填写并保存自定义方向', 'err');
    const btn = $('kb-init'); btn.disabled = true;
    const t0 = Date.now();
    log('拉取「' + (profileSel.selectedOptions[0] ? profileSel.selectedOptions[0].textContent : pid) + '」资料（真实渲染抓取，预计 1~4 分钟）…');
    try {
      const r = await send({ type: 'kbIngestProfile', profileId: pid, extractQuiz: $('kb-quiz-switch').checked });
      if (r && r.error) { log('失败: ' + r.error, 'err'); return; }
      (r.detail || []).forEach(d => {
        if (d.ok) log('✓ ' + d.url + '  ' + (d.ms / 1000).toFixed(1) + 's · ' + Math.round(d.bytes / 1024) + 'KB · ' + d.chunks + '块 · ' + viaZh(d.via), 'ok');
        else if (d.err === 'skip-login-page') log('－ ' + d.url + '  登录页，自动跳过');
        else log('✗ ' + d.url + '  ' + zhErr(d.err), 'err');
      });
      log('合计：抓取 ' + (r.fetched || 0) + ' 块 / 新增 ' + (r.fresh || 0) + ' 块 · 耗时 ' + ((r.elapsed || (Date.now() - t0)) / 1000).toFixed(1) + 's', 'ok');
      if (r.quizzes) log('AI 抽取题目 ' + (r.quizzes || 0) + ' 道', 'ok');
      if (r.failed && r.failed.length) log('部分源失败: ' + r.failed.join(' ; '), 'warn');
      await persistToLocal(r, pid);
      refreshStats();
    } finally { btn.disabled = false; }
  };
  $('kb-upload').onclick = () => $('kb-file').click();
  $('kb-file').onchange = async e => {
    const eq = $('kb-quiz-switch').checked;
    const pid = profileSel.value;
    if (pid === 'custom-new') return log('请先保存方向再上传', 'err');
    for (const f of e.target.files) {
      try {
        log('解析 ' + f.name + '…');
        const text = await extractText(f);
        const chunks = chunk(text);
        const r = await send({ type: 'kbDocIngest', profileId: pid, src: f.name, chunks, extractQuiz: eq });
        if (r && r.error) throw new Error(r.error);
        log(f.name + ' 入库 ' + (r.added || 0) + ' 块' + (r.quizzes ? '，抽题 ' + r.quizzes + ' 道' : ''), 'ok');
        await persistToLocal(r, pid);
      } catch (err) { log('失败 ' + f.name + ': ' + err.message, 'err'); }
    }
    e.target.value = '';
    refreshStats();
  };
  $('kb-clear').onclick = async () => {
    const pid = profileSel.value;
    if (pid === 'custom-new') return log('请先保存方向', 'err');
    await send({ type: 'kbClear', profileId: pid });
    log('已清空缓存', 'warn');
    try {
      const okFs = await KBFS.clearProfile(pid);
      if (okFs) log('已清空本地目录该方向的 jsonl 文件', 'warn');
    } catch (e) { log('目录清理失败: ' + (e && e.message || e), 'err'); }
    refreshStats(); listView.innerHTML = '';
  };
  $('kb-logclear').onclick = () => { logEl.innerHTML = ''; };

  async function refreshConn() {
    const { kbConnState } = await chrome.storage.local.get('kbConnState');
    const el = $('kb-conn');
    if (!kbConnState || !kbConnState.at) { el.textContent = '连接探测：尚未探测（保存配置或等待自动探测）'; return; }
    const ago = Math.round((Date.now() - kbConnState.at) / 60000);
    let t = '连接探测：' + (kbConnState.ok ? '✅ 正常' : '❌ 异常' + (kbConnState.err ? '（' + kbConnState.err.slice(0, 60) + '）' : '')) + ' · ' + (ago < 1 ? '刚刚' : ago + ' 分钟前');
    if (kbConnState.hasKey === false) t += ' ｜ ⚠ 原生会话密钥缺失（开始答题时会自动重注入）';
    if (!kbConnState.ok && /访问量过大|rate/i.test(kbConnState.err || '')) t += ' ｜ ⚠ 模型过载（免费档限流）：点上方免费备选模型切换';
    el.textContent = t;
  }
  $('kb-test-api').addEventListener('click', () => setTimeout(refreshConn, 1500));
  (async () => {
    const st = await chrome.storage.local.get({ kbApiConfig: null, kbConnState: null });
    const c = st.kbApiConfig;
    if (!(c && c.apiKey && c.baseUrl && c.model)) { refreshConn(); return; }
    const last = (st.kbConnState && st.kbConnState.at) || 0;
    if (Date.now() - last < 5 * 60 * 1000) {
      const s2 = st.kbConnState || {};
      if (s2.at) { apiBadge.textContent = s2.ok ? '✅ 已连接' : '❌ 连接异常'; apiBadge.className = 'badge ' + (s2.ok ? 'ok' : 'err'); }
      refreshConn(); return;
    }
    const r = await send({ type: 'kbProbe' });
    if (r && !r.skip) { apiBadge.textContent = r.ok ? '✅ 已连接' : '❌ 连接异常'; apiBadge.className = 'badge ' + (r.ok ? 'ok' : 'err'); }
    refreshConn();
  })();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const TRACE_META = { kb: ['📚', '#4338ca'], api: ['🤖', '#0f766e'], retry: ['🔁', '#b45309'], err: ['❌', '#b91c1c'], mode: ['⚙️', '#374151'], probe: ['📡', '#6d28d9'] };
  function renderTrace(list) {
    const el = $('kb-trace-list'); if (!el) return;
    const rows = (list || []).slice(-20).reverse();
    el.innerHTML = rows.length ? rows.map(e => {
      const m = TRACE_META[e.event] || ['•', '#475569'];
      return '<div style="padding:3px 0;border-bottom:1px dashed #e2e8f0"><b style="color:' + m[1] + '">' + m[0] + ' ' + new Date(e.at).toLocaleTimeString() + '</b><br>' + esc(e.msg) + '</div>';
    }).join('') : '<div style="color:#94a3b8">暂无记录：开始答题后此处实时显示分析过程</div>';
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.kbSolveTrace) renderTrace(ch.kbSolveTrace.newValue || []);
  });
  chrome.storage.local.get('kbSolveTrace').then(d => renderTrace(d.kbSolveTrace || [])).catch(() => {});
  const tc = $('kb-traceclear');
  if (tc) tc.onclick = async () => { await chrome.storage.local.set({ kbSolveTrace: [] }); renderTrace([]); };

  // ===== answer-role presets =====
  const roleSel = $('kb-role-sel'), roleTa = $('kb-role-ta'), roleStatus = $('kb-role-status');
  let kbRoles = {};
  async function loadRoles() {
    const d = await chrome.storage.local.get({ kbRoles: null });
    kbRoles = d.kbRoles || {};
    if (!Object.keys(kbRoles).length) {
      PRESET_ROLES.forEach(r => { kbRoles[r.id] = r; });
      await chrome.storage.local.set({ kbRoles });
    }
    roleSel.innerHTML = '';
    const off = document.createElement('option'); off.value = ''; off.textContent = '（关闭 · 不注入角色提示词）'; roleSel.append(off);
    Object.values(kbRoles).forEach(r => { const o = document.createElement('option'); o.value = r.id; o.textContent = r.name; roleSel.append(o); });
    const act = await chrome.storage.local.get('kbActiveRole');
    const a = act.kbActiveRole;
    if (a && a.prompt) { if (kbRoles[a.id]) roleSel.value = a.id; roleTa.value = a.prompt; roleStatus.textContent = '当前生效：' + a.name; }
    else roleStatus.textContent = '当前生效：未启用';
  }
  roleSel.onchange = () => { const r = kbRoles[roleSel.value]; roleTa.value = r ? r.prompt : ''; };
  $('kb-role-apply').onclick = async () => {
    const r = kbRoles[roleSel.value];
    if (!r && !roleTa.value.trim()) return log('请选择角色或填写提示词内容', 'err');
    const name = r ? r.name : ($( 'kb-role-name').value.trim() || '自定义角色');
    const id = r ? r.id : 'custom-' + Date.now();
    const active = { id, name, prompt: roleTa.value.trim() };
    if (!r) { kbRoles[id] = active; await chrome.storage.local.set({ kbRoles }); await loadRoles(); roleSel.value = id; }
    await chrome.storage.local.set({ kbActiveRole: active });
    roleStatus.textContent = '当前生效：' + name;
    log('答题角色已启用：' + name, 'ok');
  };
  $('kb-role-del').onclick = async () => {
    const id = roleSel.value;
    if (!String(id).startsWith('custom-')) return log('仅自定义角色可删除', 'warn');
    delete kbRoles[id];
    await chrome.storage.local.set({ kbRoles });
    await chrome.storage.local.remove('kbActiveRole');
    await loadRoles();
    log('已删除自定义角色并停用', 'warn');
  };

  // ===== v17 prompt library import =====
  const impArea = $('kb-role-import'), impGo = $('kb-role-import-go'),
        impUrl = $('kb-role-url-input'), impTa = $('kb-role-paste-ta'),
        impHint = $('kb-role-import-hint');
  let impMode = 'url';
  function kbSetImp(mode) {
    impMode = mode; impArea.style.display = 'block';
    impUrl.style.display = mode === 'url' ? 'block' : 'none';
    impTa.style.display = mode === 'paste' ? 'block' : 'none';
    impHint.textContent = mode === 'url' ? '填 JSON/CSV 直链后点「执行导入」（GitHub raw 国内可能需镜像，推荐 gitee）' : PACK_HINT;
  }
  $('kb-role-pack').onclick = async () => {
    let add = 0, upd = 0;
    PRESET_ROLES.forEach(r => { if (kbRoles[r.id]) { kbRoles[r.id].prompt = r.prompt; upd++; } else { kbRoles[r.id] = r; add++; } });
    await chrome.storage.local.set({ kbRoles }); await loadRoles();
    log('内置精选库已合并：新增 ' + add + '，更新 ' + upd, 'ok');
  };
  $('kb-role-url').onclick = () => kbSetImp('url');
  $('kb-role-paste').onclick = () => kbSetImp('paste');
  impGo.onclick = async () => {
    try {
      let text = '';
      if (impMode === 'url') {
        const u = impUrl.value.trim();
        if (!/^https?:\/\//.test(u)) return log('请填写 http(s) 链接', 'err');
        const r = await send({ type: 'kbFetchPack', url: u });
        if (r && r.error) return log('拉取失败: ' + r.error, 'err');
        text = r.text || '';
      } else text = impTa.value;
      const list = parsePackText(text);
      if (!list || !list.length) return log('未解析到角色，检查格式', 'err');
      let add = 0, upd = 0;
      list.forEach(r => {
        const id = 'pack-' + String(r.name).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').slice(0, 40);
        if (kbRoles[id]) upd++; else add++;
        kbRoles[id] = { id, name: r.name, prompt: r.prompt };
      });
      await chrome.storage.local.set({ kbRoles }); await loadRoles();
      log('导入完成：新增 ' + add + '，更新 ' + upd + '（' + (impMode === 'url' ? 'URL' : '粘贴') + '）', 'ok');
      impArea.style.display = 'none';
    } catch (e) { log('导入失败: ' + ((e && e.message) || e), 'err'); }
  };
  // ===== v18: live solve timer =====
  const timerEl = $('kb-solve-timer');
  function renderTimer(a) {
    if (!timerEl) return;
    if (!a || !a.at) { timerEl.textContent = ''; return; }
    const s = Math.round((Date.now() - a.at) / 1000);
    if (a.phase === 'request') timerEl.textContent = '⏱ 模型请求中 ' + s + 's' + (a.model ? ' · ' + a.model : '') + (s >= 60 ? '（高峰响应慢，可等待或停止）' : s >= 10 ? '（高峰可能 60~120s）' : '');
    else timerEl.textContent = '🧩 求解/落盘阶段 ' + s + 's（缓存·知识库直答时不发模型请求，非卡住）' + (s >= 60 ? ' ⚠ 点「🔍 诊断」' : '');
  }
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.kbSolveActive) renderTimer(ch.kbSolveActive.newValue); });
  chrome.storage.local.get('kbSolveActive').then(d => renderTimer(d.kbSolveActive)).catch(() => {});
  if (!window.__kbTimerInt) window.__kbTimerInt = setInterval(async () => {
    try { const d = await chrome.storage.local.get('kbSolveActive'); renderTimer(d.kbSolveActive); } catch (e) {}
  }, 1000);
  const dumpBtn = $('kb-solverdump');
  if (dumpBtn) dumpBtn.onclick = async () => {
    try {
      const txt = await (await fetch(chrome.runtime.getURL('lib/solver.js'))).text();
      const lines = txt.split('\n');
      log('=== 🔍 链路诊断：solver.js 共 ' + lines.length + ' 行 ===', 'warn');
      lines.map((l, i) => [i + 1, l]).filter(([i, l]) => /^\s*import|from\s+'/.test(l)).slice(0, 15).forEach(([i, l]) => log('imp ' + i + ': ' + l.trim().slice(0, 130)));
      lines.map((l, i) => [i + 1, l]).filter(([i, l]) => /prepareSolver|connectionMode|=== ?'api'|=== ?'local'|fetch\(|connectNative|apiSettings|api-client|model-runtime|solve|baseUrl|max_tokens/i.test(l)).slice(0, 45).forEach(([i, l]) => log(i + ': ' + l.trim().slice(0, 150)));
      try {
        const t2 = await (await fetch(chrome.runtime.getURL('lib/model-runtime.js'))).text();
        log('--- lib/model-runtime.js 前 8 行 ---', 'warn');
        t2.split('\n').slice(0, 8).forEach((l, i) => log('mr ' + (i + 1) + ': ' + l.slice(0, 130)));
      } catch (e4) { log('model-runtime.js 读取失败: ' + ((e4 && e4.message) || e4), 'err'); }
      try {
        const t3 = await (await fetch(chrome.runtime.getURL('lib/api-runtime.js'))).text();
        log('--- lib/api-runtime.js 全文前 60 行 ---', 'warn');
        t3.split('\n').slice(0, 60).forEach((l, i) => { if (l.trim()) log('ar ' + (i + 1) + ': ' + l.slice(0, 150)); });
      } catch (e5) { log('api-runtime.js 读取失败: ' + ((e5 && e5.message) || e5), 'err'); }
      try {
        const t4 = await (await fetch(chrome.runtime.getURL('lib/api-config.js'))).text();
        log('--- lib/api-config.js 关键行（connectionMode 实现！）---', 'warn');
        t4.split('\n').map((l, i) => [i + 1, l]).filter((p) => p[1].includes('connectionMode') || p[1].includes('validateApiConfig') || p[1].includes('export')).slice(0, 20).forEach((p) => log('ac ' + p[0] + ': ' + p[1].trim().slice(0, 150)));
      } catch (e6) { log('api-config.js 读取失败: ' + ((e6 && e6.message) || e6), 'err'); }
      try {
        const t5 = await (await fetch(chrome.runtime.getURL('lib/project-info.js'))).text();
        log('--- lib/project-info.js consent 相关行 ---', 'warn');
        t5.split('\n').map((l, i) => [i + 1, l]).filter((p) => p[1].includes('requireDataConsent') || p[1].includes('consent')).slice(0, 12).forEach((p) => log('ci ' + p[0] + ': ' + p[1].trim().slice(0, 150)));
      } catch (e7) { log('project-info.js 读取失败: ' + ((e7 && e7.message) || e7), 'err'); }
      try {
        const t8 = await (await fetch(chrome.runtime.getURL('lib/native.js'))).text();
        log('--- lib/native.js 关键行 ---', 'warn');
        t8.split('\n').map((l, i) => [i + 1, l]).filter((p) => ['connectNative','promise','reject','throw','port'].some((k) => p[1].includes(k))).slice(0, 25).forEach((p) => log('nv ' + p[0] + ': ' + p[1].trim().slice(0, 150)));
      } catch (e10) { log('native.js 读取失败: ' + ((e10 && e10.message) || e10), 'err'); }
      try {
        const t7 = await (await fetch(chrome.runtime.getURL('background.js'))).text();
        const bl = t7.split('\n');
        const bi = bl.findIndex((l) => l.includes('通过 API 求解'));
        if (bi >= 0) {
          log('--- background.js 求解调用段 ---', 'warn');
          bl.slice(Math.max(0, bi - 20), bi + 25).forEach((l, k) => { const n = Math.max(0, bi - 20) + k + 1; if (l.trim()) log('bg ' + n + ': ' + l.trim().slice(0, 140)); });
        }
      } catch (e9) { log('background.js 段读取失败: ' + ((e9 && e9.message) || e9), 'err'); }
      try {
        const bl2 = (await (await fetch(chrome.runtime.getURL('background.js'))).text()).split('\n');
        const rl2 = bl2.findIndex(l => l.includes('function requestAnswer') || (/requestAnswer\s*=/.test(l) && !l.includes('await')));
        if (rl2 >= 0) {
          log('--- background.js requestAnswer 函数体（45 行）---', 'warn');
          bl2.slice(rl2, rl2 + 45).forEach((l, k) => { if (l.trim()) log('ra ' + (rl2 + k + 1) + ': ' + l.slice(0, 150)); });
        } else log('requestAnswer 声明未找到（可能为箭头/别名定义）');
        bl2.map((l, i) => [i + 1, l]).filter(p => /FATAL_SOLVE_CODES|isFatalSolve|kbSafeIsFatal/.test(p[1])).slice(0, 15).forEach(p => log('fs ' + p[0] + ': ' + p[1].trim().slice(0, 150)));
      } catch (e11) { log('requestAnswer dump 失败: ' + ((e11 && e11.message) || e11), 'err'); }
      try {
        const t9 = await (await fetch(chrome.runtime.getURL('lib/project-info.js'))).text();
        log('--- lib/project-info.js 前 40 行（requireDataConsent 实现）---', 'warn');
        t9.split('\n').slice(0, 40).forEach((l, i) => { if (l.trim()) log('pi ' + (i + 1) + ': ' + l.slice(0, 150)); });
      } catch (e12) { log('project-info dump 失败: ' + ((e12 && e12.message) || e12), 'err'); }
      try {
        const t10 = await (await fetch(chrome.runtime.getURL('lib/solver.js'))).text();
        log('--- lib/solver.js 38-62 行（bank.jsonl 拉取函数）---', 'warn');
        t10.split('\n').slice(37, 62).forEach((l, i) => { if (l.trim()) log('bk ' + (i + 38) + ': ' + l.slice(0, 150)); });
      } catch (e13) { log('bank dump 失败: ' + ((e13 && e13.message) || e13), 'err'); }
      try {
        const rh = await (await fetch(chrome.runtime.getURL('api-runner.html'))).text();
        log('--- api-runner.html worker 相关行 ---', 'warn');
        rh.split('\n').map((l, i) => [i + 1, l]).filter((p) => /[Ww]orker|<script|src=|importScripts/.test(p[1])).slice(0, 12).forEach((p) => log('run ' + p[0] + ': ' + p[1].trim().slice(0, 150)));
        const wm = rh.match(/["']([^"']*worker[^"']*\.js)["']/i);
        if (wm) {
          log('worker 文件: ' + wm[1] + ' → 头部 12 行', 'warn');
          try {
            const wt = await (await fetch(chrome.runtime.getURL(wm[1]))).text();
            wt.split('\n').slice(0, 12).forEach((l, i) => { if (l.trim()) log('wk ' + (i + 1) + ': ' + l.slice(0, 150)); });
          } catch (eW2) { log('worker 文件读取失败（文件缺失则 Worker 必然启动失败）: ' + ((eW2 && eW2.message) || eW2), 'err'); }
        } else log('api-runner.html 未引用外部 worker js（可能内联）');
      } catch (eW) { log('api-runner dump 失败: ' + ((eW && eW.message) || eW), 'err'); }
      log('=== 🔍 诊断结束：请完整截图以上内容 ===', 'warn');
    } catch (e) { log('链路诊断失败: ' + ((e && e.message) || e), 'err'); }
  };
  await loadRoles();
  refreshFs();
  refreshStats();
  log('就绪。配置自动桥接原生状态；浏览器重启后自动恢复连接；每 30 分钟静默探测（8 token，不影响答题）。');
}

/* ===== v59: auto disk flush（自动落盘：目录jsonl为母本 + 检索缓存即时注入，无需按钮） ===== */
(function kbAutoFlush(){
  if (globalThis.__kbAutoFlush) return; globalThis.__kbAutoFlush = true;
  const tkp = (ev, m) => { try { import('./kb-trace.js').then(mm => mm.traceKb(ev, m)).catch(() => {}); } catch (e) {} };
  let chipBtn = null;
  function ensureChip(label) {
    const clr = document.querySelector('#kb-traceclear');
    if (!clr || !clr.parentElement) return;
    if (!chipBtn || !chipBtn.parentElement) {
      chipBtn = document.createElement('button');
      chipBtn.id = 'kb-flush-chip';
      chipBtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0;background:#fef3c7;border:1px solid #f59e0b;border-radius:6px';
      clr.parentElement.insertBefore(chipBtn, clr);
    }
    chipBtn.textContent = label;
    chipBtn.onclick = () => { try { flush(true); } catch (e) {} };
  }
    function kbAnsToText(ans, options) { return (String(ans || '').match(/[A-F]/g) || []).map(function (L) { const o = (options || []).find(function (x) { return x.key === L; }); return o ? o.text : ''; }).filter(Boolean).join('#'); }
function kbParseQOpts(q) { const s = String(q || ''); const re = /(?:^|\s)([A-F])\s*[:：.、．]\s*/g; const marks = []; let m; while ((m = re.exec(s))) marks.push({ key: m[1], at: m.index + m[0].length, markStart: m.index }); if (marks.length < 2) return null; const stem = s.slice(0, marks[0].markStart).replace(/\s+/g, ' ').trim(); const options = marks.map(function (mk, i) { return { key: mk.key, text: s.slice(mk.at, i + 1 < marks.length ? marks[i + 1].markStart : s.length).replace(/\s+/g, ' ').trim() }; }); if (!stem || stem.length < 8 || options.some(function (o) { return !o.text; })) return null; return { stem: stem, options: options }; }
  function kbHash(s) { let h = 5381; const str = String(s); for (let i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; } return 'kb-' + (h >>> 0).toString(16); }
  async function selfCheck() {
    try {
      const fsM = await import('./kb-fs.js');
      let _st0 = null; try { _st0 = await fsM.fsStatus(); } catch (e0) { _st0 = { err: String((e0 && e0.message) || e0) }; }
      const stg = await chrome.storage.local.get(null);
      const n = (o) => (o && typeof o === 'object') ? Object.keys(o).length : 0;
      const ca0 = stg.kbAnswerCache || {};
      const nv0 = Object.keys(ca0).filter((k) => ca0[k] && ca0[k].v).length;
      tkp('bank', '🩺 自检: 方向=' + String(stg.kbExamDir || '未设') + ' · 知识库目录=' + (_st0 && _st0.dir ? '✓已设' : '✗未设') + ' 权限=' + (_st0 && _st0.granted ? '✓' : '✗需点击授权') + (stg.kbExamDir ? '' : ' ←「不落盘」第一嫌疑：学习台先选考试方向'));
      tkp('bank', '🩺 自检: 题库' + n(stg.kbBankStore) + ' · 摘录' + n(stg.kbWsStore) + ' · 缓存' + n(ca0) + '(核验v1=' + nv0 + ') · ' + (_st0 && _st0.err ? 'fsStatus异常:' + _st0.err : 'fsStatus正常'));
      tkp('bank', '🩺 自检: storage键(' + Object.keys(stg).length + ')=' + Object.keys(stg).slice(0, 30).join(',') + (Object.keys(stg).length > 30 ? '…' : ''));
    } catch (eS) { tkp('bank', '🩺 自检异常: ' + String((eS && eS.message) || eS)); }
  }

  async function flush(gesture) {
    try {
      const fsM = await import('./kb-fs.js');
      const st = await fsM.fsStatus();
      if (!st || !st.dir) return;
      if (!st.granted) { if (!gesture) { if (!globalThis.__kbChipShown67) { globalThis.__kbChipShown67 = true; ensureChip('🔐 点击授权知识库目录并自动同步（本页仅提示一次；v68改后台同步后免点击）'); } return; } }
      const pid = String(((await chrome.storage.local.get({ kbExamDir: '' })).kbExamDir) || '').trim();
      if (!pid) { tkp('bank', '💾 自动落盘跳过：未选择考试方向（学习台「考试方向&知识库」下拉）'); return; }
      const storeM = await import('./kb-store.js');
      const bank = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {};
      const ws = ((await chrome.storage.local.get('kbWsStore')).kbWsStore) || {};
      const ca = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {};
      const quizItems = [], webItems = [];
      Object.keys(bank).forEach((k) => { const e = bank[k] || {}; const q = String(e.q || e.stem || e.text || '').trim(); const a = String(e.a || e.ans || e.answer || '').trim(); const _pq = kbParseQOpts(q); if (_pq) { quizItems.push({ _hk: _pq.stem, text: _pq.stem.slice(0, 200), answer: a.slice(0, 40), options: _pq.options, answerText: kbAnsToText(a, _pq.options), explain: '', src: 'quizduck-bank', at: 0 }); } else { quizItems.push({ _hk: q, text: q.slice(0, 200), answer: a.slice(0, 40), options: [], answerText: '', explain: '', src: 'quizduck-bank-legacy', at: 0 }); } });
      Object.keys(ca).forEach((k) => { const e = ca[k] || {}; if (!e || !e.v) return; const q = String(e.stem || '').trim(); const a = Array.isArray(e.letters) ? e.letters.join('') : String(e.letters || '').replace(/[^A-F]/g, ''); if (q.length >= 8 && a) { const _op = Array.isArray(e.opts) ? e.opts.map(function (t, i) { return { key: String.fromCharCode(65 + i), text: String(t || '') }; }).filter(function (o) { return o.text; }) : []; quizItems.push({ _hk: q, text: q.slice(0, 200), answer: a, options: _op, answerText: kbAnsToText(a, _op), explain: '', src: 'quizduck-verified', at: e.at || 0 }); } });
      Object.keys(ws).forEach((k) => { const e = ws[k] || {}; const c = String(e.c || '').trim(); if (c.length >= 30) webItems.push({ _hk: c, text: c.slice(0, 3000), src: String(e.s || 'quizduck-ws').slice(0, 120), at: e.at || 0 }); });
      const _nv0 = Object.keys(ca).filter(function (k2) { return ca[k2] && ca[k2].v; }).length;
      tkp('bank', '💾 flush: 方向=' + (pid || '未设') + ' · 权限=' + (st.granted ? '✓' : '需授权') + ' → 待同步 题库' + (quizItems.length - _nv0) + '+已核验' + _nv0 + '+摘录' + webItems.length + ' 条');
      if (!quizItems.length && !webItems.length) { tkp('bank', '💾 flush: 三库全空——先导入题库/答题沉淀'); return; }
      for (const it of quizItems) it.hash = kbHash(pid + '|quiz|' + it._hk);
      for (const it of webItems) it.hash = kbHash(pid + '|web|' + it._hk);
      const qRows = quizItems.map((it) => ({ hash: it.hash, text: it.text, options: it.options || [], answer: it.answer, answerText: it.answerText || '', explain: it.explain, src: it.src, at: it.at }));
      const wRows = webItems.map((it) => ({ hash: it.hash, text: it.text, src: it.src, at: it.at }));
      try { await storeM.put(qRows.map((r) => Object.assign({ profileId: pid, source: 'quiz' }, r)).concat(wRows.map((r) => Object.assign({ profileId: pid, source: 'web' }, r)))); } catch (_pE0) { tkp('bank', '💾 检索缓存注入失败（不阻塞磁盘写入，下轮核对put签名）: ' + String((_pE0 && _pE0.message) || _pE0)); }
      try { const disk = await fsM.loadProfile(pid); if (disk && disk.length) { await storeM.put(disk); const _qD = disk.filter(function (r0) { return r0 && r0.text && r0.answer; }); const _sig = _qD.length + ':' + _qD.map(function (r0) { return String(r0.hash || ''); }).join('').length + ':' + _qD.length; const _cur = ((await chrome.storage.local.get({ kbBankDiskSig: '' })).kbBankDiskSig) || ''; if (_qD.length && _sig !== _cur) { const _bank2 = ((await chrome.storage.local.get('kbBankStore')).kbBankStore) || {}; _qD.forEach(function (r0) { _bank2['dk-' + String(r0.hash || kbHash(pid + '|quiz|' + r0.text))] = { q: r0.text, a: r0.answer, answerText: r0.answerText || '', options: Array.isArray(r0.options) ? r0.options : [], v: r0.answerText ? 1 : 0, at: r0.at || 0, src: r0.src || 'quizduck-bank' }; }); await chrome.storage.local.set({ kbBankStore: _bank2, kbBankDiskSig: _sig }); tkp('bank', '🏦 磁盘母本进店: ' + _qD.length + ' 条干净行（纯题干+options+answerText）→ 题库扫描/直答数据源升级'); } } } catch (eLD) {}
      const r1 = await fsM.appendNew(pid, 'quiz', qRows);
      const r2 = await fsM.appendNew(pid, 'web', wRows);
      const reason = (r1 && r1.reason) || (r2 && r2.reason);
      if (reason === 'permission') { if (!gesture) { if (!globalThis.__kbChipShown67) { globalThis.__kbChipShown67 = true; ensureChip('🔐 点击授权知识库目录并自动同步（本页仅提示一次）'); } } return; }
      if (reason === 'no-dir') { tkp('bank', '💾 自动落盘跳过：知识库目录未设置（学习台选择目录后自动开始）'); return; }
      const added = ((r1 && r1.added) || 0) + ((r2 && r2.added) || 0);
      tkp('bank', '💾 自动落盘: ' + (added ? '新增 ' + added + ' 条 → ' : '已同步（0新增）→ ') + st.dir + '/quizduck-kb/' + pid + '/{quiz,web}.jsonl（已注入检索缓存：题库走最高可信权重，两条求解管线均可命中）');
      if (chipBtn) { try { chipBtn.remove(); } catch (e2) {} chipBtn = null; }
    } catch (e) { tkp('bank', '💾 自动落盘异常: ' + String((e && e.message) || e)); }
  }
  setTimeout(() => { try { selfCheck(); } catch (e) {} }, 1500);
  setTimeout(() => { try { flush(false); } catch (e) {} }, 5000);
  setInterval(() => { try { flush(false); } catch (e) {} }, 45000);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.kbBankStore || ch.kbWsStore || ch.kbAnswerCache)) setTimeout(() => { try { flush(false); } catch (e) {} }, 2000); }); } catch (e) {}
})();

/* ===== v35: auto-follow watchdog v4（状态机：错误即恢复、答完翻页、绝不跳题） ===== */
(function kbAutoFollow(){
  if (globalThis.__kbAutoFollow) return; globalThis.__kbAutoFollow = true;
  const tkp = (ev, m) => { try { import('./kb-trace.js').then(mm => mm.traceKb(ev, m)).catch(() => {}); } catch (e) {} };
  let restarts = 0, lastAction = 0, pendingExpect = 0, lastStem = '', lastNextForFill = 0, suppressAuto = false, suppressAt = 0, lastStallLog = 0, navInFlight = false, lastProbeForFill = 0, lastProbeForSolve = 0, restartsNoSolve = 0, lastRestartAt = 0;
  const CAP = 60;
  const norm = (s) => String(s || '').replace(/\s+/g, '').slice(0, 14);
  const overlap = (a, b) => !!a && !!b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0);
  const ui = () => {
    const clr = document.querySelector('#kb-traceclear');
    if (!clr || !clr.parentElement) return null;
    let chk = document.querySelector('#kb-autofollow-chk');
    if (!chk) {
      const lab = document.createElement('label');
      lab.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:12px;flex-shrink:0;margin-right:6px';
      lab.innerHTML = '<input type="checkbox" id="kb-autofollow-chk"> 自动翻题';
      clr.parentElement.insertBefore(lab, clr);
      chk = document.querySelector('#kb-autofollow-chk');
      chrome.storage.local.get({ kbAutoFollow: true }).then(d => { chk.checked = d.kbAutoFollow !== false; });
      chk.addEventListener('change', e => { chrome.storage.local.set({ kbAutoFollow: e.target.checked }); if (e.target.checked) { restarts = 0; pendingExpect = 0; suppressAuto = false; restartsNoSolve = 0; } });
    }
    let vinp = document.querySelector('#kb-verify-model');
    if (!vinp) {
      vinp = document.createElement('input');
      vinp.id = 'kb-verify-model';
      vinp.placeholder = '校验模型(可选)';
      vinp.title = '留空=不校验；格式: 模型名 或 模型名@baseUrl 或 模型名@baseUrl#独立Key；不一致时自动仲裁复核';
      if (vinp.value) tkp('nav', '🔬 校验模型=[' + vinp.value + '] 已启用（确认其免费且更强，否则清空省时省钱）');
      vinp.style.cssText = 'width:130px;font-size:12px;padding:2px 6px;border:1px solid #d1d5db;border-radius:6px;flex-shrink:0';
      clr.parentElement.insertBefore(vinp, clr);
      chrome.storage.local.get({ kbVerifyModel: '' }).then(dv => { vinp.value = dv.kbVerifyModel || ''; });
      vinp.addEventListener('change', () => { chrome.storage.local.set({ kbVerifyModel: vinp.value.trim() }); });
    }
    let wslab = document.querySelector('#kb-ws-lab');
    if (!wslab) {
      wslab = document.createElement('label');
      wslab.id = 'kb-ws-lab';
      wslab.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:12px;flex-shrink:0;margin-right:6px';
      wslab.innerHTML = '<input type="checkbox" id="kb-ws-chk"> 联网搜题';
      clr.parentElement.insertBefore(wslab, clr);
      const _w = wslab.querySelector('input');
      chrome.storage.local.get({ kbWebSearch: true }).then(dv => { _w.checked = dv.kbWebSearch !== false; });
      _w.addEventListener('change', async (e2) => {
        chrome.storage.local.set({ kbWebSearch: e2.target.checked });
        if (e2.target.checked) {
          let okp = false;
          try { okp = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] }); } catch (e3) { okp = false; }
          tkp('nav', okp ? '🌐 联网搜题已启用（全网抓取权限已授权）' : '🌐 已启用但未授权全网访问——搜题可能失败（勾掉再勾上可重试授权）');
        } else tkp('nav', '🌐 联网搜题已关闭');
      });
    }
    let wslab2 = document.querySelector('#kb-wstool-lab');
    if (!wslab2) {
      wslab2 = document.createElement('label');
      wslab2.id = 'kb-wstool-lab';
      wslab2.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:12px;flex-shrink:0;margin-right:6px';
      wslab2.innerHTML = '<input type="checkbox" id="kb-wstool-chk"> 模型联网(付费)';
      wslab2.title = '智谱官方 web_search 工具：服务端自动搜索并融入回答（网页版同款能力），约0.01元/次；若主模型不支持将自动降级为普通请求';
      clr.parentElement.insertBefore(wslab2, clr);
      const _w2 = wslab2.querySelector('input');
      chrome.storage.local.get({ kbWebSearchTool: false }).then(dv => { _w2.checked = !!dv.kbWebSearchTool; });
      _w2.addEventListener('change', (e2) => { chrome.storage.local.set({ kbWebSearchTool: e2.target.checked }); tkp('nav', e2.target.checked ? '🌐 模型内置联网检索已启用（官方 web_search 工具·约0.01元/次）' : '🌐 模型内置联网检索已关闭'); });
    }
    let evbtn = document.querySelector('#kb-ev-btn');
    if (!evbtn) {
      evbtn = document.createElement('button');
      evbtn.id = 'kb-ev-btn';
      evbtn.textContent = '证据导出';
      evbtn.title = '导出题库/缓存/联网沉淀条目数与样例——校准检索质量用';
      evbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      evbtn.onclick = () => { try { chrome.runtime.sendMessage({ type: 'kbEvidenceDump' }, (r) => { void chrome.runtime.lastError; try { import('./kb-trace.js').then((mm) => { if (r && r.ok) { const bs = (r.bank.sample || []).map((x) => String(x.q).slice(0, 16) + '→' + x.a).join(' ; '); const cs = (r.cache.sample || []).map((x) => x.k + '→' + x.l + (x.v ? '(v1)' : '(v0)')).join(' ; '); mm.traceKb('bank', '🧾 题库' + r.bank.n + '条 [' + bs + ']'); mm.traceKb('bank', '🧾 缓存' + r.cache.n + '条(核验v1=' + r.cache.v1 + ') [' + cs + ']'); mm.traceKb('bank', '🧾 联网沉淀' + r.ws.n + '条'); } else mm.traceKb('bank', '🧾 证据导出失败: ' + ((r && r.error) || '无响应')); }).catch(() => {}); } catch (e7) {} }); } catch (e8) {} };
      if (!evbtn.__dk68) { evbtn.__dk68 = true; evbtn.addEventListener('click', async () => { try { const d = await chrome.storage.local.get(null); const ev = { at: new Date().toISOString(), ledgers: {} }; Object.keys(d).filter((k) => /^kb/i.test(k)).forEach((k) => { const v = d[k]; if (v && typeof v === 'object') { const n = Array.isArray(v) ? v.length : Object.keys(v).length; ev.ledgers[k] = { count: n, sample: Array.isArray(v) ? v.slice(0, 2) : Object.entries(v).slice(0, 2) }; } else ev.ledgers[k] = v; }); const blob = new Blob([JSON.stringify(ev, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'quizduck-evidence-' + Date.now() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); } catch (_eD) {} }); }
const logcpy = document.createElement('button'); logcpy.textContent = '📋复制日志'; logcpy.title = '复制全部历史trace日志（含面板未渲染的早期条目）——定位问题专用'; logcpy.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0'; logcpy.onclick = async () => { try { let src2 = null; try { const mm2 = await import('./kb-trace.js'); for (const k2 of ['__kbTraceAll','traceAll','log','entries','buffer']) { if (mm2 && Array.isArray(mm2[k2]) && mm2[k2].length) { src2 = mm2[k2]; break; } } } catch (_iE) {} if (!src2 && Array.isArray(globalThis.__kbLogList) && globalThis.__kbLogList.length) src2 = globalThis.__kbLogList; const rows2 = (src2 || []).map((e2) => '[' + new Date(e2.at || e2.t || Date.now()).toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + String(e2.msg || e2.text || '')); if (!rows2.length) rows2.push('(缓冲区尚未捕获——等任意新日志产生后再点一次)'); const txt3 = '=== trace导出 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' · 缓冲区共' + rows2.length + '条（上限5000·滚动覆盖·build=v100） ===\n' + rows2.join('\n'); let ok2 = false; try { await navigator.clipboard.writeText(txt3); ok2 = true; } catch (_cE1) { try { const ta2 = document.createElement('textarea'); ta2.value = txt3; ta2.style.position = 'fixed'; ta2.style.opacity = '0'; document.body.appendChild(ta2); ta2.select(); ok2 = document.execCommand('copy'); ta2.remove(); } catch (_cE2) {} } logcpy.textContent = ok2 ? ('✓已复制' + rows2.length + '条') : '✗复制失败'; setTimeout(() => { logcpy.textContent = '📋复制日志'; }, 2500); } catch (_eC0) {} };
clr.parentElement.insertBefore(logcpy, clr);
clr.parentElement.insertBefore(evbtn, clr);
    }
    let bdlab = document.querySelector('#kb-bd-lab');
    if (!bdlab) {
      bdlab = document.createElement('label');
      bdlab.id = 'kb-bd-lab';
      bdlab.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:12px;flex-shrink:0;margin-right:6px';
      bdlab.innerHTML = '<input type="checkbox" id="kb-bd-chk"> 题库直答';
      bdlab.title = '题库精确命中(双向包含度≥85%)时跳过模型直填——题库须来自本平台报告页(issedu365)，此时题库答案=平台判分依据；默认关，先看「题库直答候选」日志校准';
      clr.parentElement.insertBefore(bdlab, clr);
      const _b1 = bdlab.querySelector('input');
      chrome.storage.local.get({ kbBankDirectOn: false }).then(function (dv) { _b1.checked = !!dv.kbBankDirectOn; });
      _b1.addEventListener('change', function (e3) { chrome.storage.local.set({ kbBankDirectOn: e3.target.checked }); try { tkp('nav', e3.target.checked ? '🏦 题库直答已启用' : '🏦 题库直答已关闭'); } catch (_tp0) {} });
    }
    let dirsel = document.querySelector('#kb-dir-sel');
    if (!dirsel) {
      dirsel = document.createElement('select');
      dirsel.id = 'kb-dir-sel';
      dirsel.title = '考试方向：题库/联网沉淀按方向归类与过滤；导入题库前先选好方向';
      dirsel.style.cssText = 'padding:2px 4px;font-size:12px;flex-shrink:0;margin-right:6px;max-width:110px';
      [['','全局'],['aliyun','阿里云'],['huawei','华为'],['tencent','腾讯云'],['aws','AWS'],['other','其他']].forEach(function (o) { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; dirsel.appendChild(op); });
      chrome.storage.local.get({ kbExamDir: '' }).then(function (dv) { dirsel.value = String(dv.kbExamDir || ''); }).catch(function () {});
      dirsel.addEventListener('change', function () { const d0 = String(dirsel.value || ''); try { chrome.runtime.sendMessage({ type: 'kbSetDir', dir: d0 }, function () { void chrome.runtime.lastError; }); } catch (eD0) {} try { tkp('nav', '🧭 考试方向: ' + (d0 || '全局') + '（导入按此归类，扫描按此过滤）'); } catch (eD1) {} });
      clr.parentElement.insertBefore(dirsel, clr); dirsel.style.display = 'none';
    }
    let bkbtn = document.querySelector('#kb-bk-btn');
    if (!bkbtn) {
      bkbtn = document.createElement('button');
      bkbtn.id = 'kb-bk-btn';
      bkbtn.textContent = '题库备份';
      bkbtn.title = '导出题库为JSON文件防丢失；恢复=「粘贴导入」该文件内容';
      bkbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      bkbtn.onclick = function () { try { chrome.runtime.sendMessage({ type: 'kbBankExport' }, function (r) { void chrome.runtime.lastError; if (r && r.ok) { try { const payload = JSON.stringify({ exportedAt: new Date().toISOString(), rows: r.rows }); const blob = new Blob([payload], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a0 = document.createElement('a'); a0.href = url; a0.download = 'quizduck-bank-' + r.n + '.json'; document.body.appendChild(a0); a0.click(); a0.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000); tkp('bank', '📦 题库备份已下载: ' + r.n + ' 条（浏览器清除数据后用「粘贴导入」恢复此文件内容）'); } catch (eB0) { try { tkp('bank', '📦 备份下载失败: ' + eB0.message); } catch (eB2) {} } } else { try { tkp('bank', '📦 备份失败: ' + ((r && r.error) || '无响应')); } catch (eB3) {} } }); } catch (eB1) {} };
      clr.parentElement.insertBefore(bkbtn, clr);
    }
    let dsbtn = document.querySelector('#kb-ds-btn');
    if (!dsbtn) {
      dsbtn = document.createElement('button');
      dsbtn.id = 'kb-ds-btn';
      dsbtn.textContent = '落盘→磁盘';
      dsbtn.title = '题库+摘录归纳为各方向 md 写入本地磁盘（首次用需先跑 node fix-v57.js 安装 host）';
      dsbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      dsbtn.style.display = 'none';
      clr.parentElement.insertBefore(dsbtn, clr);
    }
    let dlbtn = document.querySelector('#kb-dl-btn');
    if (!dlbtn) {
      dlbtn = document.createElement('button');
      dlbtn.id = 'kb-dl-btn';
      dlbtn.textContent = '磁盘→装载';
      dlbtn.title = '从磁盘 md 读取知识库覆盖合并到运行缓存（磁盘为母本，支持手工编辑 md 后装载）';
      dlbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      dlbtn.style.display = 'none';
      clr.parentElement.insertBefore(dlbtn, clr);
    }
    let dombtn = document.querySelector('#kb-dom-btn');
    if (!dombtn) {
      dombtn = document.createElement('button');
      dombtn.id = 'kb-dom-btn';
      dombtn.textContent = 'DOM侦察';
      dombtn.title = '只读侦察当前题目的选项DOM结构（input/aria/自定义控件）——修复读回与点击的证据';
      dombtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      dombtn.onclick = function () {
        try {
          import('./kb-trace.js').then(function (mm) {
            try {
              let inp = 0, chk = 0, aria = 0, ariaOn = 0;
              document.querySelectorAll('input[type=checkbox],input[type=radio]').forEach(function (i0) { inp++; if (i0.checked) chk++; });
              document.querySelectorAll('[aria-checked]').forEach(function (a0) { aria++; if (String(a0.getAttribute('aria-checked')) === 'true') ariaOn++; });
              mm.traceKb('fill', '🔎 DOM侦察: input=' + inp + '(勾选' + chk + ') · aria-checked=' + aria + '(on=' + ariaOn + ')');
              const seen = [], els = [];
              document.querySelectorAll('label,li,div,span').forEach(function (n0) {
                if (els.length >= 5) return;
                const t0 = String(n0.textContent || '').trim();
                if (/^[A-F][:：]/.test(t0) && t0.length < 100) {
                  const anc = n0.closest('label') || n0.closest('li') || n0.parentElement;
                  if (anc && seen.indexOf(anc) < 0) { seen.push(anc); els.push(anc); }
                }
              });
              els.forEach(function (e0, k0) { mm.traceKb('fill', '🔎 样例' + (k0 + 1) + ': ' + String(e0.outerHTML || '').replace(/\s+/g, ' ').slice(0, 260)); });
              if (!els.length) mm.traceKb('fill', '🔎 DOM侦察: 未找到 [A-F]: 形态选项——把trace截图发回');
            } catch (eR0) { mm.traceKb('fill', '🔎 DOM侦察失败: ' + String((eR0 && eR0.message) || eR0)); }
          }).catch(function () {});
        } catch (eR1) {}
      };
      clr.parentElement.insertBefore(dombtn, clr);
    }
    let sylbtn87 = document.querySelector('#kb-syl-btn');
if (!sylbtn87) {
  sylbtn87 = document.createElement('button');
  sylbtn87.id = 'kb-syl-btn';
  sylbtn87.textContent = '📜大纲爬取';
  sylbtn87.title = '认证大纲URL(如 developer.huawei.com/consumer/cn/training/course/…) → AI提取知识点与题型 → 定向网搜相关题入库（官网>CSDN>博客分层，全v0候选；被成绩页导入命中时G1升级v1）';
  sylbtn87.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
  sylbtn87.onclick = async function () {
    try {
      const _mode96 = window.confirm('大纲爬取模式：【确定】= 抓取当前页面（推荐——请先打开大纲/课程页，直采渲染DOM，免疫SPA与登录态） / 【取消】= 粘贴URL直接fetch（仅静态页有效）');
      try { import('./kb-trace.js').then(function (m96) { try { m96.traceKb('syl', '📜 按钮点击: 模式=' + (_mode96 ? '当前页' : 'URL')); } catch (e96a) {} }).catch(function () {}); } catch (e96b) {}
      let u87 = null, _pgT96 = '';
      if (_mode96) {
        const rCur98 = await new Promise(function (rc98) { try { chrome.runtime.sendMessage({ type: 'kbSyllabusRunCurrent' }, function (x98) { const _le98 = chrome.runtime.lastError; rc98(x98 || { ok: false, msg: _le98 ? ('后台无响应: ' + _le98.message) : '后台无响应' }); }); } catch (e98c) { rc98({ ok: false, msg: String(e98c) }); } });
        try { import('./kb-trace.js').then(function (mm98) { try { mm98.traceKb('syl', rCur98 && rCur98.ok ? ('📜 大纲完成: 知识点' + (rCur98.points || 0) + ' · 爬页' + (rCur98.pages || 0) + ' · 新增题' + (rCur98.added || 0)) : ('📜 大纲失败: ' + ((rCur98 && rCur98.msg) || '无响应'))); } catch (eT98c) {} }).catch(function () {}); } catch (eT98d) {}
        return;
      } else {
(function showUrlRow98() { try { let row = document.querySelector('#kb-syl-url-row'); if (row) { try { row.querySelector('#kb-syl-url-in').focus(); } catch (e98f) {} return; } row = document.createElement('div'); row.id = 'kb-syl-url-row'; row.style.cssText = 'display:flex;gap:4px;margin-top:4px;flex-wrap:wrap'; row.innerHTML = '<input id="kb-syl-url-in" placeholder="http(s):// 开头的课程详情页URL" style="flex:1;min-width:150px;padding:3px 6px;font-size:12px;border:1px solid #bbb;border-radius:4px"><button id="kb-syl-go" style="padding:2px 8px;font-size:12px">开始抓取</button><button id="kb-syl-no" style="padding:2px 8px;font-size:12px">取消</button>'; const _par98 = sylbtn87 && sylbtn87.parentElement; if (!_par98) { throw new Error('大纲按钮无父容器——面板DOM结构异常'); } _par98.insertBefore(row, sylbtn87.nextSibling); row.querySelector('#kb-syl-no').onclick = function () { try { row.remove(); } catch (e98n) {} }; row.querySelector('#kb-syl-go').onclick = async function () { const v98 = String(row.querySelector('#kb-syl-url-in').value || '').trim(); if (!/^https?:\/\//i.test(v98)) { try { import('./kb-trace.js').then(function (m98) { try { m98.traceKb('syl', '📜 URL无效: 需 http(s):// 开头——「' + v98.slice(0, 60) + '」'); } catch (e98i) {} }).catch(function () {}); } catch (e98j) {} return; } try { row.remove(); } catch (e98r) {} sylbtn87.disabled = true; sylbtn87.textContent = '⏳爬取中…'; try { const rr98 = await new Promise(function (res98) { try { chrome.runtime.sendMessage({ type: 'kbSyllabusRun', url: v98, text: '' }, function (x98) { const _le98 = chrome.runtime.lastError; res98(x98 || { ok: false, msg: _le98 ? ('后台无响应: ' + _le98.message) : '后台无响应' }); }); } catch (eS98) { res98({ ok: false, msg: String(eS98) }); } }); try { import('./kb-trace.js').then(function (mm98) { try { mm98.traceKb('syl', rr98 && rr98.ok ? ('📜 大纲完成: 知识点' + (rr98.points || 0) + ' · 爬页' + (rr98.pages || 0) + ' · 新增题' + (rr98.added || 0)) : ('📜 大纲失败: ' + ((rr98 && rr98.msg) || '无响应'))); } catch (eT98) {} }).catch(function () {}); } catch (eT98b) {} } finally { sylbtn87.disabled = false; sylbtn87.textContent = '📜大纲爬取'; } }; try { import('./kb-trace.js').then(function (m98) { try { m98.traceKb('syl', '📜 URL输入框已显示——粘贴URL后点【开始抓取】（后台将自动开标签渲染抓取，SPA免疫）'); } catch (e98t) {} }).catch(function () {}); } catch (e98u) {} } catch (rowE98) { try { import('./kb-trace.js').then(function (m98) { try { m98.traceKb('syl', '📜 URL输入框渲染失败: ' + String((rowE98 && rowE98.message) || rowE98) + '——请改用【当前页模式】'); } catch (e98v) {} }).catch(function () {}); } catch (e98w) {} } })();
        return;
        u87 = String(u87).trim();
      }
      sylbtn87.disabled = true; sylbtn87.textContent = '⏳爬取中…';
const r87 = await new Promise(function (res87) { try { chrome.runtime.sendMessage({ type: 'kbSyllabusRun', url: String(u87).trim(), text: _pgT96 || '' }, function (rr87) { const _le88 = chrome.runtime.lastError; res87(rr87 || { ok: false, msg: _le88 ? ('后台无响应: ' + _le88.message) : '后台无响应（bg监听未注册/SW休眠——v88已顶部注册，请重试一次）' }); }); } catch (eS88) { res87({ ok: false, msg: String(eS88) }); } });
      import('./kb-trace.js').then(function (mm87) { try { mm87.traceKb('syl', r87 && r87.ok ? ('📜 大纲完成: 知识点' + (r87.points || 0) + ' · 爬页' + (r87.pages || 0) + ' · 新增题' + (r87.added || 0) + (r87.meta && r87.meta.questionTypes ? ' · 题型=' + r87.meta.questionTypes : '')) : ('📜 大纲失败: ' + ((r87 && r87.msg) || '无响应'))); } catch (eT87) {} }).catch(function () {});
    } finally { sylbtn87.disabled = false; sylbtn87.textContent = '📜大纲爬取'; }
  };
  clr.parentElement.insertBefore(sylbtn87, clr);
}
let sbtn = document.querySelector('#kb-sheet-btn');
    if (!sbtn) {
      sbtn = document.createElement('button');
      sbtn.id = 'kb-sheet-btn';
      sbtn.textContent = '题卡';
      sbtn.title = '侦察考试页答题卡 DOM（只读不点击）— 整卷批量采集的地基';
      sbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      sbtn.onclick = () => { try { chrome.runtime.sendMessage({ type: 'kbProbeSheet' }, (r) => { void chrome.runtime.lastError; }); } catch (e2) {} };
    let bbtn = document.querySelector('#kb-bank-btn');
    if (!bbtn) {
      bbtn = document.createElement('button');
      bbtn.id = 'kb-bank-btn';
      bbtn.textContent = '题库导入';
      bbtn.title = '错题集/题库沉淀：输入 URL 或直接粘贴题目文本（格式：题干…答案：X）；需登录的页面请先在浏览器打开它再导入（复用登录态抓取）；答题时自动按相似度注入';
      bbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      bbtn.onclick = async () => {
        try {
          const u = prompt('题库导入:① 先在浏览器打开错题集/报告页 ② 粘贴该页URL(自动抓当前页渲染内容+登录态)；或直接粘贴“题干…答案:X”文本 （或直接粘贴含“题干…答案：X”的文本）:');
          if (!u || !u.trim()) return;
          const v = u.trim();
          const isUrl = /^https?:\/\//i.test(v);
          const r = await new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'kbImportBank', url: isUrl ? v : '', text: isUrl ? '' : v }, (rr) => { void chrome.runtime.lastError; res(rr || null); }); } catch (e3) { res(null); } });
          import('./kb-trace.js').then((mm) => mm.traceKb('bank', r && r.ok ? '🏦 题库导入完成：解析 ' + r.total + ' 条，新增 ' + r.add + '（库总量 ' + r.size + '）' : '🏦 导入失败: ' + ((r && r.error) || '无响应'))).catch(() => {});
        } catch (e4) {}
      };
      clr.parentElement.insertBefore(bbtn, clr);
    }
    let pbtn = document.querySelector('#kb-pullq-btn');
    if (!pbtn) {
      pbtn = document.createElement('button');
      pbtn.id = 'kb-pullq-btn';
      pbtn.textContent = '题目拉取';
      pbtn.title = '按当前题目联网拉资料入库：进答题页后点击，采集题干→逐题搜Bing→抓CSDN/博客正文→存持久库；答题时自动注入（与联网搜题共用）';
      pbtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      pbtn.onclick = () => { try { chrome.runtime.sendMessage({ type: 'kbPullByQuestions' }, (r) => { void chrome.runtime.lastError; }); } catch (e5) {} };
      clr.parentElement.insertBefore(pbtn, clr);
    }
    let prepBtn = document.querySelector('#kb-prep-btn');
    if (!prepBtn) {
      prepBtn = document.createElement('button');
      prepBtn.id = 'kb-prep-btn';
      prepBtn.textContent = '整卷预取';
      prepBtn.title = '两遍制：①自动翻页采集全卷题干（答题页打开、先别开始答题）②逐题联网预取入库（官网优先）③完成后勾上自动翻题开始答题——KB为主、模型兜底';
      prepBtn.style.cssText = 'padding:2px 10px;font-size:12px;line-height:1.4;flex-shrink:0';
      prepBtn.onclick = () => { try { chrome.runtime.sendMessage({ type: 'kbWholePaperPrep' }, (r) => { void chrome.runtime.lastError; }); } catch (e6) {} };
      clr.parentElement.insertBefore(prepBtn, clr);
    }
      clr.parentElement.insertBefore(sbtn, clr);
    }
    return chk;
  };
  const findMsg = (lst, re) => { try { if (Array.isArray(lst) && lst.length) globalThis.__kbLogList = lst; } catch (_fE0) {} for (let i = lst.length - 1; i >= 0; i--) { if (re.test(lst[i].msg || '')) return lst[i]; } return null; };
  const sendMsg = (type) => new Promise(res => { try { chrome.runtime.sendMessage({ type }, r => { void chrome.runtime.lastError; res(r || null); }); } catch (e) { res(null); } });
  const clickStartBtn = () => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => /开始答题/.test(b.textContent || '') && !/停止|清空|测试/.test(b.textContent || '')) || btns.find(b => /开始|启动/.test(b.textContent || '') && !/停止|清空|测试|保存|导入|拉取|下载/.test(b.textContent || ''));
    if (!btn) return false;
    const stopBtn = btns.find(b => /停止/.test(b.textContent || '') && !/清空|测试|恢复/.test(b.textContent || ''));
    if (stopBtn) { try { stopBtn.click(); } catch (e0) {} }
    setTimeout(() => { try { btn.click(); } catch (e1) {} }, stopBtn ? 700 : 0);
    return true;
  };
function _doRestart83() { const _a83 = arguments; try { chrome.storage.local.get({ kbLoopPauseAt: 0 }).then(function (_gS83) { if (_gS83 && _gS83.kbLoopPauseAt && Date.now() - _gS83.kbLoopPauseAt < 180000) { try { tkp('nav', '🛑 循环熔断生效中 → 重启已拦截（统一闸）——查看页面后重新开始作答清除'); } catch (_t83x) {} return; } doRestart.apply(null, _a83); }, function () { doRestart.apply(null, _a83); }); } catch (_gE83) { doRestart.apply(null, _a83); } }
  const doRestart = (why) => {
    lastAction = Date.now();
    if (restarts >= CAP) { tkp('nav', '⛔ 自动重启次数达上限（' + CAP + '）— 勾掉再勾上「自动翻题」可复位'); return false; }
    if (restartsNoSolve >= 3) { suppressAuto = true; suppressAt = Date.now(); tkp('nav', '🛑 连续 3 次重启无求解启动 → 暂停自动流程（请检查模型配置/网络，排查后勾掉再勾上恢复）'); return false; }
    if (clickStartBtn()) { restarts++; restartsNoSolve++; lastRestartAt = Date.now(); pendingExpect = Date.now(); tkp('nav', '🔁 ' + why + '（第 ' + restarts + ' 次）'); return true; }
    tkp('nav', '⚠ 未找到开始答题按钮（' + why + '）— 请人工确认');
    return false;
  };
  setInterval(async () => {
    try {
      const chk = ui(); if (!chk || !chk.checked) return;
try { if (globalThis.__kbExamDone73 && Date.now() - globalThis.__kbExamDone73 < 1800000) return; let _pt73 = String((document.body && document.body.innerText) || ''); try { document.querySelectorAll('iframe').forEach(function (f73) { try { _pt73 += '\n' + String((f73.contentDocument && f73.contentDocument.body && f73.contentDocument.body.innerText) || ''); } catch (_iE73) {} }); } catch (_iE74) {} if (/测评状态\s*[:：]/.test(_pt73) && /得分\s*[:：]\s*\d+/.test(_pt73)) { globalThis.__kbExamDone73 = Date.now(); tkp('nav', '🏁 检测到成绩页（测评状态+得分）— 考试已交卷，自动流程停止（结果页空转曾致17连重启；重新开考请刷新页面）'); return; } } catch (_pE73) {}
      const d = await chrome.storage.local.get({ kbSolveTrace: [], kbSolveActive: null });
      const list = d.kbSolveTrace || []; if (!list.length) return;
      if (lastRestartAt && list.some(function (e73) { return e73 && e73.at > lastRestartAt && /直连求解启动|requestAnswer 开始|API 分支/.test(String(e73.msg || '')); })) restartsNoSolve = 0;
      const now = Date.now();
      if (now - list[list.length - 1].at > 600000) return;
      const stemE = findMsg(list, /题干=/);
      if (stemE) { const s = norm(String(stemE.msg).split('题干=')[1]); if (s && s !== lastStem) { if (lastStem) tkp('nav', '📄 题目已切换（重启计数清零）'); lastStem = s; restarts = 0; pendingExpect = 0; } }
      if (suppressAuto) {
        const s2 = findMsg(list, /直连求解启动|requestAnswer 开始|API 分支/);
        if (s2 && s2.at > suppressAt) { suppressAuto = false; tkp('nav', '▶ 检测到新求解启动，自动流程恢复'); }
        else return;
      }
      if (now - lastAction < 8000) return;
      const solveS = findMsg(list, /直连求解启动|requestAnswer 开始|API 分支/);
      const fillD = findMsg(list, /填写完成/);
      const errE = (() => { for (let i = list.length - 1; i >= 0; i--) { const _m71 = String((list[i] && list[i].msg) || ''); if (/异常|失败|超时/.test(_m71) && !/保底填写路径|保底核验|求解异常后|未恢复|已答完|自动翻题|无进展|不干预|强制恢复|继续等待|长思考|文本锚定/.test(_m71)) return list[i]; } return null; })();
      const active = d.kbSolveActive;
      const alive = active && active.at && (now - active.at < 15000); const _sX78 = findMsg(list, /requestAnswer 开始/); const busy78 = (_sX78 && now - _sX78.at < 30000) || (fillD && now - fillD.at < 12000);
      if (pendingExpect) {
        if (solveS && solveS.at > pendingExpect) { pendingExpect = 0; restartsNoSolve = 0; }
        else if (errE && errE.at > pendingExpect && /停止/.test(errE.msg || '')) { pendingExpect = 0; suppressAuto = true; suppressAt = now; tkp('nav', '🛑 检测到手动停止，自动流程暂停（手动开始或切换开关后恢复）'); }
        else if (errE && errE.at > pendingExpect && !alive && !busy78 && now - errE.at > 15000) { pendingExpect = 0; _doRestart83('动作后求解出错'); }
        else if (!alive && !busy78 && pendingExpect > 0 && now - pendingExpect > 9000) { const w2 = Math.round((now - pendingExpect) / 1000); pendingExpect = 0; _doRestart83('动作后 ' + w2 + 's 任务已死，立即重启'); }
        else if (!busy78 && now - pendingExpect > 10000) { const w = Math.round((now - pendingExpect) / 1000); pendingExpect = 0; _doRestart83('动作后 ' + w + 's 无求解启动'); }
        return;
      }
      if (errE && (!solveS || errE.at > solveS.at) && (!fillD || errE.at > fillD.at)) {
        if (/停止/.test(errE.msg || '')) { suppressAuto = true; suppressAt = now; tkp('nav', '🛑 任务已手动停止，自动流程暂停'); return; }
        if (!alive && !busy78 && now - errE.at > 30000) { _doRestart83('求解异常后 ' + Math.round((now - errE.at) / 1000) + 's 未恢复'); }
        return;
      }
      if (solveS && (!fillD || solveS.at > fillD.at)) {
        const age = now - solveS.at;
        if (age > 45000 && lastProbeForSolve !== solveS.at) {
          lastProbeForSolve = solveS.at;
          const prS = await sendMsg('kbProbeStem');
          const psS = norm(prS && prS.stem);
          if (psS && lastStem && !overlap(psS, lastStem)) { _doRestart83('求解期间页面已切题（疑似手动翻页）→ 重启作答新题'); return; }
          tkp('nav', '⏳ 求解 ' + Math.round(age / 1000) + 's 无进展，页面题面未变（继续等待）');
        }
        if (age > 200000) { _doRestart83('求解挂起 ' + Math.round(age / 1000) + 's 强制恢复'); }
        else if (age > 100000 && now - lastStallLog > 30000) { lastStallLog = now; tkp('nav', '⏳ 求解进行中 ' + Math.round(age / 1000) + 's（长思考/重试链，不干预）'); }
        return;
      }
      if (fillD && (!solveS || fillD.at > solveS.at)) {
        const idle = now - fillD.at;
        if (idle < 7000) return;
        if (!alive || idle > 60000) {
          if (lastProbeForFill !== fillD.at) {
            lastProbeForFill = fillD.at;
            const pr0 = await sendMsg('kbProbeStem');
            const ps0 = norm(pr0 && pr0.stem);
            if (ps0 && lastStem && !overlap(ps0, lastStem)) { _doRestart83('页面已是新题（任务已停）→ 直接重启作答'); return; }
          }
          if (lastNextForFill !== fillD.at) {
            lastNextForFill = fillD.at;
            lastAction = now;
            const pr = await sendMsg('kbProbeStem');
            const pageStem = norm(pr && pr.stem);
            if (pageStem && lastStem && !overlap(pageStem, lastStem)) { _doRestart83('页面已是新题（任务已停），直接重启作答'); return; }
            if (navInFlight) return;
try { const _lpS81 = await chrome.storage.local.get('kbLoopPauseAt'); const _lpA81 = _lpS81 && _lpS81.kbLoopPauseAt; if (_lpA81 && Date.now() - _lpA81 < 7200000) { tkp('nav', '🛑 循环熔断生效中——自动流程已暂停（2小时内不自动复活）——请查看页面后点【开始作答】立即恢复'); return; } } catch (_lpE81) {}
            navInFlight = true;
            const _stop78 = findMsg(list, /任务已停止|手动停止/); if (suppressAuto || (_stop78)) { tkp('nav', '🛑 检测到停止信号 → 看门狗休眠（v78真信号判定，替代死旗标）；重新开始作答后自动恢复'); return; } tkp('nav', '➡ 本题已答完（' + Math.round(idle / 1000) + 's）→ 点击下一题');
            const resp = await sendMsg('kbAutoNext');
            navInFlight = false;
            const r2 = resp && resp.ok && resp.res ? resp.res : null;
            if (r2 && r2.clicked) {
              if (r2.stemAfter && r2.stemBefore && norm(r2.stemAfter) === norm(r2.stemBefore)) { tkp('nav', '⚠ 已点击但题面未变化 → 重启答题兜底'); _doRestart83('翻页未生效'); }
              else { pendingExpect = Date.now(); }
            } else {
var _recentNav81 = 0, _navBad86 = 0; try { const _st81 = await chrome.storage.local.get('kbSolveTrace'); const _tL88 = (((_st81 && _st81.kbSolveTrace) || [])).filter(function (e81) { return e81 && e81.at > Date.now() - 6000 && /翻题复核: 题面(已变化|未变化)/.test(String(e81.msg || '')); }); _recentNav81 = _tL88.filter(function (e81) { return String(e81.msg || '').indexOf('题面已变化') >= 0; }).length; _navBad86 = _tL88.length - _recentNav81; } catch (_e81) {}
if (_recentNav81 > 0) { tkp('nav', 'ℹ belt: 点击已确认翻题成功 → 重启照常执行（v88恢复引擎：重启=求解下一题）'); } else if (_navBad86 > 0) { tkp('nav', 'ℹ belt: 点击未生效（复核=未变化）→ 跳过重启，等看门狗重试'); } else { tkp('nav', '⚠ 未找到下一题按钮 → 重启答题兜底'); }
if (!(typeof _navBad86 !== 'undefined' && _navBad86 > 0 && !(typeof _recentNav81 !== 'undefined' && _recentNav81 > 0))) { _doRestart83('无下一题入口'); }
            }
          }
        }
        return;
      }
    } catch (e) {}
  }, 3000);
})();
/* ===== v30: manual restart -> role reload flag ===== */
(function kbManualRestartHook(){
  if (globalThis.__kbManualRestartHook) return; globalThis.__kbManualRestartHook = true;
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    try {
      const b = e.target && e.target.closest && e.target.closest('button');
      if (!b) return;
      const t = String(b.textContent || '');
      if (/开始答题|开始/.test(t) && !/停止|清空|测试|保存|导入|拉取|下载/.test(t)) chrome.storage.local.set({ kbRoleReloadAt: Date.now(), kbLoopPauseAt: 0 });; try { chrome.runtime.sendMessage({ type: 'kbLoopClear' }, function () { void chrome.runtime.lastError; }); } catch (_lC88) {}
    } catch (e2) {}
  }, true);
})();
/* ===== v99: 卷尾熔断v2（独立看门狗·文件尾追加·免疫行手术语法错误） ===== */
try { (function __kbPaperWatch99() {
  let lastFire99 = 0;
  setInterval(async function () {
    try {
      const d99 = await chrome.storage.local.get(['kbSolveTrace', 'kbTraceBuffer', 'kbLoopPauseAt']);
      const raw99 = d99.kbSolveTrace || d99.kbTraceBuffer;
      const list99 = Array.isArray(raw99) ? raw99 : ((raw99 && Array.isArray(raw99.list)) ? raw99.list : []);
      if (!list99.length) return;
      const now99 = Date.now();
      if (d99.kbLoopPauseAt && now99 - d99.kbLoopPauseAt < 7200000) return;
      const win99 = list99.filter(function (e99) { return e99 && e99.at > now99 - 600000; });
      const nv99 = win99.filter(function (e99) { return /翻题复核: 题面未变化/.test(String((e99 && e99.msg) || '')); });
      const ok99 = win99.filter(function (e99) { return /翻题复核: 题面已变化/.test(String((e99 && e99.msg) || '')); });
      if (nv99.length >= 4 && (!ok99.length || nv99[nv99.length - 1].at > ok99[ok99.length - 1].at) && now99 - lastFire99 > 600000) {
        lastFire99 = now99;
        try { await chrome.storage.local.set({ kbLoopPauseAt: now99 }); } catch (_pE99a) {}
        let snap99 = '';
        try {
          const t99 = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          if (t99 && t99[0]) {
            const o99 = await chrome.scripting.executeScript({ target: { tabId: t99[0].id }, func: function () { const m99 = String((document.body && document.body.innerText) || '').match(/答题卡[\s\S]{0,400}/); return m99 ? m99[0] : ''; } });
            snap99 = ((o99 || []).map(function (x) { return x && x.result; }).filter(Boolean)[0]) || '';
          }
        } catch (_sE99) {}
        try { import('./kb-trace.js').then(function (m99) { try { m99.traceKb('nav', '🏁 卷尾熔断v2: 10分钟内连续' + nv99.length + '次翻题未变化 → 自动流程已暂停（点【开始作答】恢复）· 答题卡快照: ' + String(snap99).slice(0, 360)); } catch (e99p) {} }).catch(function () {}); } catch (e99q) {}
      }
    } catch (_wE99) {}
  }, 15000);
})(); } catch (_wE99b) {}
/* ===== v100: 面板启动版本指纹 ===== */
try { import('./kb-trace.js').then(function (m100) { try { m100.traceKb('nav', '🪟 面板启动 build=v100 · ' + new Date().toISOString().slice(11, 19)); } catch (e100c) {} }).catch(function () {}); } catch (e100d) {}