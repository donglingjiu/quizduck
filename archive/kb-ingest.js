// kb-ingest v2 - rendered-tab crawl (real content) + fetch fallback + quality filter + timing
import { put, has, clear } from './kb-store.js';
import { chunk, sha1 } from './kb-doc.js';

const TAB_TIMEOUT = 30000;
const SKIP_HOST = /(^|\.)(account|passport|login|sso|auth)\./i;
const NAV_JUNK = /(扫码登录|立即登录|注册会员|版权所有|免责声明|ICP备|关注我们|下载客户端|首页|导航)/g;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// open a real hidden tab, wait for load, extract rendered innerText, close tab
async function crawlViaTab(url, timeoutMs) {
  const tab = await chrome.tabs.create({ url, active: false });
  let listener, timer;
  try {
    await new Promise((ok, no) => {
      timer = setTimeout(() => { cleanup(); no(new Error('tab-load-timeout')); }, timeoutMs || TAB_TIMEOUT);
      listener = (id, info) => {
        if (id === tab.id && info.status === 'complete') { cleanup(); setTimeout(ok, 1500); }
      };
      function cleanup() { if (timer) clearTimeout(timer); try { chrome.tabs.onUpdated.removeListener(listener); } catch (e) {} }
      chrome.tabs.onUpdated.addListener(listener);
    });
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (document.body ? document.body.innerText : '')
    });
    const text = (res && res.result) || '';
    if (String(text).trim().length < 200) throw new Error('rendered-too-short');
    return text;
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch (e) {}
  }
}

function extractFromHtml(html) {
  let t = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(header|footer|nav|aside)[\s\S]*?<\/\1>/gi, ' ');
  const m = t.match(/<(article|main)[\s\S]*?<\/\1>/i);
  if (m) t = m[0];
  return t.replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s{2,}/g, ' ');
}

function isJunk(c) {
  if (c.length < 120) return true;
  const j = c.match(NAV_JUNK);
  return !!(j && j.length >= 3);
}

function decodeBuf(buf, ctype) { try { const head = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 4096)); let cs = ''; const m1 = String(ctype || '').match(/charset=([\w-]+)/i); if (m1) cs = m1[1].toLowerCase(); if (!cs) { const m2 = head.match(/<meta[^>]+charset=["']?([\w-]+)/i); if (m2) cs = m2[1].toLowerCase(); } if (cs && !/^utf-?8$/.test(cs)) { try { return new TextDecoder(cs).decode(buf); } catch (e0) {} } return new TextDecoder('utf-8').decode(buf); } catch (e) { return new TextDecoder('utf-8').decode(buf); } }
export async function ingestUrl(url, profileId) {
  const t0 = Date.now();
  const u = new URL(url);
  if (SKIP_HOST.test(u.hostname)) throw new Error('skip-login-page');
  let text = '', via = '';
  try {
    text = await crawlViaTab(url);
    via = 'tab-render';
  } catch (e) {
    via = 'fetch-fallback(' + e.message + ')';
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    text = extractFromHtml(decodeBuf(await res.arrayBuffer(), res.headers.get('content-type')));
  }
  const bytes = text.length;
  const chunks = chunk(text).filter(c => !isJunk(c)).slice(0, 80);
  const fresh = [];
  for (const c of chunks) {
    const hash = await sha1(profileId + '|' + c);
    if (!(await has(hash))) fresh.push({ hash, profileId, source: 'web', text: c, src: url, at: Date.now() });
  }
  return { fresh, ms: Date.now() - t0, bytes, via };
}

export async function commit(items) { await put(items || []); try { const ws = ((await chrome.storage.local.get('kbWsStore')).kbWsStore) || {}; (items || []).forEach(function (f) { if (f && f.text && String(f.text).trim().length >= 30) ws[f.hash] = { c: String(f.text).slice(0, 3000), s: String(f.src || ''), d: String(f.profileId || ''), at: f.at || Date.now() }; }); await chrome.storage.local.set({ kbWsStore: ws }); } catch (e0) {} return (items || []).length; }
export { clear };
export async function stats(profileId) {
  const { all } = await import('./kb-store.js');
  const items = await all(profileId);
  return { total: items.length,
    doc: items.filter(i => i.source === 'doc').length,
    web: items.filter(i => i.source === 'web').length,
    quiz: items.filter(i => i.source === 'quiz').length };
}

export async function bingSearchUrls(query, n) {
  n = n || 5;
  const url = 'https://cn.bing.com/search?q=' + encodeURIComponent(query) +
    '&count=' + Math.max(n * 2, 10) + '&mkt=zh-CN';
  const res = await fetch(url);
  if (!res.ok) throw new Error('bing HTTP ' + res.status);
  const html = await res.text();
  const out = [];
  const re = /<h2[^>]*><a[^>]+href="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) && out.length < n) {
    let u = m[1];
    if (/bing\.com\/ck\/a/i.test(u)) {
      const um = /[?&]u=a1([^&]+)/.exec(u);
      if (!um) continue;
      try {
        let b64 = um[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        u = atob(b64);
      } catch (e) { continue; }
    }
    if (/^https?:\/\//.test(u) && !/bing\.com/i.test(u)) out.push(u);
  }
  return out;
}
