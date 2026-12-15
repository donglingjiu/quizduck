// M3.1 prov 证据分级——c1Bank 条目来源分层 + 填写决策守门
// L0 判分导入(平台真值·最高) / L1 人工·社区核验 / L2 三源一致 / L3 模型共识 / L4 单票猜测
export const PROV_LEVELS = { L0: 0, L1: 1, L2: 2, L3: 3, L4: 4 };
export const PROV_LABELS = { 0: '判分导入', 1: '人工·社区核验', 2: '三源一致', 3: '模型共识', 4: '单票猜测' };

// 填写门槛: 华为/鸿蒙场景严格档(≤L2 才自动填)·其余宽松档(≤L3)
// prov undefined = 旧数据未分级 = 按 L4 最保守处理
export function autoFillAllowed(prov, examDir) {
  const p = (prov === undefined || prov === null) ? 4 : Number(prov);
  const strict = !!(examDir && /huawei|harmony|鸿蒙/i.test(String(examDir)));
  return strict ? p <= 2 : p <= 3;
}

// 待复核标记: 守门不通过 → 进人工核证队列
export function needsReview(prov, examDir) { return !autoFillAllowed(prov, examDir); }
