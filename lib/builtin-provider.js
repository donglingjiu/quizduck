// 内置默认配置：仅提供免费模型的服务地址与默认模型名，不含任何密钥（BYOK）。
// 使用前在 设置 → 模型连接 粘贴自己的 API Key：open.bigmodel.cn 注册即送免费模型额度。
export const BUILTIN_API = Object.freeze({
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  protocol: 'chat',
  model: 'glm-4.7-flash',
  key: '',
  origin: 'https://open.bigmodel.cn'
});
export const isBuiltinOrigin = (origin) => origin === BUILTIN_API.origin;
