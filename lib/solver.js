import { requireDataConsent } from './project-info.js';
import { nativeRequest, cancelNative } from './native.js';
import { apiSettings, apiCredentials } from './api-settings.js';
import { connectionMode, validateApiConfig } from './api-config.js';
import { BUILTIN_API } from './builtin-provider.js';
import { createApiRuntime } from './api-runtime.js';
import { BankLite } from './qbank-lite.js';
import { cleanStem, cleanOptionText } from './stem-clean.js';
import { traceKb } from './kb/kb-trace.js';
import { directSolve } from './kb/direct-solve.js';
import { solveQuestion as c1Solve } from './c1/solve.js';

let runtime;
function apiRuntime() { return runtime ||= createApiRuntime(); }

async function authorizedCredentials(rawConfig, key, options) {
  const credentials = await apiCredentials(rawConfig, key, options);
  if (!await chrome.permissions.contains({ origins: [credentials.config.permission] }))
    throw new Error('请在设置中保存 API 配置并授权该中转站域名');
  return credentials;
}

// ── 数据缓存（内存，不持久化）──────────────────────────────
// P2 预留：题库命中优先、AI 兜底；当前无 UI 入口，不参与求解。
// 明文只存内存变量，不写 chrome.storage.local，防止本地数据被提取。
let cachedBank = null;

async function loadBank() {
  if (cachedBank) return cachedBank;
  cachedBank = BankLite.fromRows([]);
  return cachedBank;
}

// 题库状态与清除（供设置面板查询/卸载内存题库）
export function bankStatus() { return { count: cachedBank?.size ?? 0 }; }
export function clearBank() { cachedBank = null; }

// base64 → ArrayBuffer（用于 Web Crypto API）
function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// 带 token 请求加密数据，解密后存内存（不写 chrome.storage.local）。
export async function syncBank(serverUrl, token, key) {
  if (!serverUrl || !token || !key) return { count: 0, at: 0 };
  const origin = new URL(serverUrl).origin;
  if (!await chrome.permissions.contains({ origins: [`${origin}/*`] })) {
    throw new Error('请先授权访问服务地址');
  }
  const response = await fetch(origin + '/api/v1/bank.jsonl', {
    headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) throw new Error(`数据同步失败（HTTP ${response.status}）`);
  const payload = await response.json();
  if (!payload.iv || !payload.data) throw new Error('数据同步失败：返回格式无效');
  // AES-256-GCM 解密：Web Crypto 期望密文+authTag 拼接作为输入（data 末尾 16 字节是 tag）
  const cryptoKey = await crypto.subtle.importKey('raw', base64ToBuffer(key), { name: 'AES-GCM' }, false, ['decrypt']);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBuffer(payload.iv), tagLength: 128 },
    cryptoKey,
    base64ToBuffer(payload.data)
  );
  const text = new TextDecoder().decode(decrypted);
  cachedBank = BankLite.fromJSONL(text);
  return { count: cachedBank.size, at: Date.now() };
}

// 把 qbank-lite 的 verdict 转成答题鸭的 answer 格式。
// verdict.picks 是当前页面选项数组的下标，choiceIds 需要 'option-{index}' 格式。
function verdictToAnswer(verdict, question) {
  const choiceIds = verdict.picks.map((i) => question.options[i]?.id).filter(Boolean);
  return {
    questionId: question.questionId,
    type: question.type,
    choiceIds,
    fills: [],
    code: '',
    explanation: verdict.note || '命中记录',
    confidence: verdict.status === 'verified' ? 1.0 : 0.6
  };
}

// 把答题鸭 question 转成 qbank-lite suggest 需要的 reading 格式。
// 题干/选项必须用和采集端相同的清洗规则，否则指纹对不上、题库永远命中不了。
function questionToReading(question) {
  return {
    question: cleanStem(question.stem),
    type: question.type,
    options: question.options.map((o) => ({ key: o.label || o.id, text: cleanOptionText(o.text) }))
  };
}

// 把 LLM 返回的 answer（choiceIds: ['option-0', ...]）转成字母格式（'A'/'AB'），
// 用于和题库里的 assistant_answer 做比对。
function solvedAnswerToLetters(answer, question) {
  if (!answer?.choiceIds?.length) return '';
  return answer.choiceIds
    .map((id) => {
      const idx = question.options.findIndex((o) => o.id === id);
      return idx >= 0 ? String.fromCharCode(65 + idx) : '';
    }).join('');
}


export async function solverHealth(mode = 'local') {
  if (connectionMode(mode) === 'local') return { ...await nativeRequest('health').promise, mode: 'local' };
  const settings = await apiSettings();
  return { mode: 'api', ready: (settings.hasKey && Boolean(settings.config.model)), ...settings };
}

export async function prepareSolver(prefs) {
  let kbNativeReally = false;
  try { const dn = await chrome.storage.local.get('kbNativeBridgeOk'); kbNativeReally = !!dn.kbNativeBridgeOk; } catch (e0) {}
  try { traceKb('solve', '🧩 prepareSolver entry mode=' + ((prefs && prefs.connectionMode) || '?') + ' provider=' + ((prefs && prefs.provider) || '?')); } catch (e) {}
  try {
    if (prefs && typeof prefs === 'object') {
      const { kbApiConfig } = await chrome.storage.local.get('kbApiConfig');
      if (kbApiConfig && kbApiConfig.apiKey && kbApiConfig.baseUrl && kbApiConfig.model) {
        prefs.connectionMode = 'api';
      }
    }
  } catch (e) {}
  await requireDataConsent();
  // P0-A: 服务端权威题库（syncBank 解密驻内存）加载——命中优先于 C1/LLM
  const bank = await loadBank();
  if (kbNativeReally && connectionMode(prefs.connectionMode) === 'local') return {
    solve(question, onProgress) {
    try { traceKb('solve', '🧩 LOCAL 分支被选中 → nativeRequest'); } catch (e) {}
      const request = nativeRequest('solve', { provider: prefs.provider, question }, onProgress);
      return { ...request, cancel: () => cancelNative(request.requestId).catch(() => {}) };
    },
    release() {}
  };


  // API 模式（BYOK）：直接调 LLM；未配置时预填智谱免费端点，Key 必须自备。
  const settings = await apiSettings();
  try { traceKb('solve', '🧩 prepareSolver API 路径，原生 baseUrl=' + ((settings && settings.config && settings.config.baseUrl) || '(空→回退BUILTIN glm-4.7-flash)')); } catch (e) {}
  const config = settings.config.baseUrl ? settings.config : validateApiConfig({ baseUrl: BUILTIN_API.baseUrl, model: 'glm-4.7-flash', protocol: BUILTIN_API.protocol });

  const credentials = await authorizedCredentials(config);
  const release = await apiRuntime().hold();
  return {
    solve: (question, onProgress) => {
    // P0-A: 服务端题库命中优先——verified→confidence 1.0（自动填写）；candidate→0.6（低于 0.8 门控，人工确认）；未命中走 C1→v26 原链
    if (bank.size) {
      const __v = bank.suggest(questionToReading(question));
      if (__v) {
        const __a = verdictToAnswer(__v, question);
        const __p = Promise.resolve({ answer: __a });
        try { traceKb('solve', '🏦 服务端题库命中: ' + String(__v.status || '?') + ' · ' + String(__a.explanation || '').slice(0, 40)); } catch (eB) {}
        return { promise: __p, then: (res, rej) => __p.then(res, rej), cancel: () => Promise.resolve() };
      }
    }
  try { traceKb('solve', '🧩 API 分支 → C1引擎优先(守卫+投票+判分闭环)·失败回退v26直连'); } catch (e) {}
  const p = (async () => { try { const r = await c1Solve(question, { direction: (question && question.direction) || '' }); if (r && r.ok && Array.isArray(r.choiceIds) && r.choiceIds.length) { try { traceKb('solve', '🧩 C1: [' + String(r.letters || '') + '] ' + String(r.source || '') + ' ' + (r.confidence || 0) + '%'); } catch (eT1) {} return { answer: { questionId: question.questionId, type: question.type, choiceIds: r.choiceIds, fills: [], code: '', explanation: String(r.explanation || 'C1求解'), confidence: Math.min(1, (r.confidence || 0) / 100) } }; } throw new Error('C1诚实拒绝(无答案): ' + String((r && r.explanation) || '').slice(0, 70)); } catch (eC1) { try { traceKb('solve', '🧩 C1失败→回退v26直连: ' + String((eC1 && eC1.message) || eC1).slice(0, 90)); } catch (eT2) {} return directSolve(question); } })();
  return { promise: p, then: (res, rej) => p.then(res, rej) };
},
    release,
    model: credentials.config.model
  };
}

export async function apiProbe(action, rawConfig, key) {
  if (!['models', 'test'].includes(action)) throw new Error('不支持的 API 测试操作');
  const credentials = await authorizedCredentials(rawConfig, key, { requireModel: action !== 'models' });
  return apiRuntime().request(action, credentials);
}
