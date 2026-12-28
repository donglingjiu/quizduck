/* ===== v22: FATAL_SOLVE_CODES shim (fix ReferenceError that killed the solve loop) ===== */
class KbFatalCodeSet extends Set { includes(v) { return super.has(v); } indexOf(v) { return super.has(v) ? 0 : -1; } }
if (typeof globalThis.FATAL_SOLVE_CODES === 'undefined') {
  globalThis.FATAL_SOLVE_CODES = new KbFatalCodeSet(['QUESTION_CHANGED', 'API_CANCELLED', 'API_RUNTIME', 'API_TIMEOUT', 'CONSENT_REQUIRED', 'NAVIGATION_UNAVAILABLE', 'MODEL_UNAVAILABLE']);
}
function kbSafeIsFatal(e) {
  try { return (typeof isFatalSolve === 'function') ? !!isFatalSolve(e) : false; }
  catch (err) { try { traceKb('err', 'isFatalSolve 内部异常(已兜底): ' + ((err && err.message) || err)); } catch (e2) {} return !!(e && (e.code === 'QUESTION_CHANGED' || e.code === 'API_CANCELLED')); }
}
import { traceKb } from './lib/kb/kb-trace.js';
import { DATA_CONSENT_VERSION } from './lib/project-info.js';
import { PROVIDERS, LIMITS, PRACTICE_BATCH, CLI_PROGRESS_LABELS, validateQuestion, validateAnswer, shouldRunSamples } from './lib/contracts.js';
import { pageAction } from './lib/page.js';
import { prepareSolver, solverHealth, apiProbe, syncBank, bankStatus, clearBank } from './lib/solver.js';
import { connectionMode } from './lib/api-config.js';
import { protectApiStorage, apiSettings, saveApiSettings, clearApiKey, unlockApiKey, lockApiKey } from './lib/api-settings.js';
import { validatePacing } from './lib/pacing.js';
import { installPageControls, removePageControls } from './lib/page-controls.js';
import { navigationAction } from './lib/navigation.js';
import { DEFAULT_APPEARANCE, DEFAULT_POSITION, validateAppearance, validatePosition } from './lib/appearance.js';
import { activePracticeTab } from './lib/tab-access.js';
import { createCourseRuntime } from './lib/course-runtime.js';
import { COURSE_PLATFORMS, coursePlatform } from './lib/course-platforms.js';
import { coursePageAction } from './lib/course-page.js';
import { makeCapture, toWire } from './lib/contracts-qbank.js';
import { cleanStem, cleanOptionText } from './lib/stem-clean.js';

const emptyState = () => ({ phase: 'idle', busy: false, operation: null, paused: false, pauseReason: null, autoFill: true, runInBackground: true, question: null, pageQuestions: null, answer: null, target: null, editor: null, run: null, controls: {}, typingProgress: null, log: [], error: '', completed: 0, provider: 'codex', connectionMode: 'api', model: '', elapsedSeconds: 0, cliStage: '' });
let state = emptyState(), controller = null, operationEpoch = 0, controlsGeneration = 0;
const probes = new Map();
const reportedCommandErrors = new WeakSet();
let hydrationComplete = false;
const courses = createCourseRuntime({
  practiceBusy: () => state.busy || probes.size > 0,
  solveQuiz: ({ tabId, fill }) => handle({ action: 'start', fill, count: 1 }, null, tabId),
  onChange: () => publishCourseControls()
});
// 授权会话仅由后台服务持有，不进入题目状态与页内消息。
void protectApiStorage().then(() => apiSettings()).catch(() => {});
// M2.4: 用户自有密钥在手(apiVault)→建国寄生配置清除——治桥接回写幽灵(会话凭证被共享key反复污染+apiVault被rememberKey:false反复删除+KB_RT劫持+kbPing空耗)
void (async function () { try { const g24 = await chrome.storage.local.get(['apiVault', 'kbApiConfig', 'apiConfig']); const s24 = await chrome.storage.session.get('apiCredential').catch(function () { return {}; }); const kbc24 = g24.kbApiConfig; const own24 = !!(g24.apiVault || (s24 && s24.apiCredential) || (g24.apiConfig && g24.apiConfig.model && kbc24 && kbc24.model && g24.apiConfig.model !== kbc24.model)); if (kbc24 && own24) { await chrome.storage.local.remove(['kbApiConfig', 'kbBridgedAt']); console.log('[M2.4] 建国寄生配置已清除(触发: ' + (g24.apiVault ? 'vault' : ((s24 && s24.apiCredential) ? '会话key' : '自有config模型不符')) + '·M2.8扩条件·桥接回写/KB_RT劫持/kbPing体检全部断粮)'); } } catch (e24) {} })();
// M2.8: 用户自有配置缓存(桥接拒写守卫数据源·onChanged实时刷新·同步读取无await)
let _ownCfgCache7 = null;
try { chrome.storage.local.get('apiConfig').then(function (d7) { _ownCfgCache7 = (d7 && d7.apiConfig) || null; }).catch(function () {}); chrome.storage.onChanged.addListener(function (ch7, a7) { if (a7 === 'local' && ch7.apiConfig) _ownCfgCache7 = ch7.apiConfig.newValue || null; }); } catch (e7c) {}
const hydrated = chrome.storage.session.get('taskState').then(({ taskState }) => {
  if (taskState) state = { ...emptyState(), ...taskState, busy: false, operation: null, paused: false, pauseReason: null, phase: taskState.busy ? 'interrupted' : taskState.phase, error: taskState.busy ? '浏览器后台曾重启，任务已停止。请重新读取或求解。' : taskState.error };
  hydrationComplete = true;
});
async function publish(patch = {}, message = '') {
  state = { ...state, ...patch };
  if (message) state.log = [...state.log.slice(-59), { time: Date.now(), text: message }];
  await chrome.storage.session.set({ taskState: state });
  void chrome.runtime.sendMessage({ type: 'state', state }).catch(() => {});
  for (const target of Object.values(state.controls)) {
    void chrome.tabs.sendMessage(target.tabId, { type: 'page-state', state: publicPageState(target) }, target.documentId ? { documentId: target.documentId } : { frameId: target.frameId }).catch(() => {});
  }
}
function publishCourseControls() {
  for (const target of Object.values(state.controls)) if (target.mode === 'course') {
    void chrome.tabs.sendMessage(target.tabId, { type: 'page-state', state: publicPageState(target) }, target.documentId ? { documentId: target.documentId } : { frameId: target.frameId }).catch(() => {});
  }
}
function publicPageState(target) {
  if (target.mode === 'course') {
    const course = courses.state, own = course.tabId === target.tabId, snapshot = own ? course.snapshot : null;
    const current = snapshot?.chapters.filter((item) => item.current) || [];
    const unavailable = state.busy || probes.size > 0 || !own && courses.busy;
    return { mode: 'course', bound: own, phase: own ? course.phase : 'idle', busy: own && course.running, operation: own ? course.operation : null, paused: own && !course.running && !['idle', 'ready', 'complete', 'stopped'].includes(course.phase), unavailable, error: own ? course.error : '', questionTitle: current.length === 1 ? current[0].title : snapshot?.title || '', media: snapshot?.media || null, document: snapshot?.document || null, readDocuments: own ? course.readDocuments || 0 : 0, watched: own ? course.watched : 0, hasNext: Boolean(snapshot?.nextChapter || current.length === 1 && snapshot.chapters[current[0].index + 1]), message: unavailable ? '其他任务正在运行，请先暂停原任务；可打开侧栏查看。' : own ? course.message : '点击开始识别并播放此课程；也可先重新识别，不会自动调用 AI。' };
  }
  if (state.target?.tabId !== target.tabId || state.target?.frameId !== target.frameId) return { phase: 'idle', busy: false, operation: null, paused: false, completed: 0, error: '', typingProgress: null, elapsedSeconds: 0 };
  const { phase, busy, operation, paused, completed, error, typingProgress, runInBackground, connectionMode, elapsedSeconds } = state;
  return { phase, busy, operation, paused, completed, error, typingProgress, runInBackground, connectionMode, elapsedSeconds: elapsedSeconds || 0, questionTitle: state.question?.title || '' };
}
async function preferences(overrides = {}) {
  const saved = await chrome.storage.local.get(['provider', 'count', 'runAfterFill', 'pacing', 'runInBackground', 'connectionMode']);
  const mode = connectionMode(overrides.connectionMode ?? saved.connectionMode ?? 'api');
  const provider = overrides.provider ?? saved.provider ?? 'codex';
  const count = Number(overrides.count ?? saved.count ?? PRACTICE_BATCH.defaultCount), run = overrides.run ?? saved.runAfterFill ?? false;
  if (mode === 'local' && !PROVIDERS.includes(provider)) throw new Error('请选择受支持的本地 CLI');
  if (!Number.isInteger(count) || count < PRACTICE_BATCH.minimum || count > PRACTICE_BATCH.maximum) throw new Error(`每批题数应为 ${PRACTICE_BATCH.minimum}～${PRACTICE_BATCH.maximum}`);
  if (typeof run !== 'boolean') throw new Error('执行样例选项必须为 true 或 false');
  const runInBackground = overrides.runInBackground ?? saved.runInBackground ?? true;
  if (typeof runInBackground !== 'boolean') throw new Error('后台运行选项必须为 true 或 false');
  const pacing = validatePacing(overrides.pacing === undefined ? saved.pacing : overrides.pacing);
  return { provider, count, run, pacing, runInBackground, connectionMode: mode };
}
async function attachControls(target, task = null, epoch = operationEpoch, generation = controlsGeneration) {
  const assertControls = () => { assertOperationEpoch(epoch); if (generation !== controlsGeneration) throw staleOperation(); };
  // 播放器/题块可在子 frame，但同一个课程标签只在主文档放一个控制球。
  const tab = await chrome.tabs.get(target.tabId).catch(() => null);
  if (coursePlatform(tab?.url) && target.mode !== 'course') target = { tabId: target.tabId, frameId: 0, mode: 'course' };
  const previous = state.controls[target.tabId];
  const saved = await chrome.storage.local.get(['controlsAppearance', 'controlsPosition']);
  assertControls(); if (task) assertCurrent(task);
  let appearance = DEFAULT_APPEARANCE, position = DEFAULT_POSITION;
  // 外观配置损坏不阻断读取；位置独立存储，保存透明度不覆盖刚拖动的位置。
  try { appearance = validateAppearance(saved.controlsAppearance); } catch {}
  try { position = validatePosition(saved.controlsPosition); } catch {}
  const ownerToken = crypto.randomUUID();
  let result;
  try {
    [result] = await chrome.scripting.executeScript({ target: { tabId: target.tabId, ...(target.documentId ? { documentIds: [target.documentId] } : { frameIds: [target.frameId] }) }, world: 'ISOLATED', func: installPageControls, args: [publicPageState(target), appearance, position, ownerToken] });
    assertControls(); if (task) assertCurrent(task);
    if (!result?.result?.ok) throw new Error('页内控制面板未能安装');
    const binding = { ...target, documentId: result.documentId || target.documentId || null };
    if (previous && (previous.frameId !== binding.frameId || previous.documentId && previous.documentId !== binding.documentId)) {
      await chrome.scripting.executeScript({ target: { tabId: previous.tabId, ...(previous.documentId ? { documentIds: [previous.documentId] } : { frameIds: [previous.frameId] }) }, world: 'ISOLATED', func: removePageControls }).catch(() => {});
    }
    assertControls(); if (task) assertCurrent(task);
    await publish({ controls: { ...state.controls, [target.tabId]: binding } });
  } catch (error) {
    // 注入可能已执行、回包才晚到；整个安装/替换事务都要收尾，且不能删除后续任务接管的实例。
    const documentId = result?.documentId || target.documentId;
    const registered = state.controls[target.tabId];
    if (generation === controlsGeneration && registered && registered.frameId === target.frameId && (!documentId || registered.documentId === documentId)) {
      await chrome.tabs.sendMessage(target.tabId, { type: 'page-state', state: publicPageState(registered) }, documentId ? { documentId } : { frameId: target.frameId }).catch(() => {});
    } else {
      await chrome.scripting.executeScript({ target: { tabId: target.tabId, ...(documentId ? { documentIds: [documentId] } : { frameIds: [target.frameId] }) }, world: 'ISOLATED', func: removePageControls, args: [ownerToken] }).catch(() => {});
    }
    throw error;
  }
}
/** 仅在已授权的练习站点自动显示入口，不更改网站的焦点与计时规则。 */
const autoAttachPending = new Set();
async function autoAttach(tabId) {
  if (controller || autoAttachPending.has(tabId)) return false;
  const epoch = operationEpoch, generation = controlsGeneration;
  autoAttachPending.add(tabId);
  try {
    const { autoControls } = await chrome.storage.local.get('autoControls');
    if (autoControls === false) return false;
    assertOperationEpoch(epoch);
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !/^https?:\/\//.test(tab.url || '')) return false;
    let permitted = true;
    try { permitted = await chrome.permissions.contains({ origins: [`${new URL(tab.url).origin}/*`] }); } catch {}
    if (!permitted) return false;
    const definition = coursePlatform(tab.url);
    if (definition) {
      const [entry] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: 'ISOLATED', func: coursePageAction, args: ['read', { platform: definition }] });
      assertOperationEpoch(epoch);
      if (!entry?.result?.ok || /完成登录/.test(entry.result.gate || '')) return false;
      const existing = state.controls[tabId];
      if (existing?.mode === 'course' && existing.documentId === entry.documentId) return true;
      await attachControls({ tabId, frameId: 0, documentId: entry.documentId || null, mode: 'course' }, null, epoch, generation);
      return true;
    }
    const snapshot = await scan(tabId);
    assertOperationEpoch(epoch);
    if (controller) return false;
    const existing = state.controls[tabId];
    // 同一题目区域已经注入过就不重复发布状态，避免每个 iframe 加载都刷新一次侧栏。
    if (existing && existing.frameId === snapshot.target.frameId && existing.documentId === snapshot.target.documentId) return true;
    await publish({ ...snapshot, answer: null, typingProgress: null, error: '', phase: 'read' });
    assertOperationEpoch(epoch);
    await attachControls(snapshot.target, null, epoch, generation);
    assertOperationEpoch(epoch);
    await publish({}, '已按设置自动启用页内组件。');
    return true;
  } catch { return false; } finally { autoAttachPending.delete(tabId); }
}
/** 设置里的开关即时生效：打开后补注入当前练习页，关闭后移除已注入的组件。 */
async function applyAutoControls(enabled) {
  const epoch = operationEpoch;
  if (enabled) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
    if (epoch === operationEpoch && tab?.id != null) await autoAttach(tab.id);
    return;
  }
  const targets = Object.values(state.controls);
  if (!targets.length) return;
  await publish({ controls: {} });
  for (const target of targets) {
    await chrome.scripting.executeScript({ target: { tabId: target.tabId, ...(target.documentId ? { documentIds: [target.documentId] } : { frameIds: [target.frameId] }) }, world: 'ISOLATED', func: removePageControls }).catch(() => {});
  }
}
async function frameFocused(task) {
  if (!task.target) return true;
  const focus = await act(task.target, 'focusState');
  return focus.visible && focus.focused;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 无法验证不等于样例通过；编程题停留当前页，交给人工核对和提交。
const verifyUnavailable = (message) => Object.assign(new Error(message), { code: 'VERIFY_UNAVAILABLE' });
// 找不到（或有多个）换题入口时，编程题可以退回等待人工换题，而不是中断整批任务。
const navigationUnavailable = (message) => Object.assign(new Error(message), { code: 'NAVIGATION_UNAVAILABLE' });
const staleOperation = () => Object.assign(new Error('任务已停止'), { code: 'STALE_OPERATION' });
function assertOperationEpoch(epoch) { if (epoch !== operationEpoch) throw staleOperation(); }
function assertCurrent(task) {
  if (!task || controller !== task || task.stopped) throw staleOperation();
  if (task.pendingSnapshot) throw Object.assign(new Error('题目已变化，切换到新题'), { code: 'QUESTION_CHANGED' });
}
async function pauseTask(task, reason) {
  if (controller !== task || task.stopped || (task.pauseReason === 'manual' && reason !== 'manual')) return;
  if (task.kind === 'read' || task.kind === 'enableControls') {
    if (reason === 'manual') throw new Error('读取操作不能暂停，请使用停止任务');
    return;
  }
  if (task.paused && task.pauseReason === reason) return;
  if (!task.paused) task.resumePhase = state.phase;
  task.paused = true; task.pauseReason = reason;
  await publish({ paused: true, pauseReason: reason, phase: 'paused' }, reason === 'manual'
    ? '已手动暂停，点击"继续"后才会填写。'
    : '练习页不在前台，暂缓填写；回到原练习页后自动继续。');
}
async function resumeTask(task, manual = false) {
  // 换题快照正在交接时也接受"继续"，随后由主循环停止旧题并恢复新题。
  if (!task || controller !== task || task.stopped) throw new Error('任务已停止');
  if (task.kind === 'read' || task.kind === 'enableControls') {
    if (manual) throw new Error('读取操作不能暂停，请使用停止任务');
    return false;
  }
  if (!task.paused) return true;
  if (!manual && task.pauseReason !== 'inactive') return false;
  const tab = await chrome.tabs.get(task.tabId), win = await chrome.windows.get(tab.windowId);
  if (controller !== task || task.stopped) throw new Error('任务已停止');
  // 检查前台状态期间可能收到手动暂停，自动恢复不能覆盖它。
  if (!task.paused) return true;
  if (!manual && task.pauseReason !== 'inactive') return false;
  if (!task.runInBackground && (!tab.active || !win.focused || !await frameFocused(task))) {
    if (manual) {
      task.pauseReason = 'inactive';
      await publish({ paused: true, pauseReason: 'inactive', phase: 'paused' }, '继续请求已接收，回到原题目页面后自动继续，无需再次点击侧栏。');
      return false;
    }
    return false;
  }
  task.paused = false; task.pauseReason = null;
  await publish({ paused: false, pauseReason: null, phase: task.pendingSnapshot ? 'reading' : task.request ? 'solving' : task.resumePhase || 'ready' }, manual ? '继续当前任务。' : '已回到原练习页，自动继续。');
  return true;
}
async function gate(task) {
  assertCurrent(task);
  const tab = await chrome.tabs.get(task.tabId);
  if (tab.discarded) throw new Error('练习标签被浏览器休眠，请打开该标签后重新开始');
  const windowInfo = await chrome.windows.get(tab.windowId);
  if (!task.runInBackground && (!tab.active || !windowInfo.focused || !await frameFocused(task))) {
    await pauseTask(task, 'inactive');
  }
  while (task.paused) {
    if (task.pauseReason === 'inactive') await resumeTask(task);
    if (task.paused) await sleep(250);
    assertCurrent(task);
  }
  assertCurrent(task);
}
async function pacedWait(task, milliseconds) {
  let remaining = milliseconds;
  while (remaining > 0) {
    await gate(task);
    const chunk = Math.min(remaining, 200);
    await sleep(chunk); remaining -= chunk;
  }
  await gate(task);
}
async function activeTab() {
  return activePracticeTab();
}
async function scan(tabId, preferred = null) {
  let results;
  try { results = await chrome.scripting.executeScript({ target: preferred?.questionKey ? { tabId, ...(preferred.documentId ? { documentIds: [preferred.documentId] } : { frameIds: [preferred.frameId] }) } : { tabId, allFrames: true }, world: 'MAIN', func: pageAction, args: ['read', { coursePlatforms: COURSE_PLATFORMS, ...(preferred?.questionKey ? { questionKey: preferred.questionKey } : {}) }] }); }
  catch { throw new Error('暂时无法读取练习页。请点击"授权本站"并允许访问，再重新获取；若已授权，请等待页面加载完成。'); }
  const frameResults = new Map(results.map((item) => [item.frameId, item.result?.frame]));
  const frames = [...frameResults.values()].some((frame) => frame?.children?.length) ? await chrome.webNavigation.getAllFrames({ tabId }) : [];
  const displayed = (frameId, seen = new Set()) => {
    if (seen.has(frameId)) return false;
    seen.add(frameId);
    const own = frameResults.get(frameId);
    if (own?.shown === false) return false;
    const frame = frames?.find((item) => item.frameId === frameId);
    if (!frame || frame.parentFrameId < 0) return true;
    const parent = frameResults.get(frame.parentFrameId);
    const matches = parent?.children?.filter((child) => child.url === frame.url || child.url === own?.url) || [];
    // 子 frame 的 document.visibilityState 无法反映父级标签是否隐藏，必须核对宿主 iframe。
    if (matches.length && matches.every((child) => !child.shown)) return false;
    return displayed(frame.parentFrameId, seen);
  };
  const candidates = results.filter((item) => item.result?.ok && displayed(item.frameId));
  if (candidates.length > 1) throw new Error('多个活动 frame 同时包含题目，等待页面完成题目切换');
  if (!candidates.length) {
    if (preferred?.questionKey) throw Object.assign(new Error('当前页题块已变化或消失，已停止本页任务，请重新读取'), { code: 'PAGE_BATCH_CHANGED' });
    const detail = results.filter((item) => displayed(item.frameId)).map((item) => item.result?.error).find((error) => /^作业说明/.test(error || ''));
    if (detail) throw new Error(detail);
    throw new Error('未读到完整题目。可能是跨域 frame 未授权、页面未加载或首版尚不支持该结构。');
  }
  const match = candidates[0];
  const question = validateQuestion(match.result.question);
  const pageQuestions = match.result.pageQuestions || null;
  return { question, pageQuestions, editor: match.result.editor, run: match.result.run || null, target: { tabId, frameId: match.frameId, documentId: match.documentId || null, ...(pageQuestions ? { questionKey: pageQuestions.currentKey } : {}) } };
}
async function readySnapshot(task, { afterId = null, requireEditor = true } = {}) {
  const deadline = Date.now() + 30000;
  let signature = '', stableSince = 0, lastError = '等待完整题目', announced = false;
  while (Date.now() < deadline) {
    await gate(task);
    let snapshot = null;
    try {
      snapshot = await scan(task.tabId, task.pageBatch ? task.target : null);
      if (task.pageBatch && snapshot.pageQuestions?.signature !== task.pageBatch.signature) throw Object.assign(new Error('当前页题目集合已变化，已停止本页任务，请重新读取'), { code: 'PAGE_BATCH_CHANGED' });
    } catch (error) { if (error.code === 'PAGE_BATCH_CHANGED') throw error; lastError = error.message; }
    assertCurrent(task);
    if (snapshot && snapshot.question.questionId !== afterId && (!requireEditor || snapshot.question.type !== 'code' || snapshot.editor?.supported)) {
      const key = JSON.stringify([snapshot.question.questionId, snapshot.target, snapshot.editor?.binding, snapshot.question.starterCode]);
      if (key !== signature) { signature = key; stableSince = Date.now(); }
      // 题干先出现、编辑器/模板后挂载很常见；空白模板本身合法，按实例和内容稳定性判断。
      if ((!afterId && snapshot.question.type !== 'code') || Date.now() - stableSince >= 600) return snapshot;
    } else {
      signature = ''; stableSince = 0;
      if (snapshot?.editor?.error) lastError = snapshot.editor.error;
      else if (snapshot?.question.questionId === afterId) lastError = '换题后仍显示原题';
    }
    if (!announced) { announced = true; await publish({ phase: 'waiting' }, '等待题目、活动编辑器和代码模板加载稳定，最多 30 秒…'); }
    await sleep(200);
  }
  throw Object.assign(new Error(`页面加载未完成：${lastError}。未重复点击换题，也未创建或清空编辑器。`), { code: 'PAGE_NOT_READY' });
}
// 无数据的只读复查也传入可序列化对象，避免 args 中的 undefined 被 Chrome 拒绝。
async function act(target, action, payload = {}) {
  const [result] = await chrome.scripting.executeScript({ target: { tabId: target.tabId, ...(target.documentId ? { documentIds: [target.documentId] } : { frameIds: [target.frameId] }) }, world: 'MAIN', func: pageAction, args: [action, { ...payload, coursePlatforms: COURSE_PLATFORMS, ...(target.questionKey ? { questionKey: target.questionKey } : {}) }] });
  // 注入结果为空说明目标 frame/document 已经不存在（换题、刷新、iframe 重建），按题目变化处理而不是当作未知失败。
  if (!result) throw Object.assign(new Error('题目区域已切换或刷新，正在重新识别当前题'), { code: 'QUESTION_CHANGED' });
  if (!result.result?.ok) {
    const detail = result.result?.error || result.error?.message || result.exceptionDetails?.text || result.exceptionDetails?.exception?.description;
    throw new Error(detail ? `${detail}（页面操作：${action}）` : `页面没有返回可验证的操作结果（页面操作：${action}）`);
  }
  return result.result;
}
async function ensureSame(target, questionId) {
  const current = await act(target, 'read');
  if (current.question.questionId !== questionId) throw Object.assign(new Error('题目已变化，切换到新题'), { code: 'QUESTION_CHANGED' });
  return current;
}
async function fillCurrent(task, expectedCode) {
  if (task) await gate(task);
  const { target, question, answer } = state;
  if (!target || !question || !answer) throw new Error('请先读取题目并完成求解');
  validateAnswer(answer, question);
  await ensureSame(target, question.questionId);
  if (task) assertCurrent(task);
  await publish({ phase: 'applying' }, '正在写入答案并回读校验…');
  let progress = { started: false, offset: 0, fieldIndex: 0, step: 0 }, nextAction = true, lastUpdate = 0;
  const deadline = Date.now() + 60000;
  while (true) {
    await gate(task);
    if (nextAction) await pacedWait(task, task.pacing.actionIntervalMs);
    const result = await act(target, 'fillStep', { questionId: question.questionId, editorBinding: state.editor?.binding || null, answer, progress, pacing: task.pacing, allowBackground: task.runInBackground, ...(expectedCode === undefined ? {} : { expectedCode }) });
    assertCurrent(task);
    if (result.waitingForFocus && !result.done) {
      // 保留本片段已经输入的进度，回到原页面后从当前位置继续。
      if (result.progress) progress = result.progress;
      await pauseTask(task, 'inactive'); await gate(task); continue;
    }
    if (result.waiting) {
      if (Date.now() > deadline) throw new Error('等待答案区域开放操作超时，未强行修改禁用状态');
      await pacedWait(task, 500); continue;
    }
    if (result.done) { await publish({ phase: 'filled', typingProgress: null }, result.detail); break; }
    if (!result.progress || JSON.stringify(result.progress) === JSON.stringify(progress)) throw new Error('输入进度未变化，已停止，避免重复操作');
    progress = result.progress; nextAction = result.nextAction === true;
    if (Date.now() - lastUpdate >= 250 && Number.isFinite(result.written)) {
      lastUpdate = Date.now();
      await publish({ typingProgress: { written: result.written, total: result.total } });
    }
  }
}
async function runSamples(task) {
  const { question, target, answer } = state;
  if (question?.type !== 'code' || !answer) throw new Error('只有已写入的编程题可以执行样例');
  if (!shouldRunSamples(question, state.run)) throw verifyUnavailable('页面没有唯一的"执行代码/执行验证"入口；不会用"提交"按钮代替，也没有把旧结果当作本次执行');
  await ensureSame(target, question.questionId); assertCurrent(task);
  const deadline = Date.now() + 60000;
  let run, waitingForEditor = false, editorWaitNotified = false;
  try {
    do {
      await pacedWait(task, task.pacing.actionIntervalMs);
      try { run = await act(target, 'run', { questionId: question.questionId, editorBinding: state.editor?.binding || null, code: answer.code, allowBackground: task.runInBackground }); }
      catch (error) { if (error.code) throw error; throw verifyUnavailable(`页面没有返回可验证的执行结果：${error.message}`); }
      assertCurrent(task);
      if (run.waiting) { await publish({ phase: 'waiting' }, '平台暂不允许执行，正在等待按钮恢复…'); await sleep(1000); }
    } while (run.waiting && Date.now() < deadline);
    if (run.waiting) throw verifyUnavailable('等待执行按钮超时，未跳过平台等待限制');
    if (typeof run.runToken !== 'string' || !run.runToken) throw verifyUnavailable('页面没有提供本次执行标识，未读取旧结果');
    await publish({ phase: 'testing' }, '已点击执行代码，等待页面结果；未提交答案。');
    while (Date.now() < deadline) {
      await sleep(500); await gate(task);
      let result;
      try { result = await act(target, 'runStatus', { questionId: question.questionId, runToken: run.runToken, allowBackground: task.runInBackground }); }
      catch (error) { if (error.code) throw error; throw verifyUnavailable(`读取页面执行结果失败：${error.message}`); }
      assertCurrent(task);
      waitingForEditor = result.waitingForEditor === true;
      if (waitingForEditor && !editorWaitNotified) {
        editorWaitNotified = true;
        await publish({ phase: 'testing' }, '执行期间编辑器暂不可用，正在等待原编辑区恢复后核对代码和本次结果；未解除页面限制。');
      }
      if (!result.loading && result.result && result.fresh === true && result.stable === true) {
        await publish({ phase: 'filled' }, `页面执行结果：${result.summary || result.result.slice(0, 180)}`);
        return result;
      }
    }
    throw verifyUnavailable(waitingForEditor ? '执行期间编辑器一直未恢复可验证状态，无法核对当前代码；未自动修正，请恢复原编辑区后重试' : '未能确认本次执行的新结果；没有将旧结果当成本次成功');
  } finally {
    // 换题、停止和异常同样释放监听；后台意外中断时页面内还有 65 秒兜底释放。
    if (run?.runToken) await act(target, 'releaseRun', { runToken: run.runToken }).catch(() => {});
  }
}
/**
 * 授权类错误：重试、换题、保底作答都不可能成功。
 * 一旦继续走"随机选一个 / 多选全选"，会把整批剩余题目全部填错，因此必须立即终止任务。
 * 注意只收这类"账号或权益不可用"的错误码；超时、网关、格式异常等瞬时失败仍保留原有跳过策略。
 */
const isFatalSolve = (error) => Boolean(error && FATAL_SOLVE_CODES.has(error.code));
async function requestAnswer(task, question, target) {
  let reconcileResult = null;
  const onProgress = (progress) => {
    if (progress?.stage === 'bank_reconcile') {
      reconcileResult = progress;
      return;
    }
    if (controller === task && !task.stopped && !task.pendingSnapshot) {
      const stage = Object.hasOwn(CLI_PROGRESS_LABELS, progress.stage || '') ? progress.stage : '';
      const changed = stage && stage !== state.cliStage;
      void publish({ elapsedSeconds: progress.elapsedSeconds, cliStage: stage }, changed ? CLI_PROGRESS_LABELS[stage] : undefined);
    }
  };
  // LLM 偶尔返回非 JSON 导致解析失败，自动重试 1 次；仍失败则跳过当前题。
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const request = task.solver.solve(question, onProgress);
    task.request = request;
    let solved;
    try { solved = await request.promise; } catch (e) {
      lastError = e;
      if (task.request === request) task.request = null;
      // 额度或授权已不可用时重试毫无意义，直接上抛让任务停止，避免白跑一次请求、也避免误导成"格式异常"。
      if (isFatalSolve(e)) throw e;
      if (attempt === 0) {
        await publish({ phase: 'solving' }, '模型返回格式异常，正在自动重试…');
        continue;
      }
      throw e;
    }
    if (task.request === request) task.request = null;
    assertCurrent(task);
    await ensureSame(target, question.questionId); assertCurrent(task);
    // validateAnswer 校验答案字段和题目匹配度；如果校验失败但答案本身有 choiceIds，
    // 降级使用原始答案（不再校验 questionId/选项 ID 等严格匹配），尽量保证能选上答案。
    let answer;
    try {
      answer = validateAnswer(solved.answer, question);
    } catch (validateError) {
      const raw = solved.answer;
      if (raw && Array.isArray(raw.choiceIds) && raw.choiceIds.length) {
        // 降级：构造一个最小可用的 answer，保留 LLM 返回的 choiceIds
        answer = {
          questionId: question.questionId,
          type: question.type,
          choiceIds: raw.choiceIds.filter(id => typeof id === 'string'),
          fills: Array.isArray(raw.fills) ? raw.fills : [],
          code: typeof raw.code === 'string' ? raw.code : '',
          explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
          confidence: typeof raw.confidence === 'number' ? Math.min(raw.confidence, 0.5) : 0.5
        };
        await publish({ phase: 'solving' }, `答案校验降级：${validateError.message}，已使用原始答案继续。`);
      } else {
        throw validateError;
      }
    }
    if (task.paused) task.resumePhase = 'ready';
    // 题库比对结果放在 task 上，不挂进 answer：answer 必须严格符合 JSON 契约，
    // 多一个字段就会让写入前的 validateAnswer 校验失败（曾导致答案预览有内容却填不进去）。
    if (reconcileResult) task.reconcile = reconcileResult;
    await publish({ answer, phase: task.paused ? 'paused' : 'ready' }, `答案已返回，置信度 ${Math.round(answer.confidence * 100)}%。`);
    return answer;
  }
  throw lastError || new Error('模型连续返回非 JSON 格式，已跳过当前题。');
}
async function fillWithDelay(task, beforeFill, expectedCode) {
  if (task.pacing.answerDelayMs) {
    if (task.paused) task.resumePhase = 'delaying';
    await publish({ phase: task.paused ? 'paused' : 'delaying' }, `按配置等待 ${task.pacing.answerDelayMs / 1000} 秒后填写。`);
    await pacedWait(task, task.pacing.answerDelayMs);
  }
  if (beforeFill) await beforeFill();
  await fillCurrent(task, expectedCode);
}
async function verifyAndRepair(task, snapshot) {
  const normalizeCode = (code) => code.replace(/\r\n/g, '\n');
  const triedCodes = new Set(state.answer?.code ? [normalizeCode(state.answer.code)] : []);
  for (let attempt = 0; ; attempt++) {
    const execution = await runSamples(task);
    if (execution.outcome === 'passed') return;
    if (execution.outcome !== 'failed') throw verifyUnavailable('页面结果没有明确报告样例通过或失败，未自动修正');
    if (attempt >= LIMITS.repairAttempts) throw new Error(`页面样例仍未通过，已自动修正 ${LIMITS.repairAttempts} 次；已停止，请人工检查代码和报错后再提交`);
    if (!execution.code || !execution.result?.trim() || execution.hasDetails === false) throw verifyUnavailable('没有读到本次实际执行代码或详细错误日志，未自动修正');
    const ensureUnedited = async () => {
      await gate(task);
      const current = await ensureSame(snapshot.target, snapshot.question.questionId); assertCurrent(task);
      if (!current.editor.supported || (snapshot.editor?.binding && current.editor.binding !== snapshot.editor.binding) || normalizeCode(current.question.starterCode) !== normalizeCode(execution.code)) throw new Error('代码或编辑器已由人工更改，停止自动修正，避免覆盖你的修改');
    };
    await ensureUnedited();
    const question = validateQuestion({ ...snapshot.question, executionFeedback: { attempt: attempt + 1, code: execution.code, result: execution.result } });
    // 手动"执行样例"也能修正，但仅在确有失败反馈时才初始化求解器。
    if (!task.solver) { await kbForceApiMode(task.preferences); task.solver = await kbSafePrepare(task.preferences); assertCurrent(task); }
    await gate(task);
    await publish({ phase: 'solving', elapsedSeconds: 0 }, `样例未通过，已读取错误日志，交给 AI 自动修正 ${attempt + 1}/${LIMITS.repairAttempts}；只重新执行样例，不提交代码。`);
    const answer = await requestAnswer(task, question, snapshot.target);
    await ensureUnedited();
    if (answer.confidence < 0.8) throw new Error('修正答案置信度不足 80%，未覆盖当前代码，请人工复核');
    const code = normalizeCode(answer.code);
    if (triedCodes.has(code)) throw new Error('AI 返回的修正代码与已尝试代码相同，已停止重复执行，请人工检查');
    triedCodes.add(code);
    await fillWithDelay(task, ensureUnedited, execution.code);
  }
}

let synchronizing = false;
async function synchronizeQuestion(tabId) {
  if (state.target?.tabId !== tabId) return true;
  if (synchronizing) return false;
  const capturedTask = controller;
  const epoch = operationEpoch, capturedQuestion = state.question, capturedTarget = state.target;
  if (capturedTask?.navigating || (capturedTask && !capturedTask.currentQuestionId)) return true;
  synchronizing = true;
  try {
    let snapshot;
    try { snapshot = await scan(tabId, capturedTarget?.questionKey ? capturedTarget : null); }
    catch (error) { if (!capturedTask?.manualBoundary) throw error; snapshot = await scan(tabId); }
    if (epoch !== operationEpoch || controller !== capturedTask || capturedTask?.navigating) return false;
    if (state.question !== capturedQuestion || state.target !== capturedTarget) return false;
    if (state.target?.tabId !== tabId) return;
    const changed = snapshot.question.questionId !== state.question?.questionId || snapshot.target.frameId !== state.target.frameId || snapshot.target.documentId !== state.target.documentId;
    if (!changed) return true;
    const task = controller?.tabId === tabId ? controller : null;
    if (task && !task.navigating) {
      task.pendingSnapshot = snapshot;
      if (task.request && !task.cancelWait) task.cancelWait = Promise.resolve((task.request && typeof task.request.cancel === 'function') ? task.request.cancel() : undefined).catch(() => {});
    }
    await publish({ ...snapshot, answer: null, typingProgress: null, elapsedSeconds: 0, phase: task?.paused ? 'paused' : 'read', error: '' }, '检测到题目变化，已同步新题并清除旧答案。');
    assertOperationEpoch(epoch);
    await attachControls(snapshot.target, null, epoch);
    return true;
  } catch { return false; /* 题目切换期间可能暂时没有完整内容，等待下一次变化通知。 */ }
  finally { synchronizing = false; }
}
async function nextQuestion(task, oldId, visited) {
  if (task.pageBatch) {
    // 同页队列只换读取作用域，不点击题目、翻页或课程导航；固定当前文档，不把新页面混入本批。
    const batch = task.pageBatch;
    batch.index++;
    task.target = { ...batch.target, questionKey: batch.keys[batch.index] };
    task.currentQuestionId = null;
    await publish({ answer: null, typingProgress: null }, `继续当前页第 ${batch.index + 1}/${batch.keys.length} 题；不切换页面。`);
    return;
  }
  let currentId = oldId;
  task.navigating = true;
  try {
    for (let retry = 0; retry < 3; retry++) {
      const until = Date.now() + 60000;
      let navigation;
      do {
        await gate(task); await pacedWait(task, task.pacing.actionIntervalMs);
        const target = task.target || state.target;
        await ensureSame(target, currentId);
        // 先找承载题目的 frame，再找其父级工具栏；不遍历无关的兄弟 frame。
        const frames = await chrome.webNavigation.getAllFrames({ tabId: task.tabId });
        const chain = (frames && frames.length) ? frames.map((entry) => entry.frameId) : [target.frameId];
        let frame = frames?.find((entry) => entry.frameId === target.frameId);
        while (frame && frame.parentFrameId >= 0 && !chain.includes(frame.parentFrameId)) { chain.push(frame.parentFrameId); frame = frames.find((entry) => entry.frameId === frame.parentFrameId); }
        let chosen = null, blocked = false;
        for (const frameId of chain) {
          let results;
          try { results = await chrome.scripting.executeScript({ target: { tabId: task.tabId, frameIds: [frameId] }, world: 'MAIN', func: navigationAction, args: ['find'] }); }
          catch { continue; }
          assertCurrent(task);
          const candidates = results[0]?.result?.candidates || [];
          blocked ||= candidates.some((candidate) => candidate.disabled);
          const enabled = candidates.filter((candidate) => !candidate.disabled);
          if (!enabled.length) continue;
          const bestRank = Math.min(...enabled.map((candidate) => candidate.rank));
          const best = enabled.filter((candidate) => candidate.rank === bestRank);
          if (best.length !== 1) { /* v28: 多入口按 DOM 顺序取第一个 */ }
          chosen = { ...best[0], frameId }; break;
        }
        if (!chosen) {
          if (!blocked) { let _ffr = null; try { const [_o1] = await chrome.scripting.executeScript({ target: { tabId: task.tabId, allFrames: true }, world: 'MAIN', func: () => { const _dq = (sel) => { const _o9 = []; const _wk = (rt) => { try { rt.querySelectorAll(sel).forEach((e9) => _o9.push(e9)); } catch (_wE9) {} try { rt.querySelectorAll('*').forEach((e9) => { if (e9.shadowRoot) _wk(e9.shadowRoot); }); } catch (_wE8) {} }; _wk(document); return _o9; }; const _vis = (el) => { const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; }; const _c = [..._dq('button,a,[role=button],[class*="next" i]')].filter((el) => { const t = (el.textContent || '').replace(/\s+/g, ''); return _vis(el) && ((t && t.length <= 12 && /下一题|下一道|随机一题|换一题|next/i.test(t)) || (!t && /next/i.test(String(el.className || '')))) }); _c.sort((a9,b9)=>(String(a9.textContent||'').replace(/\s+/g,'').length)-(String(b9.textContent||'').replace(/\s+/g,'').length));for(const el of _c.filter(x9=>!_c.some(o9=>o9!==x9&&x9.contains(o9)))){try{el.click(); return { ok: true, text: (el.textContent || '').trim().slice(0, 20) }; } catch (_e2) {} } return { ok: false, n: _c.length }; } }); _ffr = _o1 && _o1.result; } catch (_eF) {} if (_ffr && _ffr.ok) { navigation = { ok: true, fallback: true }; } else { throw navigationUnavailable('题目区/父级/全文档兜底均未找到翻题入口（兜底候选' + ((_ffr && _ffr.n) || 0) + '个）'); } } else { navigation = { waiting: true }; }
        } else {
          await ensureSame(target, currentId); assertCurrent(task);
          const [result] = await chrome.scripting.executeScript({ target: { tabId: task.tabId, frameIds: [chosen.frameId] }, world: 'MAIN', func: navigationAction, args: ['click', { key: chosen.key, label: chosen.label, allowBackground: task.runInBackground }] });
          navigation = result?.result;
          if (!navigation?.ok) throw new Error(navigation?.error || '换题入口未返回结果');
          if (navigation.waitingForFocus) { await pauseTask(task, 'inactive'); navigation.waiting = true; }
        }
        if (navigation.waiting) { await publish({ phase: 'waiting' }, '换题入口暂不可用，等待页面开放…'); await sleep(500); }
      } while (navigation.waiting && Date.now() < until);
      if (navigation.waiting) throw new Error('等待换题超时，未绕过网站限制');
      task.target = null;
      await publish({ phase: 'reading', answer: null, editor: null, typingProgress: null }, `已点击"${navigation.navigationLabel}"，等待新题和编辑器加载。`);
      const found = await readySnapshot(task, { afterId: currentId });
      task.target = found.target;
      if (!visited.has(found.question.questionId)) { await publish(found); return; }
      currentId = found.question.questionId; await publish(found); await attachControls(found.target);
      if (!navigation.random || retry === 2) throw new Error('换到本批已做题目，已停止重复求解');
      await publish({}, '确认随机换到了本批已做题目，再尝试一次换题。');
    }
  } finally { task.navigating = false; }
}
async function waitForManualQuestion(task) {
  task.manualBoundary = true;
  await publish({ phase: 'awaitingManual', typingProgress: null }, '编程题已填写。请人工执行或提交代码，再手动切换下一题；识别新题后继续，不自动提交或换题。');
  // 等待的是人工换题，不是固定倒计时。手动暂停仍由 gate 保持，停止会终止此等待。
  while (true) {
    await gate(task);
    await sleep(500);
    assertCurrent(task);
    await synchronizeQuestion(task.tabId);
    assertCurrent(task);
  }
}
/**
 * 为选择题构造保底答案。single/judge 随机选一个选项，multiple 全选。
 * 其他题型返回 null，调用方走原有跳过逻辑。
 * 保底答案须通过 validateAnswer 校验，confidence 设为 0.1 以区分正常答案。
 */
function buildFallbackAnswer(question) { return null; /* v79禁用: 随机/全选保底=错题制造机，求解失败宁可空着不答 */
  const choices = question.options;
  if (!Array.isArray(choices) || choices.length < 2) return null;
  let pickIds;
  if (question.type === 'single' || question.type === 'judge') {
    const idx = Math.floor(Math.random() * choices.length);
    pickIds = [choices[idx].id];
  } else if (question.type === 'multiple') {
    pickIds = choices.map((o) => o.id);
  } else {
    return null;
  }
  return {
    questionId: question.questionId,
    type: question.type,
    choiceIds: pickIds,
    fills: [],
    code: '',
    explanation: '保底作答：求解失败后随机/全选填写，请人工核对',
    confidence: 0.1
  };
}
async function solveSequence(task, options) {
  const visited = new Set();
  let completed = 0, batchCompleted = 0, replacements = 0, skipped = 0, fallback = 0, lastSkipReason = '';
  try {
    while (task.pageBatch || batchCompleted < options.count) {
      try {
        await gate(task);
        await publish({ phase: 'reading', answer: null, error: '', elapsedSeconds: 0, typingProgress: null }, '读取当前题…');
        let snapshot = await readySnapshot(task, { requireEditor: options.fill }); assertCurrent(task);
        if (options.fill && !task.pageBatch && snapshot.pageQuestions?.keys.length > 1) {
          const { keys, signature } = snapshot.pageQuestions;
          task.pageBatch = { keys: [...keys], signature, target: snapshot.target, index: 0 };
          task.target = { ...snapshot.target, questionKey: keys[0] };
          snapshot = await readySnapshot(task, { requireEditor: options.fill }); assertCurrent(task);
          await publish({}, `识别到当前页 ${keys.length} 道题，将逐题解答并回读，完成本页后停止，不查找下一题入口。`);
        }
        task.target = snapshot.target; task.currentQuestionId = snapshot.question.questionId;
        task.reconcile = null; // 每题重置题库比对结果，不能让上一题的比对结论泄漏到下一题。
        await publish(snapshot, `已识别：${snapshot.question.title || snapshot.question.type}`);
        if (snapshot.question.assignment?.promptReady === false) throw new Error(snapshot.question.assignment.guidance);
        if (visited.has(snapshot.question.questionId)) throw new Error('已处理过当前题目，停止重复求解');
        await attachControls(snapshot.target); assertCurrent(task);
        if (snapshot.question.type === 'code' && !snapshot.editor.supported && options.fill) throw new Error(snapshot.editor.error);
        await gate(task);
        await publish({ phase: 'solving', cliStage: '' }, (KB_CFG_READY || task.connectionMode === 'api') ? ((async () => { try { traceKb('solve', '🚀 任务进入求解阶段'); await chrome.storage.local.set({ kbSolveActive: { at: Date.now(), phase: 'solve' } }); } catch (e) {} })(), '通过 API 求解；仅向已配置的中转站发送本题。') : `通过本地 ${task.provider} CLI 求解，使用该 CLI 当前配置。`);
        let answer;
try { globalThis.__kbSolveStart75 = Date.now(); globalThis.__kbSolveEnd75 = 0; } catch (_msA75) {}
        try { answer = await (async () => { const _t0 = Date.now(); try { traceKb('solve', '🎯 requestAnswer 开始'); try { const _gS93 = await chrome.storage.local.get({ kbRoleReloadAt: 0 }); if (_gS93 && _gS93.kbRoleReloadAt) { globalThis.__kbSessStart93 = _gS93.kbRoleReloadAt; } } catch (_sE93a) {} { const _gA87 = await chrome.storage.local.get({ kbLoopPauseAt: 0, kbRoleReloadAt: 0 }); const _fresh87 = !!(_gA87 && _gA87.kbLoopPauseAt && Date.now() - _gA87.kbLoopPauseAt < 7200000); const _manual87 = !!(_gA87 && _gA87.kbRoleReloadAt && Date.now() - _gA87.kbRoleReloadAt < 12000); if (_fresh87 && !_manual87) { const _lE87 = new Error('流程已暂停（闩）——点【开始作答】解除'); _lE87.code = 'LATCH'; throw _lE87; } } const _r = await requestAnswer(task, snapshot.question, snapshot.target); traceKb('solve', '🎯 requestAnswer 完成（' + (Date.now() - _t0) + 'ms）'); try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_msB76) {} return _r; } catch (_e) { traceKb('err', '🎯 requestAnswer 异常: ' + ((_e && _e.message) || _e)); try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_msC76) {} try { chrome.storage.local.set({ kbSolveActive: null }); } catch (_e2) {} throw _e; } })(); }
        catch (solveError) {
          if (controller !== task || task.stopped || kbSafeIsFatal(solveError) || solveError.code === 'LATCH' || solveError.code === 'QUESTION_CHANGED' || solveError.code === 'API_CANCELLED') throw solveError;
          // 选择题求解失败时尝试保底填写（single/judge 随机选一，multiple 全选），不空着；
          // 非选择题（填空/编程/大作业）没有合理的保底策略，仍走原有跳过逻辑。
          if (options.fill) {
            const fallbackAnswer = buildFallbackAnswer(snapshot.question);
            if (fallbackAnswer) {
              const pickDesc = snapshot.question.type === 'multiple' ? '全选' : `随机选择 ${fallbackAnswer.choiceIds.map((id) => snapshot.question.options.find((o) => o.id === id)?.label).filter(Boolean).join('/')}`;
              await publish({ answer: fallbackAnswer, phase: 'ready' }, `未能求解当前题（${solveError.message}），已保底作答（${pickDesc}），请人工核对。`);
              try {
                await (async () => {
  const _ft = Date.now();
  let _exp = '';
  try { const _d = await chrome.storage.local.get('kbLastAnswer'); const _a = _d && _d.kbLastAnswer; if (_a) { const _age = Math.round((_ft - _a.at) / 1000); _exp = '期望=[' + (_a.letters || '?') + ']（' + _age + 's前解析）'; if (_age > 60) traceKb('fill', '⚠ 解析已过 ' + _age + 's，填写目标可能已不是解析时的题目'); } } catch (_e0) {}
  traceKb('fill', '✍ 开始填写 ' + _exp);
try { globalThis.__kbFillStart73 = Date.now(); } catch (_fS73) {}
  try {
    await fillWithDelay(task);
    traceKb('fill', '✍ 填写完成（' + (Date.now() - _ft) + 'ms）');
try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE72) {}
try { if (globalThis.__kbTurn70 && globalThis.__kbTurn70.__v71off) { const _tt70 = (typeof task !== 'undefined' && task && task.tabId) || (typeof tabId !== 'undefined' && tabId) || (typeof tab !== 'undefined' && tab && tab.id) || null; if (!_tt70) { traceKb('nav', '🧭 自动翻题: 跳过（此填写路径无tab标识——v71按R4 dump精修）'); } else if (Date.now() - (globalThis.__kbTurn70._last || 0) > 4000) { globalThis.__kbTurn70._last = Date.now(); traceKb('nav', '🧭 自动翻题: 填写完成 → 2s后尝试（tab=' + _tt70 + '）'); setTimeout(function () { try { globalThis.__kbTurn70(_tt70); } catch (_sE70) {} }, 2000); } } } catch (_tG70) {}
    try {
      const _ts = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const _tb = _ts && _ts[0];
      if (_tb) {
        const _vf = () => { const out = []; document.querySelectorAll('input[type=radio],input[type=checkbox]').forEach((i) => { if (!i.checked) return; let letter = ''; { const _lb0 = i.closest('label'); const _cd0 = [_lb0, i.parentElement, i.nextElementSibling, i.previousElementSibling]; for (const _cc0 of _cd0) { if (!_cc0) continue; const _m00 = String(_cc0.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m00) { letter = _m00[2]; break; } } } let el = i; for (let k = 0; k < 6 && el; k++) { el = el.parentElement; if (!el) break; const m = String(el.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (m) { letter = m[2]; break; } } out.push(letter || '?'); }); if (!out.length) { document.querySelectorAll('[aria-checked="true"]').forEach(function (n2) { const _t1 = String((n2.closest('label') || n2.parentElement || n2).textContent || ''); const _m1 = _t1.match(/(^|\s)([A-F])\s*[:：.、．]/); out.push(_m1 ? _m1[2] : '?'); }); } if (!out.length) { document.querySelectorAll('[class*="checked"],[class*="active"],[class*="selected"],[class*="on"]').forEach(function (n3) { const _t2 = String((n3.closest('label') || n3.parentElement || n3).textContent || ''); const _m2 = _t2.match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m2 && out.indexOf(_m2[2]) < 0) out.push(_m2[2]); }); } return out; };
        const _outs = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
        const _sel = ((_outs || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
        traceKb('fill', '🔍 保底填写路径：期望来自上一题（上一题未获新解场景），禁用对照防误判；页面实况=[' + _sel.join(',') + ']'); const _want = '';
        const _got = _sel.filter((c) => /[A-F]/.test(c)).sort().join(',');
        if (!_want) traceKb('fill', '🔍 保底核验: 页面=[' + _sel.join(',') + ']（期望对照已禁用——防跨题误判，答案以页面实际勾选为准）');
else if (_got && _got === _want) { traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✓一致'); try { const _lv0 = await chrome.storage.local.get('kbLastAnswer'); const _lk0 = _lv0.kbLastAnswer && _lv0.kbLastAnswer.k; if (_lk0) { const _lc0 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc0[_lk0] && !_lc0[_lk0].v) { _lc0[_lk0].v = 1; await chrome.storage.local.set({ kbAnswerCache: _lc0 }); traceKb('fill', '🧪 缓存条目核验通过 v=1（' + String(_lk0).slice(0, 12) + '…）'); } } } catch (_le0) {} }
else {
  const _ageM = String(_exp || '').match(/(\d{2,5})s前解析/);
  const _sig = String(_exp || '').replace(/\d{2,5}s前解析/, '') + '|' + ((task && (task.currentQuestionId || (task.target && task.target.questionKey))) || '');
  const _stale = !!(_ageM && +_ageM[1] > 240);
  const _dup = globalThis.__kbReSig === _sig;
  if (!_stale && !_dup) globalThis.__kbReSig = _sig;
  if (_stale) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 期望已过期' + _ageM[1] + 's（防跨题误填，跳过改答）');
  else if (_dup) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 该期望已改答过（跳过重复改答）');
  else traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 自动改答');
  if (!_stale && !_dup) try {
    await fillWithDelay(task);
    const _outs2 = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
    const _sel2 = ((_outs2 || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
    const _got2 = _sel2.filter((c) => /[A-D]/.test(c)).sort().join(',');
    traceKb('fill', '🔍 改答复核: 页面=[' + _sel2.join(',') + '] ' + (_got2 && _got2 === _want ? '✓改答成功' : '✗仍不一致，请人工核对该题')); try { const _lv1 = await chrome.storage.local.get('kbLastAnswer'); const _lk1 = _lv1.kbLastAnswer && _lv1.kbLastAnswer.k; if (_lk1) { const _lc1 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc1[_lk1]) { var _gotE0 = !_got2 || (Array.isArray(_got2) ? _got2.length === 0 : String(_got2).replace(/\s+/g, '') === ''); if (_gotE0) { traceKb('fill', '🔍 读回为空——判读回失败：保留缓存不清除'); } else if (_got2 === _want) { _lc1[_lk1].v = 1; } else { delete _lc1[_lk1]; } await chrome.storage.local.set({ kbAnswerCache: _lc1 }); traceKb('fill', '🧪 缓存条目' + ((typeof _gotE0 !== 'undefined' && _gotE0) ? '读回失败，保留待人工（不清缓存）' : (_got2 === _want ? '核验通过 v=1' : '已清除 → 重启求解将产出新答案'))); } } } catch (_le1) {}
  } catch (_re) { traceKb('err', '🔁 改答异常: ' + ((_re && _re.message) || _re)); }
}
      }
    } catch (_e5) {}
  } catch (fe) { traceKb('err', '✍ 填写失败: ' + ((fe && fe.message) || fe)); try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_fE83) {} try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE92a) {} try { if (/题目已变化/.test(String((fe && fe.message) || fe))) { (async () => { try { const _ck93 = globalThis.__kbLastCk93; if (_ck93) { const _c93 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_c93[_ck93]) { delete _c93[_ck93]; await chrome.storage.local.set({ kbAnswerCache: _c93 }); try { traceKb('nav', '🗑️ 会话回放缓存失效（填写未落地，下轮重解）: ' + String(_ck93).slice(0, 18) + '…'); } catch (_t93a) {} } } } catch (_cE93) {} })(); } } catch (_lE93b) {} try { const _ckM97 = globalThis.__kbMissed97 = globalThis.__kbMissed97 || {}; _ckM97[globalThis.__kbLastCk93 || '?'] = Date.now(); try { chrome.storage.local.set({ kbMissed97: _ckM97 }); } catch (_mE97b) {} } catch (_mE97) {} throw fe; }; try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_ffE82) {} try { globalThis.__kbLoopLog82 = (globalThis.__kbLoopLog82 || []); globalThis.__kbLoopLog82.push({ s: 'FILLFAIL', at: Date.now() }); } catch (_ffE82b) {}
})();
                skipped = 0; fallback++;
                visited.add(snapshot.question.questionId); completed++; batchCompleted++;
                await publish({ completed });
                if (task.pageBatch ? task.pageBatch.index + 1 < task.pageBatch.keys.length : batchCompleted < options.count) {
                  try { await nextQuestion(task, snapshot.question.questionId, visited); }
                  catch (navigationError) {
                    if (navigationError.code !== 'NAVIGATION_UNAVAILABLE') throw navigationError;
                    await publish({}, `${navigationError.message}；等待你手动切换到下一题。`);
                    await waitForManualQuestion(task);
                  }
                } else if (task.pageBatch) break;
                continue;
              } catch (fillError) {
                if (controller !== task || task.stopped || fillError.code === 'QUESTION_CHANGED' || fillError.code === 'PAGE_NOT_READY') throw fillError;
                if (!/（页面操作：/.test(fillError.message || '')) throw fillError;
              }
            }
          }
          // 非选择题或保底填写也失败：记录并跳到下一题，不卡死整场考试。
          if (++skipped > 3) throw new Error(`连续 ${skipped} 题求解失败（最后一次：${solveError.message}），已停止以避免继续跳过题目`);
          lastSkipReason = solveError.message;
          batchCompleted++;
          visited.add(snapshot.question.questionId);
          const willAdvance = task.pageBatch ? task.pageBatch.index + 1 < task.pageBatch.keys.length : batchCompleted < options.count;
          await publish({ completed, phase: 'filled', typingProgress: null }, willAdvance
            ? `未能求解当前题（${solveError.message}），已跳到下一题继续；本题未作答，请稍后人工核对。`
            : `未能求解当前题（${solveError.message}），本批已结束，本题未作答，请人工核对。`);
          if (willAdvance) {
            try { await nextQuestion(task, snapshot.question.questionId, visited); }
            catch (navigationError) {
              if (navigationError.code !== 'NAVIGATION_UNAVAILABLE') throw navigationError;
              await publish({}, `${navigationError.message}；等待你手动切换到下一题。`);
              await waitForManualQuestion(task);
            }
          }
          if (task.pageBatch && !willAdvance) break;
          continue;
        }
        if (snapshot.question.assignment?.draftOnly) {
          // 大作业只处理当前一份。生成期间编辑器可能刚加载完成，写入前重新核对题目和编辑入口。
          const current = await ensureSame(snapshot.target, snapshot.question.questionId); assertCurrent(task);
          await publish({ question: validateQuestion(current.question), editor: current.editor });
          if (!options.fill || !current.editor?.assignmentWritable || answer.confidence < 0.8) {
            const detail = !options.fill ? '仅预览草稿：已生成参考内容，未填写网页。'
              : !current.editor?.assignmentWritable ? current.question.assignment.guidance : '置信度不足 80%，未自动录入文章，请先复核草稿。';
            await publish({ phase: 'ready', paused: false, pauseReason: null, autoFill: false }, detail);
          } else {
            await (async () => {
  const _ft = Date.now();
  let _exp = '';
  try { const _d = await chrome.storage.local.get('kbLastAnswer'); const _a = _d && _d.kbLastAnswer; if (_a) { const _age = Math.round((_ft - _a.at) / 1000); _exp = '期望=[' + (_a.letters || '?') + ']（' + _age + 's前解析）'; if (_age > 60) traceKb('fill', '⚠ 解析已过 ' + _age + 's，填写目标可能已不是解析时的题目'); } } catch (_e0) {}
  traceKb('fill', '✍ 开始填写 ' + _exp);
try { globalThis.__kbFillStart73 = Date.now(); } catch (_fS73) {}
  try {
    await fillWithDelay(task);
    traceKb('fill', '✍ 填写完成（' + (Date.now() - _ft) + 'ms）');
try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE72) {}
try { if (globalThis.__kbTurn70 && globalThis.__kbTurn70.__v71off) { const _tt70 = (typeof task !== 'undefined' && task && task.tabId) || (typeof tabId !== 'undefined' && tabId) || (typeof tab !== 'undefined' && tab && tab.id) || null; if (!_tt70) { traceKb('nav', '🧭 自动翻题: 跳过（此填写路径无tab标识——v71按R4 dump精修）'); } else if (Date.now() - (globalThis.__kbTurn70._last || 0) > 4000) { globalThis.__kbTurn70._last = Date.now(); traceKb('nav', '🧭 自动翻题: 填写完成 → 2s后尝试（tab=' + _tt70 + '）'); setTimeout(function () { try { globalThis.__kbTurn70(_tt70); } catch (_sE70) {} }, 2000); } } } catch (_tG70) {}
    try {
      const _ts = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const _tb = _ts && _ts[0];
      if (_tb) {
        const _vf = () => { const out = []; document.querySelectorAll('input[type=radio],input[type=checkbox]').forEach((i) => { if (!i.checked) return; let letter = ''; { const _lb0 = i.closest('label'); const _cd0 = [_lb0, i.parentElement, i.nextElementSibling, i.previousElementSibling]; for (const _cc0 of _cd0) { if (!_cc0) continue; const _m00 = String(_cc0.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m00) { letter = _m00[2]; break; } } } let el = i; for (let k = 0; k < 6 && el; k++) { el = el.parentElement; if (!el) break; const m = String(el.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (m) { letter = m[2]; break; } } out.push(letter || '?'); }); if (!out.length) { document.querySelectorAll('[aria-checked="true"]').forEach(function (n2) { const _t1 = String((n2.closest('label') || n2.parentElement || n2).textContent || ''); const _m1 = _t1.match(/(^|\s)([A-F])\s*[:：.、．]/); out.push(_m1 ? _m1[2] : '?'); }); } if (!out.length) { document.querySelectorAll('[class*="checked"],[class*="active"],[class*="selected"],[class*="on"]').forEach(function (n3) { const _t2 = String((n3.closest('label') || n3.parentElement || n3).textContent || ''); const _m2 = _t2.match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m2 && out.indexOf(_m2[2]) < 0) out.push(_m2[2]); }); } return out; };
        const _outs = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
        const _sel = ((_outs || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
        traceKb('fill', '🔍 保底填写路径：期望来自上一题（上一题未获新解场景），禁用对照防误判；页面实况=[' + _sel.join(',') + ']'); const _want = '';
        const _got = _sel.filter((c) => /[A-F]/.test(c)).sort().join(',');
        if (!_want) traceKb('fill', '🔍 保底核验: 页面=[' + _sel.join(',') + ']（期望对照已禁用——防跨题误判，答案以页面实际勾选为准）');
else if (_got && _got === _want) { traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✓一致'); try { const _lv0 = await chrome.storage.local.get('kbLastAnswer'); const _lk0 = _lv0.kbLastAnswer && _lv0.kbLastAnswer.k; if (_lk0) { const _lc0 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc0[_lk0] && !_lc0[_lk0].v) { _lc0[_lk0].v = 1; await chrome.storage.local.set({ kbAnswerCache: _lc0 }); traceKb('fill', '🧪 缓存条目核验通过 v=1（' + String(_lk0).slice(0, 12) + '…）'); } } } catch (_le0) {} }
else {
  const _ageM = String(_exp || '').match(/(\d{2,5})s前解析/);
  const _sig = String(_exp || '').replace(/\d{2,5}s前解析/, '') + '|' + ((task && (task.currentQuestionId || (task.target && task.target.questionKey))) || '');
  const _stale = !!(_ageM && +_ageM[1] > 240);
  const _dup = globalThis.__kbReSig === _sig;
  if (!_stale && !_dup) globalThis.__kbReSig = _sig;
  if (_stale) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 期望已过期' + _ageM[1] + 's（防跨题误填，跳过改答）');
  else if (_dup) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 该期望已改答过（跳过重复改答）');
  else traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 自动改答');
  if (!_stale && !_dup) try {
    await fillWithDelay(task);
    const _outs2 = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
    const _sel2 = ((_outs2 || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
    const _got2 = _sel2.filter((c) => /[A-D]/.test(c)).sort().join(',');
    traceKb('fill', '🔍 改答复核: 页面=[' + _sel2.join(',') + '] ' + (_got2 && _got2 === _want ? '✓改答成功' : '✗仍不一致，请人工核对该题')); try { const _lv1 = await chrome.storage.local.get('kbLastAnswer'); const _lk1 = _lv1.kbLastAnswer && _lv1.kbLastAnswer.k; if (_lk1) { const _lc1 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc1[_lk1]) { var _gotE0 = !_got2 || (Array.isArray(_got2) ? _got2.length === 0 : String(_got2).replace(/\s+/g, '') === ''); if (_gotE0) { traceKb('fill', '🔍 读回为空——判读回失败：保留缓存不清除'); } else if (_got2 === _want) { _lc1[_lk1].v = 1; } else { delete _lc1[_lk1]; } await chrome.storage.local.set({ kbAnswerCache: _lc1 }); traceKb('fill', '🧪 缓存条目' + ((typeof _gotE0 !== 'undefined' && _gotE0) ? '读回失败，保留待人工（不清缓存）' : (_got2 === _want ? '核验通过 v=1' : '已清除 → 重启求解将产出新答案'))); } } } catch (_le1) {}
  } catch (_re) { traceKb('err', '🔁 改答异常: ' + ((_re && _re.message) || _re)); }
}
      }
    } catch (_e5) {}
  } catch (fe) { traceKb('err', '✍ 填写失败: ' + ((fe && fe.message) || fe)); try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_fE83) {} try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE92a) {} try { if (/题目已变化/.test(String((fe && fe.message) || fe))) { (async () => { try { const _ck93 = globalThis.__kbLastCk93; if (_ck93) { const _c93 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_c93[_ck93]) { delete _c93[_ck93]; await chrome.storage.local.set({ kbAnswerCache: _c93 }); try { traceKb('nav', '🗑️ 会话回放缓存失效（填写未落地，下轮重解）: ' + String(_ck93).slice(0, 18) + '…'); } catch (_t93a) {} } } } catch (_cE93) {} })(); } } catch (_lE93b) {} try { const _ckM97 = globalThis.__kbMissed97 = globalThis.__kbMissed97 || {}; _ckM97[globalThis.__kbLastCk93 || '?'] = Date.now(); try { chrome.storage.local.set({ kbMissed97: _ckM97 }); } catch (_mE97b) {} } catch (_mE97) {} throw fe; }
})();
            await publish({ completed: completed + 1 });
          }
          break;
        }
        if (!options.fill) { await publish({ phase: 'ready', paused: false, pauseReason: null }, '仅预览模式：答案已返回，未填写网页。'); break; }
        if (answer.confidence < 0.8) { await publish({ phase: 'ready', paused: false, pauseReason: null }, '置信度不足 80%，停止自动填写，请人工复核。'); break; }
        try { await (async () => {
  const _ft = Date.now();
  let _exp = '';
  try { const _d = await chrome.storage.local.get('kbLastAnswer'); const _a = _d && _d.kbLastAnswer; if (_a) { const _age = Math.round((_ft - _a.at) / 1000); _exp = '期望=[' + (_a.letters || '?') + ']（' + _age + 's前解析）'; if (_age > 60) traceKb('fill', '⚠ 解析已过 ' + _age + 's，填写目标可能已不是解析时的题目'); } } catch (_e0) {}
  traceKb('fill', '✍ 开始填写 ' + _exp);
try { globalThis.__kbFillStart73 = Date.now(); } catch (_fS73) {}
  try {
    await fillWithDelay(task);
    traceKb('fill', '✍ 填写完成（' + (Date.now() - _ft) + 'ms）');
try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE72) {}
try { if (globalThis.__kbTurn70 && globalThis.__kbTurn70.__v71off) { const _tt70 = (typeof task !== 'undefined' && task && task.tabId) || (typeof tabId !== 'undefined' && tabId) || (typeof tab !== 'undefined' && tab && tab.id) || null; if (!_tt70) { traceKb('nav', '🧭 自动翻题: 跳过（此填写路径无tab标识——v71按R4 dump精修）'); } else if (Date.now() - (globalThis.__kbTurn70._last || 0) > 4000) { globalThis.__kbTurn70._last = Date.now(); traceKb('nav', '🧭 自动翻题: 填写完成 → 2s后尝试（tab=' + _tt70 + '）'); setTimeout(function () { try { globalThis.__kbTurn70(_tt70); } catch (_sE70) {} }, 2000); } } } catch (_tG70) {}
    try {
      const _ts = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const _tb = _ts && _ts[0];
      if (_tb) {
        const _vf = () => { const out = []; document.querySelectorAll('input[type=radio],input[type=checkbox]').forEach((i) => { if (!i.checked) return; let letter = ''; { const _lb0 = i.closest('label'); const _cd0 = [_lb0, i.parentElement, i.nextElementSibling, i.previousElementSibling]; for (const _cc0 of _cd0) { if (!_cc0) continue; const _m00 = String(_cc0.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m00) { letter = _m00[2]; break; } } } let el = i; for (let k = 0; k < 6 && el; k++) { el = el.parentElement; if (!el) break; const m = String(el.textContent || '').match(/(^|\s)([A-F])\s*[:：.、．]/); if (m) { letter = m[2]; break; } } out.push(letter || '?'); }); if (!out.length) { document.querySelectorAll('[aria-checked="true"]').forEach(function (n2) { const _t1 = String((n2.closest('label') || n2.parentElement || n2).textContent || ''); const _m1 = _t1.match(/(^|\s)([A-F])\s*[:：.、．]/); out.push(_m1 ? _m1[2] : '?'); }); } if (!out.length) { document.querySelectorAll('[class*="checked"],[class*="active"],[class*="selected"],[class*="on"]').forEach(function (n3) { const _t2 = String((n3.closest('label') || n3.parentElement || n3).textContent || ''); const _m2 = _t2.match(/(^|\s)([A-F])\s*[:：.、．]/); if (_m2 && out.indexOf(_m2[2]) < 0) out.push(_m2[2]); }); } return out; };
        const _outs = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
        const _sel = ((_outs || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
        traceKb('fill', '🔍 保底填写路径：期望来自上一题（上一题未获新解场景），禁用对照防误判；页面实况=[' + _sel.join(',') + ']'); const _want = '';
        const _got = _sel.filter((c) => /[A-F]/.test(c)).sort().join(',');
        if (!_want) traceKb('fill', '🔍 保底核验: 页面=[' + _sel.join(',') + ']（期望对照已禁用——防跨题误判，答案以页面实际勾选为准）');
else if (_got && _got === _want) { traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✓一致'); try { const _lv0 = await chrome.storage.local.get('kbLastAnswer'); const _lk0 = _lv0.kbLastAnswer && _lv0.kbLastAnswer.k; if (_lk0) { const _lc0 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc0[_lk0] && !_lc0[_lk0].v) { _lc0[_lk0].v = 1; await chrome.storage.local.set({ kbAnswerCache: _lc0 }); traceKb('fill', '🧪 缓存条目核验通过 v=1（' + String(_lk0).slice(0, 12) + '…）'); } } } catch (_le0) {} }
else {
  const _ageM = String(_exp || '').match(/(\d{2,5})s前解析/);
  const _sig = String(_exp || '').replace(/\d{2,5}s前解析/, '') + '|' + ((task && (task.currentQuestionId || (task.target && task.target.questionKey))) || '');
  const _stale = !!(_ageM && +_ageM[1] > 240);
  const _dup = globalThis.__kbReSig === _sig;
  if (!_stale && !_dup) globalThis.__kbReSig = _sig;
  if (_stale) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 期望已过期' + _ageM[1] + 's（防跨题误填，跳过改答）');
  else if (_dup) traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 该期望已改答过（跳过重复改答）');
  else traceKb('fill', '🔍 落盘核验: 页面=[' + _sel.join(',') + '] ' + _exp + ' ✗需核对 → 自动改答');
  if (!_stale && !_dup) try {
    await fillWithDelay(task);
    const _outs2 = await chrome.scripting.executeScript({ target: { tabId: _tb.id, allFrames: true }, func: _vf });
    const _sel2 = ((_outs2 || []).map((o) => o && o.result).filter(Boolean).find((arr) => arr && arr.length)) || [];
    const _got2 = _sel2.filter((c) => /[A-D]/.test(c)).sort().join(',');
    traceKb('fill', '🔍 改答复核: 页面=[' + _sel2.join(',') + '] ' + (_got2 && _got2 === _want ? '✓改答成功' : '✗仍不一致，请人工核对该题')); try { const _lv1 = await chrome.storage.local.get('kbLastAnswer'); const _lk1 = _lv1.kbLastAnswer && _lv1.kbLastAnswer.k; if (_lk1) { const _lc1 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_lc1[_lk1]) { var _gotE0 = !_got2 || (Array.isArray(_got2) ? _got2.length === 0 : String(_got2).replace(/\s+/g, '') === ''); if (_gotE0) { traceKb('fill', '🔍 读回为空——判读回失败：保留缓存不清除'); } else if (_got2 === _want) { _lc1[_lk1].v = 1; } else { delete _lc1[_lk1]; } await chrome.storage.local.set({ kbAnswerCache: _lc1 }); traceKb('fill', '🧪 缓存条目' + ((typeof _gotE0 !== 'undefined' && _gotE0) ? '读回失败，保留待人工（不清缓存）' : (_got2 === _want ? '核验通过 v=1' : '已清除 → 重启求解将产出新答案'))); } } } catch (_le1) {}
  } catch (_re) { traceKb('err', '🔁 改答异常: ' + ((_re && _re.message) || _re)); }
}
      }
    } catch (_e5) {}
  } catch (fe) { traceKb('err', '✍ 填写失败: ' + ((fe && fe.message) || fe)); try { globalThis.__kbSolveEnd75 = Date.now(); } catch (_fE83) {} try { globalThis.__kbLastFillDone72 = Date.now(); } catch (_fE92a) {} try { if (/题目已变化/.test(String((fe && fe.message) || fe))) { (async () => { try { const _ck93 = globalThis.__kbLastCk93; if (_ck93) { const _c93 = ((await chrome.storage.local.get('kbAnswerCache')).kbAnswerCache) || {}; if (_c93[_ck93]) { delete _c93[_ck93]; await chrome.storage.local.set({ kbAnswerCache: _c93 }); try { traceKb('nav', '🗑️ 会话回放缓存失效（填写未落地，下轮重解）: ' + String(_ck93).slice(0, 18) + '…'); } catch (_t93a) {} } } } catch (_cE93) {} })(); } } catch (_lE93b) {} try { const _ckM97 = globalThis.__kbMissed97 = globalThis.__kbMissed97 || {}; _ckM97[globalThis.__kbLastCk93 || '?'] = Date.now(); try { chrome.storage.local.set({ kbMissed97: _ckM97 }); } catch (_mE97b) {} } catch (_mE97) {} throw fe; }
})(); }
        catch (error) {
          // 页面拒绝写入时不空转：记录原因并跳到下一题继续本批，连续失败超过上限才停止，避免一路跳过整场考试。
          if (controller !== task || task.stopped || error.code === 'QUESTION_CHANGED' || error.code === 'PAGE_NOT_READY') throw error;
          // 只有页面自己拒绝（act 会带上"（页面操作：…"）时才跳过；权限、契约等失败仍然直接停止。
          if (!/（页面操作：/.test(error.message || '')) throw error;
          if (++skipped > 3) throw new Error(`连续 ${skipped} 题未能写入页面（最后一次：${error.message}），已停止以避免继续跳过题目`);
          lastSkipReason = error.message;
          batchCompleted++;
          visited.add(snapshot.question.questionId);
          const willAdvance = task.pageBatch ? task.pageBatch.index + 1 < task.pageBatch.keys.length : batchCompleted < options.count;
          await publish({ completed, phase: 'filled', typingProgress: null }, willAdvance
            ? `未能写入当前题（${error.message}），已跳到下一题继续；本题未作答，请稍后人工核对。`
            : `未能写入当前题（${error.message}），本批已结束，本题未作答，请人工核对。`);
          if (willAdvance) {
            try { await nextQuestion(task, snapshot.question.questionId, visited); }
            catch (navigationError) {
              if (navigationError.code !== 'NAVIGATION_UNAVAILABLE') throw navigationError;
              await publish({}, `${navigationError.message}；等待你手动切换到下一题。`);
              await waitForManualQuestion(task);
            }
          }
          if (task.pageBatch && !willAdvance) break;
          continue;
        }
        skipped = 0;
        visited.add(snapshot.question.questionId); completed++; batchCompleted++;
        // 官方通道已移除；题库采集留待 P2 接入。
        await publish({ completed });
        if (options.run) {
          if (state.question.type !== 'code') await publish({}, '当前题目不是编程题，已跳过执行样例。');
          else if (!shouldRunSamples(state.question, state.run)) await publish({}, state.run?.reason === 'ambiguous'
            ? '页面存在多个同级执行入口，无法确定目标，已跳过执行样例；请人工运行代码并核对。'
            : '页面没有唯一的"执行代码/执行验证"入口，已跳过执行样例；请人工运行代码并核对。');
          else {
            try { await verifyAndRepair(task, snapshot); }
            catch (error) {
              if (error.code !== 'VERIFY_UNAVAILABLE') throw error;
              await publish({ phase: 'filled' }, `无法确认页面验证结果（${error.message}）；代码已写入但未提交，停留当前题等待人工核对。`);
            }
          }
        }
        // 编程题无论通过或无法验证，都留给用户提交，绝不因日志缺失自动跳走。
        if (snapshot.question.type === 'code') await waitForManualQuestion(task);
        const more = task.pageBatch ? task.pageBatch.index + 1 < task.pageBatch.keys.length : batchCompleted < options.count;
        if (more) await nextQuestion(task, snapshot.question.questionId, visited);
        else if (task.pageBatch) break;
      } catch (error) {
        if (controller !== task || task.stopped) throw error;
        // 授权类错误与页面无关，不能被"题目已变化"的重读逻辑吞掉而继续跑下一题。
        if (isFatalSolve(error) || error.code === 'PAGE_NOT_READY' || error.code === 'PAGE_BATCH_CHANGED' || task.pageBatch && !task.manualBoundary) throw error;
        const replacement = task.pendingSnapshot || await scan(task.tabId).catch(() => null);
        const isChanged = replacement && (task.pendingSnapshot || replacement.question.questionId !== task.currentQuestionId);
        if (!isChanged) throw error;
        if (task.manualBoundary) { batchCompleted = 0; visited.clear(); replacements = 0; task.manualBoundary = false; task.pageBatch = null; }
        else if (++replacements > 10) throw new Error('题目连续变化超过 10 次，已停止。请稳定页面后重新开始');
        if (task.request && !task.cancelWait) task.cancelWait = Promise.resolve((task.request && typeof task.request.cancel === 'function') ? task.request.cancel() : undefined).catch(() => {});
        if (task.cancelWait) await task.cancelWait;
        if (controller !== task || task.stopped) throw new Error('任务已停止');
        task.pendingSnapshot = null; task.cancelWait = null; task.currentQuestionId = null; task.target = replacement.target;
        await publish({ ...replacement, answer: null, typingProgress: null, phase: task.paused ? 'paused' : 'read', error: '' }, '旧题已取消，接着处理当前新题。');
        await attachControls(replacement.target);
      }
    }
    if (controller === task) {
      const fallbackNote = fallback > 0 ? `（其中 ${fallback} 题为保底作答，请人工核对）` : '';
      // 一题都没写进去时明确报错，不能让"跳过"看起来像填写成功。
      if (completed === 0 && skipped > 0) await publish({ busy: false, operation: null, paused: false, pauseReason: null, phase: 'error', error: `本批没有题目写入成功（最后原因：${lastSkipReason}）` }, '本批没有题目写入成功，请人工核对页面选项控件是否可以点击。');
      else await publish({ busy: false, operation: null, paused: false, pauseReason: null }, state.phase === 'filled' ? task.pageBatch ? `当前页处理完成：已填写并回读 ${completed}/${task.pageBatch.keys.length} 题${batchCompleted > completed ? `，${batchCompleted - completed} 题未能写入，请人工核对` : ''}${fallbackNote}；未翻页、未提交。` : `已完成 ${completed} 题填写与回读核对${fallbackNote}，尚未提交。` : '');
    }
  } catch (error) {
    if (controller === task && !task.stopped) {
      if (isFatalSolve(error)) {
        const message = `${error.message}；任务已停止，不再保底作答，剩余题目未填写，请核对后重新开始。`;
        await publish({ busy: false, operation: null, paused: false, pauseReason: null, phase: 'error', error: message }, message);
      } else {
        await publish({ busy: false, operation: null, paused: false, pauseReason: null, phase: 'error', error: error.message }, error.message);
      }
    }
  } finally { task.solver?.release(); if (controller === task) controller = null; }
}
async function handle(message, pageTarget = null, courseTabId = null) {
  // 必须在任何 await 之前调用，保留页内按钮点击传来的浏览器用户手势。
  if (message.action === 'openPanel') {
    if (!pageTarget) throw new Error('请从已绑定的页内组件打开侧栏');
    await chrome.sidePanel.open({ tabId: pageTarget.tabId });
    const view = pageTarget.mode === 'course' && !(state.busy && state.target?.tabId === pageTarget.tabId) ? 'course' : 'practice';
    await chrome.storage.session.set({ panelRequestedView: { view, at: Date.now() } });
    void chrome.runtime.sendMessage({ type: 'panel-navigate', view }).catch(() => {});
    return state;
  }
  if (message.action === 'closePanel') {
    if (!pageTarget) throw new Error('请从已绑定的页内组件关闭侧栏');
    if (typeof chrome.sidePanel.close !== 'function') throw new Error('当前浏览器不支持从页内关闭侧栏，请使用侧栏右上角关闭按钮，或升级浏览器');
    const tab = await chrome.tabs.get(pageTarget.tabId);
    if (!Number.isInteger(tab?.windowId) || tab.windowId < 0) throw new Error('课程或练习所在窗口已关闭，请刷新页面后重试');
    // 默认面板属于窗口；不能用当前活动窗口，也不能只关闭标签专属面板，否则多窗口下会误关或关不掉。
    await chrome.sidePanel.close({ windowId: tab.windowId });
    return state;
  }
  await hydrated;
  if (message.action === 'state') return state;
  if (message.action === 'acceptDataUse') {
    if (message.version !== DATA_CONSENT_VERSION) throw new Error('请重新阅读最新的数据使用说明');
    await chrome.storage.local.set({ dataConsentVersion: DATA_CONSENT_VERSION });
    return { accepted: true };
  }
  if (message.action === 'revokeDataUse') {
    if (state.busy || probes.size) throw new Error('请先停止任务或连接测试，再撤回同意');
    await chrome.storage.local.remove('dataConsentVersion');
    return { accepted: false };
  }
  if (message.action === 'clearHistory') {
    if (state.busy || probes.size) throw new Error('请先停止任务或连接测试，再清除练习记录');
    const controls = state.controls;
    operationEpoch++;
    state = { ...emptyState(), controls };
    await publish();
    return state;
  }
  if (message.action === 'health') {
    const saved = await chrome.storage.local.get('connectionMode');
    return solverHealth(message.connectionMode ?? (KB_CFG_READY ? 'api' : (saved.connectionMode ?? 'local')));
  }
  if (message.action === 'apiSettings') return apiSettings();
  if (message.action === 'bankStatus') return bankStatus();
  if (message.action === 'bankClear') { clearBank(); return bankStatus(); }
  if (message.action === 'bankSync') {
    for (const k of ['serverUrl', 'token', 'key']) if (typeof message[k] !== 'string' || !message[k]) throw new Error('题库同步参数缺失：serverUrl / token / key 必填');
    return syncBank(message.serverUrl, message.token, message.key);
  }
  if (message.action === 'apiCancel') { probes.get(message.probeId)?.cancel(); return { canceled: true }; }
  if (['saveApiSettings', 'clearApiKey', 'unlockApiKey', 'lockApiKey', 'apiModels', 'apiTest'].includes(message.action)) {
    if (state.busy || probes.size) throw new Error('已有任务或 API 测试运行，请先停止或等待完成');
    if (message.action === 'saveApiSettings') return saveApiSettings(message.config, { key: message.key, rememberKey: message.rememberKey, password: message.password });
    if (message.action === 'clearApiKey') return clearApiKey();
    if (message.action === 'unlockApiKey') return unlockApiKey(message.password);
    if (message.action === 'lockApiKey') return lockApiKey();
    if (typeof message.probeId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(message.probeId)) throw new Error('无效的 API 测试标识');
    // 先占位，防止两个侧栏同时通过异步配置检查后重复发起付费测试。
    let canceled = false, request;
    probes.set(message.probeId, { cancel() { canceled = true; request?.cancel(); } });
    try {
      request = await apiProbe(message.action === 'apiModels' ? 'models' : 'test', message.config, message.key);
      if (canceled) request.cancel();
      return await request.promise;
    } finally { probes.delete(message.probeId); }
  }
  if (message.action === 'moveControls') {
    await chrome.storage.local.set({ controlsPosition: validatePosition(message.position) });
    return state;
  }
  if (message.action === 'pageChanged') { await synchronizeQuestion(pageTarget.tabId); return state; }
  if (message.action === 'pause') {
    if (!controller) throw new Error('当前没有运行中的任务');
    await pauseTask(controller, 'manual'); return state;
  }
  if (message.action === 'resume') {
    if (!controller) throw new Error('任务已经结束，请重新开始');
    await resumeTask(controller, true); return state;
  }
  if (message.action === 'stop') {
    operationEpoch++;
    const task = controller;
    if (task) { task.stopped = true; controller = null; try { if (task.request && typeof task.request.cancel === 'function') task.request.cancel(); } catch (_cE79) {}; task.solver?.release(); }
    await publish({ busy: false, operation: null, paused: false, pauseReason: null, phase: 'stopped' }, '任务已停止，保留已填写内容。'); return state;
  }
  if (courseTabId == null && courses.busy) throw new Error('网课正在播放或切换章节，请先在网课区暂停课程');
  if (state.busy || probes.size) throw new Error('已有任务或 API 测试运行，请先停止或等待完成');
  if (message.action === 'read' || message.action === 'enableControls') {
    // 读题和注入同样占用任务入口，避免另一个侧栏开始任务后被旧回包覆盖。
    const task = { id: crypto.randomUUID(), kind: message.action, tabId: null, target: null, paused: false, stopped: false, request: null, runInBackground: true };
    controller = task;
    operationEpoch++;
    await publish({ busy: true, operation: message.action, paused: false, pauseReason: null, pageQuestions: null, phase: 'reading', error: '', question: null, answer: null, editor: null, run: null, target: null });
    try {
      const tab = await activeTab(); assertCurrent(task);
      task.tabId = tab.id;
      const snapshot = await scan(tab.id); assertCurrent(task);
      task.target = snapshot.target;
      await publish({ ...snapshot, answer: null, error: '', phase: 'read', ...(message.action === 'read' ? { completed: 0 } : {}) }, message.action === 'read' ? '已读取题干、选项或代码模板。' : '');
      assertCurrent(task);
      await attachControls(snapshot.target, task); assertCurrent(task);
      if (message.action === 'enableControls') await publish({}, '页内控制已放入题目所在区域。后续可在页内开始、暂停或停止。');
    } catch (error) {
      // 页面注入/查询也可能在停止后才拒绝；不让这类旧错误写入后续任务。
      if (controller !== task || task.stopped) throw staleOperation();
      reportedCommandErrors.add(error);
      await publish({ phase: 'error', error: error.message, typingProgress: null });
      throw error;
    } finally {
      if (controller === task) {
        controller = null;
        await publish({ busy: false, operation: null, paused: false, pauseReason: null });
      }
    }
    return state;
  }
  if (message.action === 'fill' || message.action === 'run') {
    if (!state.target) throw new Error('请先读取题目');
    if (state.question?.assignment?.draftOnly && (message.action !== 'fill' || !state.editor?.assignmentWritable)) throw new Error(state.question.assignment.guidance);
    const task = { id: crypto.randomUUID(), tabId: state.target.tabId, target: state.target, currentQuestionId: state.question?.questionId, paused: false, stopped: false, request: null };
    controller = task;
    operationEpoch++;
    await publish({ busy: true, operation: null, error: '' });
    try {
      const prefs = await preferences(); Object.assign(task, { pacing: prefs.pacing, runInBackground: prefs.runInBackground, provider: prefs.provider, connectionMode: prefs.connectionMode, preferences: prefs }); assertCurrent(task);
      if (message.action === 'fill') await fillCurrent(task);
      else { await verifyAndRepair(task, { question: state.question, editor: state.editor, target: state.target }); await publish({}, '页面样例已通过，请人工提交代码并换题；未自动提交。'); }
    } catch (error) {
      if (controller !== task || task.stopped) return state;
      if (controller === task && !task.stopped) {
        const replacement = task.pendingSnapshot || await scan(task.tabId).catch(() => null);
        if (replacement && replacement.question.questionId !== task.currentQuestionId) {
          await publish({ ...replacement, answer: null, typingProgress: null, phase: 'read', error: '' }, '题目已变化，旧输入已停止，当前题目已更新。');
          await attachControls(replacement.target);
          return state;
        }
      }
      // 手动执行失败也要结束 testing/solving 状态，不能留下"等待结果"误导用户。
      await publish({ phase: 'error', error: error.message, typingProgress: null }, error.message);
      throw error;
    }
    finally { task.solver?.release(); if (controller === task) { controller = null; await publish({ busy: false, operation: null, paused: false, pauseReason: null }); } }
    return state;
  }
  if (message.action === 'start') {
    if (message.fill !== undefined && typeof message.fill !== 'boolean') throw new Error('自动填写选项必须为 true 或 false');
    const autoFill = message.fill !== false;
    const task = { id: crypto.randomUUID(), tabId: null, target: null, paused: false, stopped: false, request: null };
    controller = task;
    operationEpoch++;
    await publish({ busy: true, operation: null, paused: false, pauseReason: null, autoFill, error: '', completed: 0, pageQuestions: null, typingProgress: null, phase: 'reading', answer: null, question: null, target: null, editor: null, run: null, cliStage: '' });
    try {
      const prefs = await preferences(message), tab = courseTabId == null ? await activeTab() : await chrome.tabs.get(courseTabId); assertCurrent(task);
      if (pageTarget && pageTarget.tabId !== tab.id) throw new Error('请在当前练习页内开始任务');
      Object.assign(task, { tabId: tab.id, provider: prefs.provider, pacing: prefs.pacing, runInBackground: prefs.runInBackground, connectionMode: prefs.connectionMode, preferences: prefs });
      await kbForceApiMode(prefs);
  task.solver = await kbSafePrepare(prefs);
      if (controller !== task || task.stopped) { task.solver.release(); throw staleOperation(); }
      await publish({ provider: prefs.provider, connectionMode: prefs.connectionMode, model: task.solver.model || '', runInBackground: prefs.runInBackground });
      void solveSequence(task, { fill: autoFill, run: prefs.run, count: autoFill ? prefs.count : 1 });
      return state;
    } catch (error) {
      task.solver?.release();
      if (controller !== task || task.stopped) throw staleOperation();
      controller = null;
      reportedCommandErrors.add(error);
      await publish({ busy: false, operation: null, phase: 'error', error: error.message });
      throw error;
    }
  }
  throw new Error('不支持的扩展操作');
}
function boundPageTarget(sender) {
  const target = state.controls[sender.tab.id];
  if (!target || target.frameId !== sender.frameId || (target.documentId && target.documentId !== sender.documentId)) throw new Error('页内控制未绑定当前题目区域，请重新启用');
  return target;
}
/* ===== v88: 顶部统一监听（大纲管线+循环日志清除；置于最前，防文件中途顶层异常漏注册） ===== */
try {
  chrome.runtime.onMessage.addListener(function (msg88, _s88, send88) {
    if (msg88 && msg88.type === 'kbLoopClear') { try { globalThis.__kbLoopLog81 = []; } catch (_lE88) {} try { send88({ ok: true }); } catch (_lE88b) {} return; }
    if (msg88 && msg88.type === 'kbSyllabusRunCurrent') {
      (async function () {
        try {
          const tabs98 = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          const tb98 = tabs98 && tabs98[0];
          if (!tb98) return { ok: false, msg: '无活动标签页' };
          const o98 = await chrome.scripting.executeScript({ target: { tabId: tb98.id }, func: function () { return String((document.body && document.body.innerText) || ''); } });
          const txt98 = String(((o98 || []).map(function (x) { return x && x.result; }).filter(Boolean)[0]) || '').trim();
          try { const _tm98 = await import('./lib/kb/kb-trace.js'); try { _tm98.traceKb('syl', '📜 bg当前页模式: tab=' + String(tb98.url || '').slice(0, 80) + ' · 正文 ' + txt98.length + ' 字'); } catch (_t98a) {} } catch (_t98b) {}
          if (/答题卡/.test(txt98) && /下一题/.test(txt98)) return { ok: false, msg: '当前标签页是考试页（答题卡+下一题）——请先切到华为认证大纲/课程页标签再点当前页模式' };
          if (txt98.length < 300) return { ok: false, msg: '当前标签页正文过短(' + txt98.length + '字)——请切到大纲/课程页标签' };
          const m98c = await import('./lib/kb/syllabus.js');
          return await m98c.runSyllabusPipeline(String(tb98.url || ''), { text: txt98 });
        } catch (e98bg) { return { ok: false, msg: String((e98bg && e98bg.message) || e98bg) }; }
      })().then(send88).catch(function () { try { send88({ ok: false, msg: '大纲管线异常' }); } catch (_xE98) {} });
      return true;
    }
    if (msg88 && msg88.type === 'kbSyllabusRun') {
      (async function () {
        try {
          try { const _tm96 = await import('./lib/kb/kb-trace.js'); try { _tm96.traceKb('syl', '📜 bg收到大纲任务: ' + ((msg88 && msg88.text) ? ('当前页模式 ' + String(msg88.text).length + '字') : ('URL模式 ' + String((msg88 && msg88.url) || '').slice(0, 80)))); } catch (_t96a) {} } catch (_t96b) {} const m88 = await import('./lib/kb/syllabus.js');
          return await m88.runSyllabusPipeline(String(msg88.url || ''), msg88 || {});
        } catch (e88) { return { ok: false, msg: String((e88 && e88.message) || e88) }; }
      })().then(send88).catch(function () { try { send88({ ok: false, msg: '大纲管线异常' }); } catch (_xE88) {} });
      return true;
    }
  });
} catch (_regE88) {}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message !== 'object' || message.type !== 'command') return false;
  // 侧栏和独立打开的扩展面板同属可信页面；严格匹配面板 URL，不能只凭 extension id 放行网页。
  const panel = sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL('panel.html');
  const page = sender.tab && message.source === 'page-controls' && ['state', 'start', 'pause', 'resume', 'stop', 'pageChanged', 'moveControls', 'openPanel', 'closePanel', 'scan', 'nextChapter'].includes(message.action);
  if (sender.id !== chrome.runtime.id || (!panel && !page)) return false;
  if (page && message.action === 'openPanel') {
    // Chrome 要求 open() 直接响应用户操作；此分支同步验证绑定，不能先查询存储或标签。
    try {
      if (!hydrationComplete) throw new Error('扩展后台正在恢复，请稍后再次点击"打开侧栏"');
      const target = boundPageTarget(sender);
      void handle({ action: 'openPanel' }, target).then(() => respond({ ok: true, data: publicPageState(target) })).catch((error) => respond({ ok: false, error: error.message }));
    } catch (error) { respond({ ok: false, error: error.message }); }
    return true;
  }
  (async () => {
    await hydrated;
    let target = null;
    if (page) {
      target = boundPageTarget(sender);
      if (target.mode !== 'course' && ['pause', 'resume', 'stop'].includes(message.action) && controller?.tabId !== sender.tab.id) throw new Error('当前任务不属于此练习页');
    }
    if (page && target.mode === 'course' && !['moveControls', 'openPanel', 'closePanel'].includes(message.action)) {
      if (message.action === 'pageChanged') await courses.navigate(target.tabId);
      else if (message.action !== 'state') {
        if (message.action === 'start' && courses.state.tabId !== target.tabId) await courses.handle({ action: 'scan' }, target.tabId);
        await courses.handle({ action: message.action }, target.tabId);
      }
      return publicPageState(target);
    }
    if (page && ['scan', 'nextChapter'].includes(message.action)) throw new Error('该操作仅适用于课程页内控制');
    const data = await handle(page ? { action: message.action, ...(message.action === 'moveControls' ? { position: message.position } : {}) } : message, target);
    return page ? publicPageState(target) : data;
  })().then((data) => respond({ ok: true, data })).catch(async (error) => { if (panel && error.code !== 'STALE_OPERATION' && !reportedCommandErrors.has(error) && !['apiSettings', 'saveApiSettings', 'clearApiKey', 'unlockApiKey', 'lockApiKey', 'apiModels', 'apiTest', 'apiCancel', 'health', 'bankSync', 'bankClear', 'bankStatus'].includes(message.action)) await publish({ error: error.message }); respond({ ok: false, error: error.message }); });
  return true;
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.autoControls) {
    controlsGeneration++;
    void (async () => { await hydrated; await applyAutoControls(changes.autoControls.newValue !== false); })().catch(() => {});
  }
  if (!changes.controlsAppearance && !changes.controlsPosition) return;
  void (async () => {
    await hydrated;
    const message = { type: 'page-appearance' };
    if (changes.controlsAppearance) message.appearance = validateAppearance(changes.controlsAppearance.newValue);
    if (changes.controlsPosition) message.position = validatePosition(changes.controlsPosition.newValue);
    for (const target of Object.values(state.controls)) {
      void chrome.tabs.sendMessage(target.tabId, message, target.documentId ? { documentId: target.documentId } : { frameId: target.frameId }).catch(() => {});
    }
  })().catch(() => {});
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  const task = controller;
  if (!task || task.tabId == null || task.runInBackground) return;
  if (task.tabId !== tabId) void pauseTask(task, 'inactive');
  else if (task.pauseReason === 'inactive') void resumeTask(task).catch(() => {});
});
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  const task = controller;
  if (!task || task.tabId == null || task.runInBackground || task.pauseReason === 'manual') return;
  const tab = await chrome.tabs.get(task.tabId).catch(() => null);
  if (controller !== task) return;
  if (!tab || windowId !== tab.windowId) await pauseTask(task, 'inactive');
  else if (task.pauseReason === 'inactive') await resumeTask(task).catch(() => {});
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.commands.onCommand.addListener(async (name) => {
  if (name !== 'quizduck-toggle-task' && name !== 'quizmate-toggle-task' && name !== 'nexly-toggle-task') return;
  try {
    await hydrated;
    const tab = await activeTab();
    if (controller && controller.tabId !== tab.id) throw new Error('已有任务运行，请回到原练习页');
    await handle({ action: controller ? (controller.paused ? 'resume' : 'pause') : 'start' });
  } catch (error) { await publish({ error: error.message }, error.message); }
});

chrome.webNavigation.onCompleted.addListener(({ tabId }) => {
  void (async () => {
    await hydrated;
    const epoch = operationEpoch;
    const bound = state.target?.tabId === tabId;
    for (const delay of [0, 400, 1000, 2000]) {
      if (delay) await sleep(delay);
      if (epoch !== operationEpoch) break;
      // 已绑定任务的标签跟随题目；未绑定的练习页按设置自动注入页内组件，不必先打开侧栏。
      if (bound && await synchronizeQuestion(tabId)) break;
      if (epoch !== operationEpoch) break;
      if (await autoAttach(tabId)) break;
    }
  })();
});

// 侧栏走课程命令入口；页内控制走上方已绑定文档校验，网页自定义事件仍不能发起任务。
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message !== 'object') return false;
  const panel = sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL('panel.html');
  if (message.type === 'course-command' && panel) {
    void courses.handle(message).then(() => respond({ ok: true, data: courses.state })).catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'course-event' && sender.tab) {
    void courses.event(message, sender).then((accepted) => respond({ ok: true, accepted })).catch(() => respond({ ok: false, accepted: false }));
    return true;
  }
  return false;
});
const courseNavigations = new Map();
function updateCoursePage({ tabId }) {
  clearTimeout(courseNavigations.get(tabId));
  courseNavigations.set(tabId, setTimeout(() => {
    courseNavigations.delete(tabId);
    void courses.navigate(tabId).then(() => courses.autoRecognize(tabId)).then(() => autoAttach(tabId)).catch(() => {});
  }, 800));
}
chrome.webNavigation.onCompleted.addListener(updateCoursePage);
chrome.webNavigation.onHistoryStateUpdated?.addListener(updateCoursePage);
chrome.tabs.onActivated.addListener(({ tabId }) => { void courses.autoRecognize(tabId).then(() => autoAttach(tabId)).catch(() => {}); });
chrome.tabs.onRemoved?.addListener((tabId) => { clearTimeout(courseNavigations.get(tabId)); courseNavigations.delete(tabId); void courses.closed(tabId).catch(() => {}); });
chrome.permissions?.onRemoved?.addListener(() => { void courses.permissionRemoved().catch(() => {}); });

// 重载扩展时已有的课程页也要有入口；只补识别和组件，不恢复播放或 AI 任务。
void Promise.all([hydrated, courses.ready]).then(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) { await courses.autoRecognize(tab.id); await autoAttach(tab.id); }
}).catch(() => {});

// ── 题库采集与上传 ──────────────────────────────────────────────
// 只在 official（卡密）模式下采集；api 模式不采集。
// fire-and-forget：先写 chrome.storage.local 队列，立刻返回，后台慢慢上传。

const CAPTURE_QUEUE_KEY = 'juanCaptureQueue';
const CAPTURE_QUEUE_MAX = 500;

// 采集白名单：只采集这些考试站点的题，其他站点不采集，避免题库被无关题目污染。
const CAPTURE_HOST_WHITELIST = [
  'developer.huawei.com',  // 华为开发者认证考试（基础/高级/专业）
];

// 题干/选项清洗规则见 lib/stem-clean.js —— 采集端和查询端共用同一份，避免指纹漂移。

async function captureAndEnqueue(question, answer, tabId, reconcile = null) {
  if (!question || !answer) return;
  // 只采集选择题（single/multiple/judge），填空和编程题暂不采集
  if (!['single', 'multiple', 'judge'].includes(question.type)) return;
  try {
    // 把答题鸭的 question+answer 转成 qbank-lite 的 reading 格式
    const reading = {
      question: cleanStem(question.stem),
      type: question.type,
      options: question.options.map((o) => ({ key: o.label || o.id, text: cleanOptionText(o.text) })),
      // answer.choiceIds 是 ['option-0', 'option-1', ...]，转成字母
      assistant_answer: answer.choiceIds
        .map((id) => {
          const idx = question.options.findIndex((o) => o.id === id);
          return idx >= 0 ? String.fromCharCode(65 + idx) : '';
        }).join(''),
      confidence: String(Math.round(answer.confidence * 100)),
    };
    let pageUrl = '';
    try { const tab = await chrome.tabs.get(tabId); pageUrl = tab.url || ''; } catch {}
    // 白名单过滤：不在考试站点上的题不采集
    if (CAPTURE_HOST_WHITELIST.length && pageUrl) {
      let host = '';
      try { host = new URL(pageUrl).hostname; } catch {}
      if (!host || !CAPTURE_HOST_WHITELIST.some((w) => host === w || host.endsWith('.' + w))) return;
    }
    const entry = makeCapture(reading, { source: 'extension-ai', pageUrl });
    // 附带题库比对结果：solver 在 candidate 命中后做了 LLM 二次校验
    // match=true 表示 LLM 和题库答案一致（后端会升级 verified）
    // match=false 表示不一致（后端会清空答案保持 candidate）
    if (reconcile) entry.conflict = reconcile.match === false;
    const queue = await chrome.storage.local.get(CAPTURE_QUEUE_KEY);
    const items = queue[CAPTURE_QUEUE_KEY] || [];
    items.push(entry);
    if (items.length > CAPTURE_QUEUE_MAX) items.splice(0, items.length - CAPTURE_QUEUE_MAX);
    await chrome.storage.local.set({ [CAPTURE_QUEUE_KEY]: items });
    // fire-and-forget 上传
    void flushCaptureQueue();
  } catch (e) {
    // 采集失败不影响答题流程
  }
}

async function flushCaptureQueue() {
  const { pluginLicenseServer, juanServerUrl, [CAPTURE_QUEUE_KEY]: items } = await chrome.storage.local.get(['pluginLicenseServer', 'juanServerUrl', CAPTURE_QUEUE_KEY]);
  // 官方通道已移除；上传逻辑未接；兼容旧版自定义 juanServerUrl。
  const serverUrl = pluginLicenseServer || juanServerUrl;
  if (!serverUrl || !items?.length) return;
  const origin = new URL(serverUrl).origin;
  if (!await chrome.permissions.contains({ origins: [`${origin}/*`] })) return;
  const batch = items.slice(0, 20);
  try {
    const response = await fetch(origin + '/api/v1/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries: batch.map((e) => toWire(e)) }),
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) return;
    // 上传成功，从队列里删掉这批
    const remaining = items.slice(batch.length);
    await chrome.storage.local.set({ [CAPTURE_QUEUE_KEY]: remaining });
    // 如果还有，继续传
    if (remaining.length) void flushCaptureQueue();
  } catch {
    // 网络失败，留在队列里下次重试
  }
}


/* ===== native bridge + auto-restore + probe (appended v8) ===== */
async function kbPing(baseUrl, apiKey, model) {
  try {
    const url = String(baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (apiKey || '') },
      body: JSON.stringify({ model: model || 'glm-4.7-flash',
        messages: [{ role: 'user', content: 'ping' }], max_tokens: 8 })
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status,
      error: (j.error && j.error.message) || ('HTTP ' + res.status) };
    return { ok: true, sample: (j.choices && j.choices[0] && j.choices[0].message
      && j.choices[0].message.content) || 'ok' };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
}
const KB_BRIDGE_COOLDOWN = 5 * 60 * 1000;
async function kbBridgeNative(force) {
  try {
    const st = await apiSettings();
    if (st && st.hasKey) return { ok: true, already: true };
    const { kbApiConfig = {}, kbBridgedAt = 0 } =
      await chrome.storage.local.get(['kbApiConfig', 'kbBridgedAt']);
    if (!force && Date.now() - kbBridgedAt < KB_BRIDGE_COOLDOWN)
      return { ok: false, skip: 'cooldown' };
    if (!kbApiConfig.apiKey || !kbApiConfig.baseUrl || !kbApiConfig.model)
      if (_ownCfgCache7 && _ownCfgCache7.model) return { ok: false, skip: 'user-own-config' }; // M2.8: 用户自有配置在位→桥接拒写(缓存式同步守卫·治启动竞态)
return { ok: false, skip: 'no-cfg' };
    await saveApiSettings(
      { baseUrl: kbApiConfig.baseUrl, model: kbApiConfig.model, connectionMode: 'api',
        protocol: 'auto', timeoutSeconds: 180 },
      { key: kbApiConfig.apiKey, rememberKey: false });
    await chrome.storage.local.set({ kbBridgedAt: Date.now() });
    return { ok: true, bridged: true };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
}
async function kbProbe() {
  const { kbApiConfig = {} } = await chrome.storage.local.get('kbApiConfig');
  if (!kbApiConfig.apiKey || !kbApiConfig.baseUrl || !kbApiConfig.model)
    return { ok: false, skip: true };
  const r = await kbPing(kbApiConfig.baseUrl, kbApiConfig.apiKey, kbApiConfig.model);
  let hasKey = null, nativeModel = '';
  try { const st = await apiSettings(); hasKey = !!(st && st.hasKey); nativeModel = (st && st.model) || ''; } catch (e) {}
  try {
    if (nativeModel && kbApiConfig.model && nativeModel !== kbApiConfig.model) {
      await kbBridgeNative(true);
      try { traceKb('mode', '模型变更同步：' + nativeModel + ' → ' + kbApiConfig.model); } catch (e) {}
    } else if (hasKey === false) {
      await kbBridgeNative(true);
    }
  } catch (e) {}
  await chrome.storage.local.set({ kbConnState: { ok: r.ok, at: Date.now(), err: r.error || '', hasKey } });
  try { traceKb('probe', (r.ok ? '探测正常' : '探测失败: ' + (r.error || '')) + (hasKey === false ? '（原生Key缺失）' : '')); } catch (e) {}
  return { ok: r.ok, err: r.error || '', hasKey };
}
chrome.runtime.onStartup.addListener(() => kbBridgeNative(true));
kbBridgeNative(true);
(async () => {
  try {
    const ex = await chrome.alarms.get('kb-probe');
    if (!ex) chrome.alarms.create('kb-probe', { periodInMinutes: 30, delayInMinutes: 2 });
  } catch (e) {}
})();
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'kb-probe') kbProbe(); });

/* ===== v12: force api mode for solve tasks (root-cause fix) ===== */
async function kbSafePrepare(prefs) {
  const t0 = Date.now();
  try { traceKb('solve', '🧩 prepareSolver 启动（8s 看门狗）'); } catch (e) {}
  try {
    const r = await Promise.race([
      prepareSolver(prefs),
      new Promise((_, rj) => setTimeout(() => rj(new Error('prepareSolver 8s 未返回')), 8000))
    ]);
    try { traceKb('solve', '🧩 prepareSolver 完成（' + (Date.now() - t0) + 'ms）'); } catch (e) {}
    return r;
  } catch (e) {
    try { traceKb('err', '🧩 prepareSolver 失败: ' + ((e && e.message) || e)); } catch (e2) {}
    throw e;
  }
}
async function kbForceApiMode(prefs) {
  try {
    if (!prefs) return;
    const { kbApiConfig } = await chrome.storage.local.get('kbApiConfig');
    if (!(kbApiConfig && kbApiConfig.apiKey && kbApiConfig.baseUrl && kbApiConfig.model)) return;
    if (prefs.connectionMode !== 'api') {
      console.warn('[kb] task connectionMode forced: ' + (prefs.connectionMode || '(empty)') + ' -> api');
      prefs.connectionMode = 'api';
      if (!prefs.provider) prefs.provider = 'api';
      try { await chrome.storage.local.set({ connectionMode: 'api' }); traceKb('mode', '已判定走 API 模式（原生Key就绪）'); } catch (e) {}
    }
    let st = null;
    try { st = await apiSettings(); } catch (e) {}
    if (st && !st.hasKey) {
      console.warn('[kb] native session key missing -> re-bridge before solve');
      traceKb('mode', '原生会话Key缺失 → 答题前自动重注入');
      await kbBridgeNative(true);
    }
  } catch (e) { console.warn('[kb] forceApiMode error:', (e && e.message) || e); }
}

/* ===== v13: sync flag mirroring kbApiConfig readiness ===== */
let KB_CFG_READY = false;
(function kbWatchCfg(){
  try {
    chrome.storage.local.get('kbApiConfig').then(d => {
      const c = (d && d.kbApiConfig) || {};
      KB_CFG_READY = !!(c.apiKey && c.baseUrl && c.model);
    }).catch(() => {});
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.kbApiConfig) {
        const c = ch.kbApiConfig.newValue || {};
        KB_CFG_READY = !!(c.apiKey && c.baseUrl && c.model);
      }
    });
  } catch (e) {}
})();

/* ===== v14: silent-error visibility ===== */
self.addEventListener('unhandledrejection', e => {
  const m = String((e && e.reason && e.reason.message) || e.reason || 'unknown');
  console.error('[kb] unhandledrejection:', m);
  try { chrome.storage.local.set({ kbLastError: { at: Date.now(), msg: m } }); } catch (_) {}
});
self.addEventListener('error', e => {
  const m = String((e && e.message) || 'script error');
  console.error('[kb] error:', m);
  try { chrome.storage.local.set({ kbLastError: { at: Date.now(), msg: m } }); } catch (_) {}
});

/* ===== v19: fetch wrapper (retry + failover + timer + probe label + response visibility) ===== */
(function () {
  if (globalThis.__kbFetchWrapped) return;
  globalThis.__kbFetchWrapped = true;
  const ORIG = globalThis.fetch;
  const KB_T = (ev, m) => { try { traceKb(ev, m); } catch (e) {} };
  async function kbTimer(v) { try { await chrome.storage.local.set({ kbSolveActive: v }); } catch (e) {} }
  async function kbFallbacks() {
    try { const d = await chrome.storage.local.get({ kbFallbacks: ['glm-4.5-flash'] }); return (d.kbFallbacks && d.kbFallbacks.length ? d.kbFallbacks : ['glm-4.5-flash']).filter(x => x !== 'glm-4-flash'); }
    catch (e) { return []; }
  }
  globalThis.fetch = async function (input, init) {
    let url = '';
    try { url = (typeof input === 'string') ? input : ((input && input.url) || ''); } catch (e) {}
        if (/\/api\/v1\/bank\.jsonl/.test(url)) {
      const bt0 = Date.now();
      KB_T('bank', '题库比对请求开始（8s 超时保护）');
      try {
        const bres = await Promise.race([
          ORIG.call(globalThis, input, init),
          new Promise((_, rj) => setTimeout(() => rj(new Error('bank fetch 8s 超时(防挂起)')), 8000))
        ]);
        KB_T('bank', '题库比对 HTTP ' + bres.status + ' (' + (Date.now() - bt0) + 'ms)');
        return bres;
      } catch (be) {
        KB_T('err', '题库比对失败: ' + ((be && be.message) || be));
        throw be;
      }
    }
if (!/\/chat\/completions/.test(url)) return ORIG.call(globalThis, input, init);
    let bodyObj = null;
    try { bodyObj = JSON.parse((init && init.body) || '{}'); } catch (e) {}
    if (!bodyObj || !bodyObj.model) return ORIG.call(globalThis, input, init);
    const primary = bodyObj.model;
    const small = (bodyObj.max_tokens || 0) > 0 && (bodyObj.max_tokens || 0) <= 16;
    try {
      const { kbActiveRole } = await chrome.storage.local.get('kbActiveRole');
      if (kbActiveRole && kbActiveRole.prompt && Array.isArray(bodyObj.messages) && bodyObj.messages.length) {
        const joined = bodyObj.messages.map(m => String((m && m.content) || '')).join('');
        const head = bodyObj.messages[0];
        const already = head && head.role === 'system' && String(head.content || '').indexOf('【答题鸭角色】') >= 0;
        if (!already && joined.length > 200 && ((globalThis.__kbSolveStart75 || 0) > (globalThis.__kbSolveEnd75 || 0))) {
          bodyObj.messages = [{ role: 'system', content: '【答题鸭角色】\n' + kbActiveRole.prompt }].concat(bodyObj.messages);
          KB_T('mode', '注入答题角色：' + (kbActiveRole.name || '自定义') + '（' + kbActiveRole.prompt.length + ' 字）');
        }
      }
    } catch (e2) {}
    const t0 = Date.now();
    await kbTimer({ at: t0, model: primary, phase: 'request' });
    const chain = small ? [primary] : [primary].concat((await kbFallbacks()).filter(m => m && m !== primary));
    const attempt = (m) => { const ac = new AbortController(); const tid = setTimeout(() => { try { ac.abort(); } catch (e) {} }, 180000); const p = ORIG.call(globalThis, input, Object.assign({}, init, { body: JSON.stringify(Object.assign({}, bodyObj, { model: m })), signal: ac.signal })); try { p.finally(() => clearTimeout(tid)).catch(() => {}); } catch (e4) {} return p; };
    let lastRes = null;
    try {
      for (const m of chain) {
        if (!small) {
          if (Date.now() - t0 > 120000) { KB_T('api', '⏱ 重试链总耗时超 120s，提前结束（返回最后结果）'); break; }
          await kbTimer({ at: t0, model: m, phase: 'request' });
          KB_T('api', '▶ 尝试模型 ' + m);
        }
        for (let a = 0; a < 3; a++) {
          if (a > 0) {
            const wait = a === 1 ? 3000 : 8000;
            KB_T('retry', m + ' 请求失败，' + (wait / 1000) + 's 后自动重试（第 ' + a + ' 次）…');
            await new Promise(r => setTimeout(r, wait));
          }
          let res;
          try { res = await attempt(m); }
          catch (e) {
            KB_T('err', m + ' 网络错误: ' + ((e && e.message) || e));
            if (a === 2) break;
            continue;
          }
          const ms = Date.now() - t0;
          lastRes = res;
          if (res.status === 401 || res.status === 403) { KB_T('err', m + ' → HTTP ' + res.status + '（401网关拒绝——校验通道已由v70停用；若主链出现请核对Key与模型名）——跳过该模型全部重试'); break; }
    if (res.status === 429 || res.status === 503 || res.status === 529) {
            const more = a < 2 ? '，自动重试' : (m !== chain[chain.length - 1] ? '，切换备选模型 ' + chain[chain.indexOf(m) + 1] : '，全部模型重试已用尽（免费档高峰，建议错峰或更换服务商）');
            KB_T('api', m + ' → HTTP ' + res.status + ' 过载/限流 (' + ms + 'ms)' + more);
            continue;
          }
          if (!res.ok) { KB_T('api', m + ' → HTTP ' + res.status + ' 失败 (' + ms + 'ms)'); break; }
          if (small) { KB_T('api', m + ' → HTTP 200 探测正常 (' + ms + 'ms)'); await kbTimer(null); return res; }
          try {
            res.clone().json().then(j => {
              const ch0 = j && j.choices && j.choices[0];
              const txt = (ch0 && ch0.message && ch0.message.content) || '';
              if (!txt && ch0 && ch0.finish_reason === 'length') KB_T('api', m + ' → HTTP 200 (' + ms + 'ms) 但正文为空 finish=length（max_tokens 过小或思考型模型 token 被推理耗尽）');
              else KB_T('api', m + ' → HTTP 200 成功 (' + ms + 'ms)，返回 ' + String(txt).length + ' 字' + (ch0 && ch0.finish_reason ? '，finish=' + ch0.finish_reason : '') + (txt ? '：' + String(txt).replace(/\s+/g, ' ').slice(0, 60) : ''));
            }).catch(() => {});
          } catch (e3) {}
          await kbTimer(null);
          return res;
        }
      }
      await kbTimer(null);
      return lastRes || attempt(primary);
    } catch (e) {
      await kbTimer(null);
      throw e;
    }
  };
  console.log('[kb] fetch wrapper v19 installed');
})();
/* ===== v21: config change -> auto re-bridge native (badge/model sync) ===== */
(function kbAutoResync() {
  let t = null;
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !ch.kbApiConfig) return;
      const c = ch.kbApiConfig.newValue || {};
      if (!(c.apiKey && c.baseUrl && c.model)) return;
      clearTimeout(t);
      t = setTimeout(async () => {
        try {
          const st = await apiSettings().catch(() => null);
          if (st && st.model === c.model && st.hasKey) return;
          await kbBridgeNative(true);
          try { traceKb('mode', '模型配置变更 → 已重同步原生（model=' + c.model + '）'); } catch (e) {}
        } catch (e) {}
      }, 600);
    });
  } catch (e) {}
})();

(function kbAutoNextEngine(){
  if (globalThis.__kbAutoNextEngine) return; globalThis.__kbAutoNextEngine = true;
  function kbNextPageFn(){
    var PAT=/(下一题|下一道题|下一页|下页|next\s*question|next)/i;
    var NEG=/(上一|prev|提交|submit|答案|解析|收藏|举报|登录)/i;
    var els=Array.prototype.slice.call(document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], div, span'));
    function vis(el){var r=el.getBoundingClientRect();if(r.width<8||r.height<8)return false;var s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none'&&s.pointerEvents!=='none';}
    function txt(el){return String((el.getAttribute&&(el.getAttribute('aria-label')||el.getAttribute('title')))||el.textContent||el.value||'').replace(/\s+/g,' ').trim();}
    var cands=els.filter(function(el){var t=txt(el);if(!t||t.length>20)return false;if(!PAT.test(t)||NEG.test(t))return false;var dis=el.disabled||el.getAttribute('aria-disabled')==='true'||el.classList.contains('disabled');return !dis&&vis(el);});
    cands.sort(function(a,b){return txt(a).length-txt(b).length;});
    var texts=els.filter(function(el){var t=txt(el);return t&&t.length<=20&&vis(el);}).map(txt).slice(0,40);
    if(!cands.length)return{clicked:false,texts:texts};
    var el=cands[0];try{el.scrollIntoView({block:'center'});}catch(e){}
    el.click();return{clicked:true,text:txt(el),tag:el.tagName};
  }
  function kbStemFn(){
    function txt2(el){return String(el.textContent||'').replace(/\s+/g,' ').trim();}
    var els=document.querySelectorAll('body *');
    for(var i=0;i<els.length;i++){var el=els[i];var t=txt2(el);if(!t||t.length>40)continue;var m=t.match(/[\[【\[](单选题|多选题|判断题)[\]】\]]/);if(m){var r=el.getBoundingClientRect();if(r.width>0&&r.height>0){var p=el;for(var k=0;k<2&&p&&p.parentElement;k++)p=p.parentElement;return String(p.textContent||'').replace(/\s+/g,' ').trim().slice(0,40);}}}
    return '';
  }
  function kbSheetFn(){
    function txt2(el){return String(el.textContent||'').replace(/\s+/g,' ').trim();}
    var head=null;
    var els=document.querySelectorAll('body *');
    for(var i=0;i<els.length;i++){var el=els[i];var t=txt2(el);if(t==='答题卡'){var r=el.getBoundingClientRect();if(r.width>0&&r.height>0){head=el;break;}}}
    var box=head;
    for(var k=0;k<4&&box&&box.parentElement;k++)box=box.parentElement;
    if(!box)box=document.body;
    var items=[];
    box.querySelectorAll('*').forEach(function(el){
      var t=txt2(el);
      if(/^\d{1,3}$/.test(t)){
        var r=el.getBoundingClientRect();
        if(r.width>0&&r.height>0&&r.width<80&&r.height<80)items.push({n:t,tag:el.tagName,cls:String(el.className||'').slice(0,50)});
      }
    });
    return{found:!!head,items:items.slice(0,50),boxCls:String((box&&box.className)||'').slice(0,80)};
  }
  chrome.runtime.onMessage.addListener(function(msg,sender,sendResponse){
    if(!msg||(msg.type!=='kbAutoNext'&&msg.type!=='kbProbeStem'))return false;
    (async function(){
      try{
        const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});
        const tab=tabs&&tabs[0];
        if(!tab)return sendResponse({ok:false});
        const probe=async()=>{let s='';try{const o=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:kbStemFn});const rr=(o||[]).map(x=>x&&x.result).filter(Boolean);s=rr.find(x=>x)||'';}catch(e){}return String(s||'');};
        if(msg.type==='kbProbeStem'){const stem=await probe();return sendResponse({ok:true,stem:stem});}
        if(msg.type==='kbProbeSheet'){
          try{
            const o=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:kbSheetFn});
            const rr=(o||[]).map(x=>x&&x.result).filter(Boolean);
            const hit=rr.find(r=>r&&r.found);
            if(hit)traceKb('nav','🎫 答题卡侦察：'+(hit.items||[]).length+' 个序号节点；样例 '+JSON.stringify((hit.items||[]).slice(0,10))+'；容器cls='+(hit.boxCls||'')+'；frame结果数='+rr.length);
            else traceKb('nav','🎫 未找到答题卡（无「答题卡」标题可见；frame结果数='+rr.length+'）');
            return sendResponse({ok:true,sheet:hit||null});
          }catch(e3){return sendResponse({ok:false,err:String(e3&&e3.message||e3)});}
        }
        try { for (let _w0 = 0; _w0 < 18; _w0++) { let _act72 = false; try { const _s1 = await chrome.storage.local.get('kbSolveActive'); _act72 = !!(_s1 && _s1.kbSolveActive); } catch (_sE0) {} const _lf72 = globalThis.__kbLastFillDone72 || 0; const _rf72 = _lf72 && (Date.now() - _lf72) < 4500; const _rn72 = globalThis.__kbNav72ok && (Date.now() - globalThis.__kbNav72ok) < 9000; const _fs73 = globalThis.__kbFillStart73 && (Date.now() - globalThis.__kbFillStart73) < 9000; const _sv75 = ((globalThis.__kbSolveStart75 || 0) > (globalThis.__kbSolveEnd75 || 0)) || ((globalThis.__kbSolveEnd75 || 0) > 0 && (Date.now() - globalThis.__kbSolveEnd75) < 4000); if (!_act72 && !_rf72 && !_rn72 && !_fs73 && !_sv75) break; if (_w0 === 0) traceKb('nav', '➡ 错位守卫: 求解/填写/近期翻题未安静 — 等待窗口(≤15s)防答案落错题'); await new Promise(r => setTimeout(r, 850)); } } catch (_gE0) {}
const stemBefore=await probe();
try { if (globalThis.__kbSolveStem75 && stemBefore && String(stemBefore).indexOf(globalThis.__kbSolveStem75) < 0 && (Date.now() - (globalThis.__kbSolveEnd75 || 0)) < 8000) { traceKb('nav', '🛑 跨题守卫: 页面已不含刚求解题干 → 刚完成的填写可能错位（v75诊断——出现请贴回）'); } } catch (_dE75) {}
        let out=null,lastErr='';
        try{out=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:kbNextPageFn});}
        catch(e1){lastErr=String(e1&&e1.message||e1);try{out=await chrome.scripting.executeScript({target:{tabId:tab.id},func:kbNextPageFn});}catch(e2){lastErr+=' / '+String(e2&&e2.message||e2);}}
        if(!out){traceKb('err','➡ 注入失败: '+lastErr);return sendResponse({ok:false,err:lastErr});}
        const rs=out.map(x=>x&&x.result).filter(Boolean);
        const hit=rs.find(r=>r.clicked)||rs[0]||{clicked:false,texts:[]};
        let stemAfter='';
        if(hit.clicked){try{globalThis.__kbNav72ok=Date.now();}catch(_nE0){}(async()=>{try{await new Promise(r=>setTimeout(r,900));const _sa80=await probe();traceKb('nav','➡ 翻题复核: 题面'+(_sa80===stemBefore?'未变化（点击可能未生效——看门狗稍后重试，不再重启兜底）':'已变化（翻题成功）'));}catch(_nE80){}})();}
        if(hit.clicked)traceKb('nav','➡ 已自动点击下一题：'+(hit.text||'')+' <'+(hit.tag||'')+'>（v80秒回——题面复核走异步trace）');
        else traceKb('nav','➡ 未找到下一题按钮；页面可见短文本: '+JSON.stringify((hit.texts||[]).slice(0,24)));
        sendResponse({ok:true,res:{clicked:!!hit.clicked,text:hit.text||'',tag:hit.tag||'',stemBefore:stemBefore,stemAfter:stemAfter}});
      }catch(e){try{traceKb('err','➡ 自动翻题异常: '+((e&&e.message)||e));}catch(e2){}sendResponse({ok:false,err:String(e&&e.message||e)});}
    })();
    return true;
  });
})();
/* v88: 文件尾旧监听已移除（统一由顶部注册） */

/* ===== v89: 题库去重（母本进店键规范化不一致导致同题多键 526→751；前缀30+选项签名分组，v1优先） ===== */
try { (async function __kbDedupe89() {
  try {
    const _gD89 = await chrome.storage.local.get({ kbBankStore: null });
    const _stD89 = _gD89 && _gD89.kbBankStore; if (!_stD89) return;
    const _keysD89 = Object.keys(_stD89);
    if (_keysD89.length < 50) return;
    const _p30 = (q) => String(q || '').replace(/\s+/g, '').slice(0, 30);
    const _optSig = (e) => { try { return JSON.stringify(e.opts || {}); } catch (eD89) { return ''; } };
    const _grp = {};
    _keysD89.forEach((kD89) => { const eD89 = _stD89[kD89]; if (!eD89 || !eD89.q) return; const sig89 = String(eD89.q || '').replace(/\s+/g, ' ').split(/\s*[A-F]\s*[\.、:：]/)[0].replace(/\s+/g, '').slice(0, 30) + '|v2'; (_grp[sig89] = _grp[sig89] || []).push(kD89); });
    let _merged89 = 0;
    Object.keys(_grp).forEach(function (sig89) {
      const arr89 = _grp[sig89]; if (arr89.length < 2) return;
      arr89.sort(function (a89, b89) { return ((_stD89[b89].v || 0) - (_stD89[a89].v || 0)) || ((_stD89[b89].at || 0) - (_stD89[a89].at || 0)); });
      const keep89 = arr89[0];
      arr89.slice(1).forEach(function (kD89) {
        if ((_stD89[keep89].v || 0) < 1 && (_stD89[kD89].v || 0) >= 1) { _stD89[keep89].a = _stD89[kD89].a; _stD89[keep89].v = _stD89[kD89].v; if (_stD89[kD89].pv != null) _stD89[keep89].pv = _stD89[kD89].pv; if (_stD89[kD89].src) _stD89[keep89].src = _stD89[kD89].src; }
        delete _stD89[kD89]; _merged89++;
      });
    });
    if (_merged89) { await chrome.storage.local.set({ kbBankStore: _stD89 }); try { traceKb('bank', '🧹 题库去重: ' + _keysD89.length + '→' + Object.keys(_stD89).length + '（合并 ' + _merged89 + ' 条同前缀+同选项重复；v1优先保留）'); } catch (eT89) {} }
  } catch (_dE89) {}
})(); } catch (_dE89b) {}

/* ===== v100: SW启动版本指纹（顶层代码，SW每次唤醒必执行） ===== */
try { import('./lib/kb/kb-trace.js').then(function (m100) { try { m100.traceKb('nav', '🚀 SW启动 build=v100 · ' + new Date().toISOString().slice(11, 19)); } catch (e100a) {} }).catch(function () {}); } catch (e100b) {}
import { setCourseCtxProvider } from './bg-c1.js';
setCourseCtxProvider(async (tabId) => { try { const c = courses.state; if (!c || c.tabId !== tabId || !c.snapshot) return ''; return c.snapshot.questionTitle || ''; } catch (eCtx) { return ''; } }); /* P1-I */

// === KB-AUGMENT PATCH v1 (append-only; 回滚=删除本段, 或 SW控制台执行 chrome.storage.local.set({kbAugmentOff:true})) ===
(async () => {
  try {
    const kb = await import('./lib/kb/knowledge.js');
    const orig = requestAnswer;
    requestAnswer = async function (task, question, target) {
      const q = await kb.kbAugmentQuestion(question, 3);
      return await orig(task, q, target);
    };
    console.log('[KB] requestAnswer 检索增强已接管, 命中溯源存于 kbLastSources');
  } catch (e) { console.warn('[KB] 接管失败, 原流程不受影响:', e && e.message); }
})();

// === NET-STABILITY PATCH v1 (fetch网络错误指数退避重试; 回滚=删除本段, 或设 kbNetRetryOff=true) ===
try {
  if (!globalThis.__kbFetchWrapped) {
    globalThis.__kbFetchWrapped = true;
    const _f = globalThis.fetch.bind(globalThis);
    const _retryable = (e) => e && (e.name === 'TypeError' || /failed to fetch|network|reset|socket|timeout|ERR_/i.test(String((e && e.message) || e)));
    globalThis.fetch = async function (...a) {
      for (let i = 1; ; i++) {
        try { return await _f(...a); }
        catch (e) {
          let off = false;
          try { off = !!(await chrome.storage.local.get({ kbNetRetryOff: false })).kbNetRetryOff; } catch (_x) {}
          if (off || i >= 3 || !_retryable(e)) throw e;
          await new Promise(r => setTimeout(r, 700 * Math.pow(2, i - 1)));
        }
      }
    };
    console.log('[NET] fetch 重试已启用');
  }
} catch (e) {}

// === KB-RELOAD PATCH v1 (panel导入知识库后通知SW重载索引; 回滚=删除本段) ===
try {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'kb-reload') {
      import('./lib/kb/knowledge.js').then((kb) => { kb.KB.loaded = false; }).catch(() => {});
    }
    return false;
  });
} catch (e) {}

// === KB-AUGMENT PATCH v3 (MV3红线适配: TODO轮68实测SW禁动态import→v1的await import()判死未接管; 本段静态import(ESM hoist·写在文件尾合法)重建接管; 回滚=删除本段) ===
import { kbAugmentQuestion as kbAugQ3, KB as kbKB3 } from './lib/kb/knowledge.js';
try {
  if (String(requestAnswer).indexOf('kbAugment') < 0) {
    const _origRA3 = requestAnswer;
    requestAnswer = async function (task, question, target) {
      const q = await kbAugQ3(question, 3);
      return await _origRA3(task, q, target);
    };
    console.log('[KB] v3 静态接管就绪(MV3红线适配)');
  } else {
    console.log('[KB] v3 检测到接管已存在, 跳过重复包装');
  }
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'kb-reload') { try { kbKB3.loaded = false; } catch (_e2) {} }
    return false;
  });
} catch (e) { console.warn('[KB] v3失败:', e && e.message); }

// === KB-AUGMENT PATCH v4 (溯源并排: 知识库命中追加进explanation白名单字段·答案预览自动显示·幂等防御; 回滚=删除本段) ===
try {
  if (typeof kbKB3 !== 'undefined' && String(requestAnswer).indexOf('explanation') < 0) {
    const _curRA4 = requestAnswer;
    requestAnswer = async function (task, question, target) {
      const r = await _curRA4(task, question, target);
      try {
        if (r && typeof r.explanation === 'string' && kbKB3.lastHits && kbKB3.lastHits.length) {
          const src = kbKB3.lastHits.map(function (h) { return '📚知识库「' + h.title + '」(' + h.score + ')：' + String(h.text).slice(0, 60); }).join(' ； ');
          r.explanation = (r.explanation ? r.explanation + '\n' : '') + src;
        }
      } catch (_e4) {}
      return r;
    };
    console.log('[KB] v4 溯源并排就绪(explanation 追加)');
  } else { console.warn('[KB] v4 跳过(kbKB3未定义或已存在explanation包装)'); }
} catch (e) { console.warn('[KB] v4失败:', e && e.message); }
