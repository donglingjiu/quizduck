// M3.1 题干→知识域映射·关键词锚版（不用 embedding·可落地优先·字典可持续扩充）
// 字典来源: 考试报告文档链接标题 + 华为官方文档 URL 段(harmonyos-guides/references) + ArkTS 常用术语
const DEFAULT_DICT = {
  '应用框架': ['ArkTS', 'ArkUI', '声明式', 'UI开发', '应用模型', '状态管理', '@Component', '@Entry', '@State', '@Prop', '@Link', 'Stage模型', 'FA模型', 'UIAbility', 'ExtensionAbility', '页面路由', 'Want', '组件', '布局', 'Flex', 'Column', 'Row', 'List', 'Grid', 'Tabs', 'Navigation', '生命周期'],
  '系统': ['User Authentication', '用户认证', 'Network Kit', '网络服务', '网络管理', 'socket', 'http', 'https', 'request', 'ohos.net', 'ohos.security', '推送', 'Push Kit'],
  'Web': ['Web渲染', '网页加载', 'Web组件', 'Webview', 'WebViewController', '网页交互', 'JavaScriptProxy', 'runJavaScript', 'onPageEnd', 'onLoadIntercept', '管理网页'],
  '媒体': ['AVPlayer', 'AVRecorder', 'Image Kit', '相册', 'camera', '音频', '视频', '媒体'],
  '分布式': ['分布式', '跨设备', '流转', 'Continuation', '多端协同', '分布式数据'],
  '安全': ['权限', 'AccessToken', '加密', '沙箱', 'HarmonyOS ID', '安全控件']
};
export function buildDomainIndex(customDict) { return Object.assign({}, DEFAULT_DICT, customDict || {}); }
export function mapQuestionToDomain(qText, index) {
  const t = String(qText || '');
  const scores = {};
  const idx = index || DEFAULT_DICT;
  for (const dom of Object.keys(idx)) {
    let s = 0;
    for (const kw of idx[dom]) { if (t.indexOf(kw) >= 0) s += kw.length >= 4 ? 2 : 1; }
    if (s) scores[dom] = s;
  }
  const ranked = Object.keys(scores).sort(function (a, b) { return scores[b] - scores[a]; }).map(function (d) { return [d, scores[d]]; });
  return { domain: ranked.length ? ranked[0][0] : null, score: ranked.length ? ranked[0][1] : 0, ranked: ranked };
}
