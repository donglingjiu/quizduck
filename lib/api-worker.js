import { executeApi, } from './api-client.js';
const jobs = new Map();
self.onmessage = async ({ data }) => {
  if (data.type === 'cancel') { jobs.get(data.requestId)?.abort(); return; }
  if (data.type !== 'request' || jobs.has(data.requestId)) return;
  const controller = new AbortController(); jobs.set(data.requestId, controller);
  try {
    const result = await executeApi(data.action, data.config, data.key, data.question, { signal: controller.signal });
    if (!controller.signal.aborted) self.postMessage({ type: 'result', requestId: data.requestId, data: result });
  } catch (error) {
    if (!controller.signal.aborted) self.postMessage({ type: 'error', requestId: data.requestId, error: error.code?.startsWith('API_') ? error.message : 'API 配置无效，请核对地址、模型与密钥', code: error.code || 'API_ERROR' });
  } finally { jobs.delete(data.requestId); }
};

// === NET-STABILITY PATCH v1 (Worker版: 仅重试网络层错误×3; AbortError天然不重试; 回滚=删除本段) ===
try {
  if (!self.__kbFetchWrapped) {
    self.__kbFetchWrapped = true;
    const _f = self.fetch.bind(self);
    const _retryable = (e) => e && (e.name === 'TypeError' || /failed to fetch|network|reset|socket|ERR_/i.test(String((e && e.message) || e)));
    self.fetch = async function (...a) {
      for (let i = 1; ; i++) {
        try { return await _f(...a); }
        catch (e) {
          if (i >= 3 || !_retryable(e)) throw e;
          await new Promise(r => setTimeout(r, 700 * Math.pow(2, i - 1)));
        }
      }
    };
  }
} catch (e) {}
