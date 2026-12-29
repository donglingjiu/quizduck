/* C1 bg v2 — port c1-v2: solve/fill/ping。页面写入全部走 pageAction(lib/page.js 五道护栏) */
import { pageAction } from './lib/page.js';
import * as bank from './lib/c1/bank.js';
import { parseGradeText } from './lib/c1/grades.js';
import * as solve from './lib/c1/solve.js';
import { traceC1 } from './lib/c1/trace.js';

const PORT = 'c1-v2';
/* P1-I 课程语境注入: provider 由 background.js 注册 */
let _ctxProvider = null;
export function setCourseCtxProvider(fn) { _ctxProvider = fn; }

chrome.runtime.onMessage.addListener(function (m) { if (m && m.type === 'c1-ka') { /* keepalive: 事件到达即重置SW空闲计时 */ } });

chrome.runtime.onConnect.addListener(function (port) {
  if (port.name !== PORT) return;
  port.onMessage.addListener(function (msg) {
    const reply = function (ok, data, error) { try { port.postMessage({ id: msg && msg.id, ok: ok, data: data, error: error }); } catch (e) {} };
    (async function () {
      try {
        if (msg.action === 'ping') return reply(true, { pong: true, bank: await bank.size() });
        if (msg.action === 'solve') { let _ctx = msg.context || ''; try { if (!_ctx && _ctxProvider) _ctx = String((await _ctxProvider(await activeTabId())) || ''); } catch (eCtx) { _ctx = ''; } return reply(true, await solve.solveQuestion(msg.question, { direction: msg.direction || '', context: _ctx })); }
        if (msg.action === 'fill') return reply(true, await c1Fill(msg.question, msg.answer));
        if (msg.action === 'grades') return reply(true, await c1Grades(msg.direction));
        reply(false, null, '未知动作: ' + msg.action);
      } catch (e) {
        const m = String((e && e.message) || e);
        traceC1('bg', '✗ ' + (msg && msg.action) + ': ' + m.slice(0, 120));
        reply(false, null, m);
      }
    })();
  });
});

async function c1Grades(direction) {
  const tabId = await activeTabId();
  const results = await chrome.scripting.executeScript({
    target: { tabId: tabId, allFrames: true }, world: 'MAIN',
    func: function () { return document.body ? String(document.body.innerText || '') : ''; }
  });
  let text = '';
  for (const r of results || []) { if (r && r.result) text += String(r.result) + '\n'; }
  const entries = parseGradeText(text, direction || '');
  if (!entries.length) throw new Error('未解析出「题干+答案」对——请确认当前标签页是成绩/答题回顾页且题目区已显示');
  const g = await bank.applyGrades(entries);
  traceC1('bg', '📊 成绩页读取: 解析 ' + entries.length + ' · 修复 ' + (g.fixed || 0) + ' · 升级v1 ' + g.up + ' · 新增 ' + g.add);
  return { parsed: entries.length, entries: entries, fixed: g.fixed || 0, up: g.up, add: g.add, size: g.size };
}
async function activeTabId() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || !tab.id) throw new Error('未找到活动标签页——请先切到练习页');
  return tab.id;
}

function pickFillResult(results) {
  for (const r of results || []) {
    const a = r && r.result;
    if (!a) continue;
    if (a.ok === true) return (a.result && typeof a.result === 'object') ? a.result : a;
    if (a.result && a.result.ok === true) return a.result.result || a.result;
  }
  return null;
}
function collectFillErrors(results) {
  const errs = [];
  for (const r of results || []) {
    const a = r && r.result;
    const e = (a && (a.error || (a.result && a.result.error))) || '';
    if (e) errs.push(String(e));
  }
  return errs;
}

async function c1Fill(question, answer) {
  if (!question || !question.questionId) throw new Error('缺少 questionId——请重新读取题目');
  if (!answer || !Array.isArray(answer.choiceIds) || !answer.choiceIds.length) throw new Error('无字母答案可填入');
  const tabId = await activeTabId();
  const results = await chrome.scripting.executeScript({
    target: { tabId: tabId, allFrames: true }, world: 'MAIN',
    func: pageAction,
    args: ['fill', { questionId: question.questionId, answer: answer, coursePlatforms: [] }]
  });
  const ok = pickFillResult(results);
  if (!ok) {
    const errs = collectFillErrors(results);
    if (errs.some(function (e) { return e.indexOf('题目已变化') >= 0; })) throw new Error('页面题目已变化——请重新读取后再填入');
    throw new Error(errs.length ? ('填入被拒: ' + errs[0].slice(0, 100)) : '填入未命中——请确认练习页在前台且题目仍显示');
  }
  traceC1('fill', '✍ 填入 [' + String(answer.choiceIds.join('')) + '] verified=' + Boolean(ok.verified) + (ok.detail ? ' · ' + String(ok.detail).slice(0, 60) : ''));
  return { ok: true, verified: Boolean(ok.verified), detail: String(ok.detail || '') };
}
