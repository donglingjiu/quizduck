// 项目公开信息与数据同意入口集中维护。
export const PROJECT = Object.freeze({
  name: '答题鸭 · QuizDuck',
  repository: 'https://github.com/donglingjiu/quizduck'
});
export const DATA_CONSENT_VERSION = 1;
export async function requireDataConsent() {
  const { dataConsentVersion } = await chrome.storage.local.get('dataConsentVersion');
  if (dataConsentVersion !== DATA_CONSENT_VERSION) throw new Error('请先打开侧栏，阅读并确认数据使用说明；尚未发送题目给 AI');
}
