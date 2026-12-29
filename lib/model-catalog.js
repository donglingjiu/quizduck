// Provider catalog: defaults, free/paid flags, key help links
export const DEFAULT_PROVIDER = 'zhipu';
export const CATALOG = {
  zhipu: {
    label: '智谱 AI (GLM)',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4.7-flash',
    models: [
      { id: 'glm-4.7-flash', label: 'GLM-4.7-Flash（免费·默认）', free: true,  thinking: true },
      { id: 'glm-5.3-flash', label: 'GLM-5.3-Flash（付费）',      free: false, thinking: true,
        notice: '付费模型：按 token 计费；推理深度更高，适合高准确率场景' },
      { id: 'glm-4.7',       label: 'GLM-4.7（付费旗舰）',        free: false, thinking: true,
        notice: '付费旗舰：复杂推理更强' }
    ],
    keyHelpUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    keyHint: '智谱开放平台 → 控制台 → API Keys → 新建 API Key'
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat',     label: 'DeepSeek-V3.x（付费）',     free: false },
      { id: 'deepseek-reasoner', label: 'DeepSeek-R1（付费·推理）', free: false, thinking: true,
        notice: '付费推理模型：耗时较长、成本更高' }
    ],
    keyHelpUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'DeepSeek 开放平台 → API Keys → 创建'
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o-mini（付费）', free: false },
      { id: 'gpt-4o',      label: 'GPT-4o（付费）',      free: false }
    ],
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'platform.openai.com → API Keys → Create new secret key'
  },
  custom: {
    label: '自定义（OpenAI 兼容）',
    baseUrl: '',
    defaultModel: '',
    models: [],
    keyHelpUrl: '',
    keyHint: '自行填写 Base URL / 模型名 / Key（OpenAI 兼容协议）'
  }
};
