import { getLicenseClient, getBankKey } from './license-client.js';
import { requireDataConsent } from './project-info.js';
import { nativeRequest, cancelNative } from './native.js';
import { apiSettings, apiCredentials } from './api-settings.js';
import { connectionMode, validateApiConfig } from './api-config.js';
import { BUILTIN_API, isBuiltinOrigin } from './builtin-provider.js';
import { createApiRuntime } from './api-runtime.js';
import { BankLite } from './qbank-lite.js';
import { cleanStem, cleanOptionText } from './stem-clean.js';

let runtime;
function apiRuntime() { return runtime ||= createApiRuntime(); }

async function authorizedCredentials(rawConfig, key, options) {
  const credentials = await apiCredentials(rawConfig, key, options);
  if (!await chrome.permissions.contains({ origins: [credentials.config.permission] }))
    throw new Error('请在设置中保存 API 配置并授权该中转站域名');
  return credentials;
}

// ── 数据缓存（内存，不持久化）──────────────────────────────
// 只在 official（卡密）模式下加载和使用；api 模式不查库。
// 明文只存内存变量，不写 chrome.storage.local，防止本地数据被提取。
let cachedBank = null;

async function loadBank() {
  if (cachedBank) return cachedBank;
  cachedBank = BankLite.fromRows([]);
  return cachedBank;
}

// base64 → ArrayBuffer（用于 Web Crypto API）
function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// 带卡密 token 请求加密数据，解密后存内存（不写 chrome.storage.local）。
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

// 把 qbank-lite 的 verdict 转成卷卷通的 answer 格式。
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

// 把卷卷通 question 转成 qbank-lite suggest 需要的 reading 格式。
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

// 内置体验可用性：配置为空或配置指向智谱域名时，可用内置 Key 兜底。
function builtinUsable(settings) {
  if (!settings.config.baseUrl) return true;
  try { return isBuiltinOrigin(new URL(settings.config.baseUrl).origin); } catch { return false; }
}

export async function solverHealth(mode = 'local') {
  if (connectionMode(mode) === 'local') return { ...await nativeRequest('health').promise, mode: 'local' };
  if (mode === 'official') return { mode: 'official', ...await getLicenseClient().service() };
  const settings = await apiSettings();
  return { mode: 'api', ready: builtinUsable(settings) || (settings.hasKey && Boolean(settings.config.model)), ...settings };
}

export async function prepareSolver(prefs) {
  await requireDataConsent();
  if (connectionMode(prefs.connectionMode) === 'local') return {
    solve(question, onProgress) {
      const request = nativeRequest('solve', { provider: prefs.provider, question }, onProgress);
      return { ...request, cancel: () => cancelNative(request.requestId).catch(() => {}) };
    },
    release() {}
  };

  if (prefs.connectionMode === 'official') {
    const credentials = await getLicenseClient().credentials();
    const release = await apiRuntime().hold();
    // 卡密模式题库策略（准确率优先）：
    // verified 命中 → 直接返回题库答案，不调 LLM
    // candidate 命中 → 调 LLM 二次校验，比对后通过 onProgress 上报结果给采集层
    // 未命中 → 调 LLM
    return {
      solve(question, onProgress) {
        let cancelled = false;
        const promise = (async () => {
          const bank = await loadBank();
          const reading = questionToReading(question);
          const verdict = bank.suggest(reading);

          // verified：题库已确认答案，直接用
          if (verdict.status === 'verified' && verdict.picks?.length) {
            return { answer: verdictToAnswer(verdict, question) };
          }

          // candidate：题库有候选答案但未确认，调 LLM 二次校验
          if (verdict.status === 'candidate' && verdict.picks?.length) {
            if (cancelled) throw Object.assign(new Error('已取消'), { code: 'API_CANCELLED' });
            const request = apiRuntime().request('official', credentials, question, onProgress);
            const solved = await request.promise;
            // 比对 LLM 答案和题库候选答案
            const llmAnswer = solvedAnswerToLetters(solved.answer, question);
            const bankAnswer = verdict.entry?.assistant_answer || '';
            if (llmAnswer && bankAnswer && llmAnswer === bankAnswer) {
              // 一致：采用 LLM 答案（和题库一样），标记一致供采集层上报升级
              onProgress?.({ stage: 'bank_reconcile', match: true });
            } else {
              // 不一致：采用 LLM 答案，标记冲突供采集层上报清空
              onProgress?.({ stage: 'bank_reconcile', match: false, bankAnswer, llmAnswer });
            }
            return solved;
          }

          // 未命中：调 LLM
          if (cancelled) throw Object.assign(new Error('已取消'), { code: 'API_CANCELLED' });
          const request = apiRuntime().request('official', credentials, question, onProgress);
          return request.promise;
        })();
        return {
          requestId: crypto.randomUUID(),
          promise,
          cancel() { cancelled = true; }
        };
      },
      release,
      model: credentials.config.model
    };
  }

  // 自定义 API 模式：不查题库，直接调 LLM；从未配置时落到内置体验（智谱 GLM）。
  const settings = await apiSettings();
  const config = settings.config.baseUrl ? settings.config : validateApiConfig({ baseUrl: BUILTIN_API.baseUrl, model: 'glm-4.7-flash', protocol: BUILTIN_API.protocol });

  const credentials = await authorizedCredentials(config);
  const release = await apiRuntime().hold();
  return {
    solve: (question, onProgress) => apiRuntime().request('solve', credentials, question, onProgress),
    release,
    model: credentials.config.model
  };
}

export async function apiProbe(action, rawConfig, key) {
  if (!['models', 'test'].includes(action)) throw new Error('不支持的 API 测试操作');
  const credentials = await authorizedCredentials(rawConfig, key, { requireModel: action !== 'models' });
  return apiRuntime().request(action, credentials);
}
