# QuizDuck 修复计划（FIXPLAN）· 取证修订版

> 2026-12-17 基于源码逐文件取证修订。旧版中 3 项判定被源码推翻，已划除。
> 规则：所有修改必须先取证（给出原文锚点）- 指令化执行 - git diff 人工过目。

## 已划除（源码证明已实现，勿重复开发）
- ~~Key 存储丢失~~ - api-settings.js 已用 session 存储 + setAccessLevel 隔离 + vault 加密
- ~~confidence 无门控~~ - background.js 已有 answer.confidence < 0.8 停止自动填写
- ~~models 接口未实现~~ - executeApi('models') 已完整实现（仅 UI 按钮待核实）

## P0-A 题库接水（证据链最强，最高优先）
- 现状：syncBank/verdictToAnswer/questionToReading 全实现；onProgress 有 bank_reconcile
  stage；task.reconcile 已记录；qbank-lite.suggest 含精确指纹+0.9 近似+防选项打乱。
  但 loadBank() 返回空 Bank（fromRows([])），无 UI 配置入口，求解链路不调 suggest。
- 步骤：1) panel 设置区加 serverUrl/token/aesKey 三字段 + 测试连接（调 syncBank）
        2) requestAnswer 求解前调 BankLite.suggest(questionToReading(q))，
          verified 命中 - 直接采用（confidence 1.0）；near/candidate - 仅日志提示
        3) 命中统计入日志
- 依赖取证：background.js 消息路由尾部、api-form.js、panel.html 设置区块

## P0-B 降级答案 confidence 绕过复核门控（真 bug，与 0.8 门控语义冲突）
- 证据 1：background.js 校验降级 Math.max(0.8, raw.confidence) - 人为抬到 0.8
- 证据 2：api-client.js extractFallbackAnswer 尾部 raw.confidence <= 1 ? raw.confidence : 0.85
- 后果：格式异常/校验失败的答案（最不可信）全部 -0.8，绕过人工复核直接自动填入
- 修复：两处统一压到 -0.5（低于门控，高于 0 避免显示 0% 引起误解）

## P0-C 截断答案（finish_reason='length'）直接丢弃
- 证据：chatText 非流式 finish_reason !== 'stop' 一律 throw（原文含"被截断"字样）；
  流式 failed ||= !finished
- 原设计意图：截断答案填错比报错糟（THINKING_PARAMS 注释）——保留该意图：
  截断 - 走 extractFallbackAnswer 抢救 - confidence 压到 0.5 - 触发门控人工复核；
  抢救失败维持报错。responses 协议维持严格（incomplete 本就 throw）。

## P0-D HTTP 网关层重试（尊重"避免重复计费"原设计）【下一批】
- 仅对：fetch 网络错误（TypeError）、HTTP 502/503/504（网关层，上游大概率未受理）
- 不碰：4xx（参数错误）；429 遵循 Retry-After 单独处理
- 重试上限 1 次，退避 1.5s+抖动；错误文案更新说明已自动重试

## P1-E 批量任务 SW 挂起验证（原 P0-1 降级）
- offscreen Worker + taskState/interrupted 恢复已存在。残余风险：批量循环在两题间隙
  （answerDelayMs / readySnapshot 等待）无 chrome.* 调用超 30s，SW 被杀 - 任务中断
- 行动：先复现（批量 200 题 + answerDelayMs 拉满），确认中断率再决定是否加心跳

## P1-F temperature 可配置
- api-client.js THINKING_PARAMS 硬编码 0.7。原注释：温度 0 锁死思维链。
- 可配置范围 [0.5, 1.0]，默认 0.7；非 thinking 模型不发该参数（维持现状）

## P1-G usage 统计
- api-client.js 全文未解析 usage。chat 最终帧 / responses completed 事件含 usage，
  经 offscreen - runtime port - background 落 chrome.storage.session，面板展示

## P1-H 多选题两档结构化输出
- ANSWER_RULES 第 3 条已有保守指令；增量：模型可输出 possibleChoiceIds（与 choiceIds
  不相交），契约放宽 + UI 展示"建议集/候选集"，由用户按计分规则决策

## P1-I 课程上下文注入
- course-runtime 采集课程名+章节名，经 context 字段拼入 buildPrompt 头部

## P2-J api-form UI 核实：models 拉取按钮是否存在；题库配置区挂载点