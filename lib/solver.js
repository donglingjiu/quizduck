import { requireDataConsent } from './project-info.js';
import { nativeRequest, cancelNative } from './native.js';
import { apiSettings, apiCredentials } from './api-settings.js';
import { connectionMode, validateApiConfig } from './api-config.js';
import { BUILTIN_API } from './builtin-provider.js';
import { createApiRuntime } from './api-runtime.js';
import { BankLite } from './qbank-lite.js';
import { cleanStem, cleanOptionText } from './stem-clean.js';

let runtime;
function apiRuntime() { return runtime ||= createApiRuntime(); }

async function authorizedCredentials(rawConfig, key, options) {
  const credentials = await apiCredentials(rawConfig, key, options);
  const ok = await chrome.permissions.contains({ origins: [credentials.config.permission] });
  if (!ok) throw new Error('请在设置中保存 API 配置并授权该中转站域名');
  return credentials;
}

// ── 题库工具（P2 预留：题库命中优先、AI 兜底；当前无 UI 入口，不参与求解）──
let cachedBank = null;

function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// 带 token 请求加密题库数据，解密后只存内存（不写 chrome.storage.local）。
export async function syncBank(serverUrl, token, key) {
  if (!serverUrl || !token || !key) return { count: 0, at: 0 };
  const origin = new URL(serverUrl).origin;
  const allowed = await chrome.permissions.contains({ origins: [`${origin}/*`] });
  if (!allowed) throw new Error('请先授权访问服务地址');
  const headers = { Authorization: 'Bearer ' + token };
  const init = { headers, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' };
  const response = await fetch(origin + '/api/v1/bank.jsonl', init);
  if (!response.ok) throw new Error(`数据同步失败（HTTP ${response.status}）`);
  const payload = await response.json();
  if (!payload.iv || !payload.data) throw new Error('数据同步失败：返回格式无效');
  const rawKey = base64ToBuffer(key);
  const cryptoKey = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['decrypt']);
  const cipher = base64ToBuffer(payload.data);
  const params = { name: 'AES-GCM', iv: base64ToBuffer(payload.iv), tagLength: 128 };
  const decrypted = await crypto.subtle.decrypt(params, cryptoKey, cipher);
  const text = new TextDecoder().decode(decrypted);
  cachedBank = BankLite.fromJSONL(text);
  return { count: cachedBank.size, at: Date.now() };
}

// qbank-lite verdict（picks 为页面选项下标）→ 答案格式（choiceIds: 'option-{index}'）。
function verdictToAnswer(verdict, question) {
  const choiceIds = verdict.picks.map((i) => question.options[i]?.id).filter(Boolean);
  const confidence = verdict.status === 'verified' ? 1.0 : 0.6;
  return {
    questionId: question.questionId, type: question.type,
    choiceIds, fills: [], code: '',
    explanation: verdict.note || '命中记录', confidence
  };
}

// question → qbank-lite suggest 所需 reading；清洗规则须与采集端一致。
function questionToReading(question) {
  const options = question.options.map((o) => ({
    key: o.label || o.id,
    text: cleanOptionText(o.text)
  }));
  return { question: cleanStem(question.stem), type: question.type, options };
}

// answer.choiceIds → 字母格式（'A'/'AB'），用于与题库 assistant_answer 比对（P2）。
function solvedAnswerToLetters(answer, question) {
  if (!answer?.choiceIds?.length) return '';
  return answer.choiceIds.map((id) => {
    const idx = question.options.findIndex((o) => o.id === id);
    return idx >= 0 ? String.fromCharCode(65 + idx) : '';
  }).join('');
}

export async function solverHealth(mode = 'local') {
  if (connectionMode(mode) === 'local') {
    return { ...await nativeRequest('health').promise, mode: 'local' };
  }
  const settings = await apiSettings();
  return { mode: 'api', ready: settings.hasKey && B
}

function localSolver(prefs) {
  const solve = (question, onProgress) => {
    const request = nativeRequest('solve', { provider: prefs.provider, question }, onProgress);
    return { ...request, cancel: () => cancelNative(request.requestId).catch(() => {}) };
  };
  return { solve, release() {} };
}

export async function prepareSolver(prefs) {
  await requireDataConsent();
  if (connectionMode(prefs.connectionMode) === 'local') {
    return localSolver(prefs);
  }
  // API 模式（BYOK）：调用用户配置的 LLM；配置为空时预填智谱免费端点，Key 必须自备。
  const settings = await apiSettings();
  const config = settings.config.baseUrl
    ? settings.config
    : validateApiConfig({ baseUrl: BUILTIN_API.baseUrl, model: BUILTIN_API.model, protocol: BUILTIN_API.protocol });
  const credentials = await authorizedCredentials(config);
  const release = await apiRuntime().hold();
  return { solve: (question, onProgress) => apiRuntime().request('solve', credentials, question, onProgress), release, model: credentials.config.model };
}

export async function apiProbe(action, rawConfig, key) {
  if (!['models', 'test'].includes(action)) throw new Error('不支持的 API 测试操作');
  const credentials = await authorizedCredentials(rawConfig, key, { requireModel: action !== 'models' });
  return apiRuntime().request(action, credentials);
}
