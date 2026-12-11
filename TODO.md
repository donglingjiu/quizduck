# QuizDuck · C1 在手模式 — 决策与进度台账

维护协议：每轮修改前先拉仓库确认（P0 只读侦察）→ 基于真实状态输出修改脚本 → 落盘 → node --check 全绿 → import 链演练（含命名导出验证）→ 全部通过才 git commit。PS5.1 守则：禁 &&/||；读文件显式 UTF8；所有文件写入由 Node fs 完成（无 BOM）；编码真值只认 fs.readFileSync。

## 定位（2026-12 对标结论）
- 形态：Inline DOM 读题 + 本地题库 + 模型兜底 + 人工填入（WELearnHelper 的克制哲学 × ocsjs/云上全平台的能力面）
- 三项全场独有：本地判分回环题库（pv 凭证→v1 权威）/ 五道填入护栏（page.js：身份陈旧·可见性·不覆盖人工编辑·绝不碰提交·模糊即中止）/ 全本地隐私
- 纲领：读 → 求解 → 预览 → 人工填入；绝不自动提交

## C1 完成体（本轮实施）
- api.js v2：两段式建国配置（apiSettings → apiCredentials）优先，kbApiConfig 兜底（CLI 模式主路径）；错误文案透传；trace 记录配置源
- solve.js v2：bank 扫描 → resolvers 映射（防御双路，trace 记 via）→ 模型兜底；产出建国 answer 形状 {letters, choiceIds, confidence, explanation, evidence}
- grades.js（新）：成绩页文本解析 {q,a,pv,d}；pv 语义：正确答案/标准答案/参考答案=1，裸答案=0
- bg-c1.js v2：port c1-v2 RPC（solve/fill/ping）；fill 走 pageAction(fill) 全帧注入，page.js 身份守卫自动拒绝错帧
- panel-c1.js v2：寄生建国作答 tab（C1 卡：题干摘要/求解/填入/置信度/解析/依据/判分导入/磁盘归档/C1日志）；disabled 镜像建国 solve 按钮（合规门继承）；设置区动态追加题库管理（统计/导出JSON/导入JSON/粘贴导入/文档导入+摘录兜底）
- bank.js / trace.js：不动（232 条库已实证）

## 已定决策
- 退役（KB 时代赘生物）：求解分析控制台、答题角色、自动翻题循环、题库直答开关、联网搜题开关、大纲爬取、DOM侦察、证据导出、整卷预取、题目拉取
- 搬家保留：题库导入 → 设置·题库管理；题库备份 → 导出 JSON；复制日志/清空 → 记录 tab；题卡概念 → C1 卡继承
- 模型双轨：建国 apiConfig（api-settings.js 密钥保险库三态，session 密钥仅 SW 可读）优先；kbApiConfig 兜底
- 合规门：dataUseAccepted + connection 由建国按钮 disabled 输出，C1 镜像继承
- 磁盘归档：面板侧触发（showDirectoryPicker 仅 window 上下文），判分/文档导入后 appendNew 追写 c1-*.jsonl
- 建国「仅预览模式」即 C1 在手模式的原生形态：solve 按钮本义=仅预览答案，fill 按钮=人工填入——C1 复用同一交互语义

## batch-3 名单（修正版，C1 验收通过后执行）
- 删：panel.js L414 kb-panel 挂载行；归档 lib/kb/kb-panel.js、kb-quiz、kb-roles、syllabus 相关、course-page/controls/platforms/runtime；清 KB 存储键（kbApiConfig/kbWsStore/kbBankStore/kbExamDir/kbBridgedAt/kbConnState/kbLastError/kbSolveActive/kbLoopPauseAt——清前确认迁移完成）
- 缓杀：lib/api-* 12 件套 + course-panel（建国设置页/网课 tab 活器官）
- 清理：bg solverHealth 的 KB_CFG_READY 残段（bg L988 附近）

## backlog（对标增量）
- 背题模式：记录 tab 浏览 c1Bank（题干/答案/凭证/方向过滤）——对标云上全平台
- 截图搜题 fallback：DOM 读不到时截图→OCR→同管线——对标 AI 原生系
- 摘录库（c1Excerpts）接入模型求解参考（当前仅存储）
- 图片题支持；resolvers 返回形状运行时核验（trace via 字段积累后校准）

## 验收路径
重载扩展错误页清零 → 读题（建国「重新读取↻」）→ C1 求解（看配置源与 via）→ 人工填入（护栏回读）→ 判分导入（v1 升级）→ 题库管理（导出/导入/文档）→ 磁盘归档
## 轮次日志

- 轮24 P5探针+bg第三刀收官（轮23三方dump判读·7a5dde3）：①第五次全程绿灯；②通信机制大揭底：page.js零消息API（onMessage/postMessage/storage.set全0·connect唯一命中=disconnect子串假阳性·与#12/#13同族子串盲区）+readResult/payload/action=read模式→page.js=chrome.scripting.executeScript函数注入库（MV3只能传函数·结果随响应返回）——页面纯被动无推送→panel的state消息必源于bg轮询转发→state滞后根因模型架构级实锤；③bg双闸发现：L444 ensureSame(questionId)+assertCurrent身份严格闸+L445-457 validateAnswer失败但有choiceIds→降级最小answer{questionId,type,choiceIds}（身份严格·答案宽松·降级answer也带qid）+L676 QUESTION_CHANGED错误码（bg链自带题目变化检测·归入致死类）+L1926 kbSafePrepare 8s看门狗——bg链工程完备度支持「只摘监听器不动求解链」；④page.js身份五要素：pageUrl(origin+pathname)+hash([type,stem,options,fields,language])·同页同stem用currentKey位置消歧+assignmentId·双键防陈旧（questionKey位置键+qid内容键）·frameContext=iframe感知·L549-555 MutationObserver点击保护（65s窗口）；⑤P1戳语义澄清（诚实账）：r.qid=面板意图戳非实际解题身份——实际身份校验=P5(r.question.questionId)与L354(页面当前qid)——防线效力排序：L354>P2/P3/P4>P5(运行时有效性待本轮探针实证)；⑥考古：__nexlySampleRun命名（[推测]与nexly共享渊源）·Moodle平台实锤；⑦bug#17=轮35探针载荷traceC1未闭合括号（三元组+多层String嵌套深度5·收尾漏一）→语法闸首秀第6次拦截（3真3假·真阳性全在后半程·#12/#17镜像=字符串对扫描器不透明的两方向）→载荷简化（提取rq·深度4·手数审计通过）+预检协议制度化（临时文件node --check先检后写·真解析器前移·Node v22.12+模块自动检测与历轮同一解析器）——轮35回滚零净变更仓库完好；⑧bg第三刀五次顺延（轮31未跑/32崩/33-34裁剪/35中止）本轮原样携带；⑨本轮：P5探针（solve后traceC1打印r.question有无+rqid匹配·数据到手后下轮移除恢复原行）+bg监听器摘除+lib/kb二次归档（kb-trace/kb-rank/source-trust/syllabus/kb-fs/direct-solve六保留）+架构收尾dump（bg chrome.scripting/sendMessage/state）；⑩待办：探针移除/M6 stem污染观察/model-catalog候选复核。

- 轮23 P5根治+三方dump（轮22实战验证判读·bccec55）：①第四次全程绿灯+安全网实战首秀：截图2=Q6错位场景活体标本被接住（Q7结果残留+P3警示「已切到新题…上次结果属于…请重新求解」逐字实锤·qid体系实证区分两题）·截图1=Q6原错位题回归正确（A文本与页面一致·已填入回读一致·100%共识）——安全四补丁全部实战生效·错位结果无害化达成；②safeRead守卫首战立功：page.js实际在lib/非根目录（round32猜路径若未修必再崩）——bug#16修复价值实锤；③L148补全对应轮32唯一合法遗留（第二个solve退出站点·L92已有L148追加）；④page.js dump三发现：questionId=pageUrl+hash(identityParts)（L221·两题qid实证不同）/fill已有最后一道防线（L354「页面题目已变化拒绝把旧答案写入新题」·错误填入在page层本就被堵死·上轮Q6危害面=错位显示误导+填入失败非填错题）/通信机制成谜（sendMessage命中0·候选postMessage/connect/storage事件·下轮dump）；⑤根因窄化终局：错位显示=panel发solve时latestQuestion是旧题（state滞后）而page.js读当前DOM（新题）→返回新题答案按旧题语境渲染；⑥P5根治（本轮落地）：solve返回时校验r.question.questionId（page.js实际读到的题·L330实证question自带qid）≠latestQuestion.questionId（面板的题）→丢弃结果+警示·错位文本不进渲染·防御性向后兼容（字段缺失走else正常渲染）——与P3互补（P5管solve瞬间竞态·P3管solve后切题）·五道防线全景=L5结果校验/P3切题警示/P4按钮门禁/P2填入拦截/L354页面核对；⑦三方dump待判读（bg solve返回结构/page.js通信时序/panel renderResult字段）——P5后时序根因修复降级为理论优化（症状已归零）；⑧待办：bg监听器摘除顺延/stem污染M6观察（截图1/2 stem均干净·可能未触发）/model-catalog零引用候选。

- 轮22 polish真身校准+Q6安全补丁（bug#15/#16复盘）：①S-A定案：commit 0cc398a「C1 polish入库」+TODO轮3-5复盘条目+文件判据（C1_TYPE_CN/adoptRestored L354-363/refreshTrace L92·L107·L162）→原始polish曾成功入库——陈旧脚本c1-polish.js重跑的5个✓全是重复插入陷阱（锚串=补丁后行子串）·4脱靶=目标早已更优实现（B1带导航剥离L70/D1 opacity L206-207/题型中文L61）——bug#15定性=陈旧脚本+非幂等补丁→补丁三守卫（当轮dump出锚/已在则跳/语法回滚）·c1-polish.js已归档；②bug#16=探测脚本自身猜路径（readFileSync page.js 未守卫→ENOENT崩于Phase2内·写盘全在Phase3+故零写入）→safeRead存在性守卫成为全脚本标准；③访问能力实测：公开仓库页面级GitHub/Gitee均可读·深层单文件不稳·私有仓库必不可达——通道升级=每轮探测脚本dump贴回（锚点零猜测）+行动脚本运行时闸门兜底；④Q6错位窄化：panel仅从state消息取题（L50-56）·renderQuestion/renderResult共用latestQuestion（L60/L66）→面板侧同对象自洽→错位源于page.js抽取混源或消息时序竞争（模型5/5说明模型视角题自洽→时序竞争增强）——根因待page.js定位dump（本轮Phase1）；⑤安全修复先行（不等根因·四真锚）：P1 solve返回盖戳qid（L86）/P2 fill二次拦截qid不匹配（L96）/P3切题警示（L54）/P4 fillBtn门禁（L205）——无论根因·杜绝给错题填答案；⑥L148 refreshTrace补全（轮32实测唯一合法遗留）；⑦下轮：page.js真身判读→Q6根因修复+stem污染M6/bg监听器摘除顺延。

- 轮21 bg手术第一刀（轮27全程绿灯实证判读·65c6840入库）：①管线六连bug后首次全程绿灯：自审双闸实证（自指免疫0命中+const28违规0）·双模式判定·断链重扫·触碰域闸门·提交链全通；②诚实账结算：「8处断链」被Phase1实证证伪（66个运行时js零断链·kb-rank L27 search/L42 buildContext真实导出·direct-solve/api-client消费链健在）——还原：轮24用户仅报「脚本有问题」无输出·轮25-26静态推理补全成整套断链叙事=推测当观测·2a60c94哈希蒙对不构成推测合法化——判读/推测分离协议持续执行；③bg触点图85行深读：traceKb=公共日志设施不可一刀切（L10+全文~20处）/KB消息监听器L1362-1478=五import全部消费点（生死=消息源审计）/大纲管线syllabus动态import实锤（此前漏报扳回·UI已死触发源待审）/题库采集落盘链L1279-1877（native host·磁盘母本·kb-probe alarm）/第二套模型调用栈L1996-2092=与c1/api.js并存的结构性冗余（bg手术核心收益）/KB_CFG_READY与solve路径耦合L671/988/1947-1973；④M4实锤：L241 gradeRun vs L283 pasteBtn同名「粘贴文本入库」功能完全不同（成绩页解析vs题库JSON）→本轮改名（成绩页文本入库/题库JSON粘贴导入）；⑤lib/kb死活重估：kb-trace活/syllabus活(动态)/kb-doc·kb-quiz·kb-ingest·kb-store·profiles随监听器生死/kb-rank·source-trust活(默认关分支)/kb-fs触点图零出现=新候选/direct-solve引用者存疑；⑥archive 47项（38个fix-v*.js历代尸体）；⑦本轮动作：三区块全文补拍（摘除边界）+kb*消息源全仓审计+kb-fs/direct-solve定向grep+M4改名——下轮按dump出bg摘除清单（strangler fig式逐块·不大重写）。

- 轮20 UI清理+恢复收尾（轮19-26累积·管线bug账本#6-#11全复盘）：①脚本bug族：#6 IIFE缺return→undefined.forEach / #7 已知缺陷出厂（协议=修好才准发） / #8 const重赋值（no-const-assign类·--check语法层查不出运行时层） / #9 闸门域错配（预存误阻塞→baseline分离：阻塞新增·预存记账·--new-from-rev手工实现） / #10 污染向量修正（实锤=引注标记泄漏进代码·轮25标题实文可查；另两向量系推测从未确诊） / #11 自指匹配（污染扫描器匹配自身词表=数学必然；第二层=叙述文本含字面量）→修复=词表拼接构造+叙述脱敏·自指免疫0命中自证·构造消灭类别非套娃；②判读/推测分离协议（诚实账）：轮20-26多轮判读中未经贴回输出的细节（commit哈希/崩溃时序/断链明细等）系静态推理非观测——此后凡非当轮贴回一律标[推测]·锚点只认仓库实况+当轮dump·判读层同样需要闸门；③盘面（截图证实）：M1 KB十按钮消失/M3重复trace消除/M5日志可选中文本/P5c判断题Q27全链（stem导航污染下徽章正确·26-30全蓝）/0.65闸门双向/投票N=5共识100%/倒序+复制按钮在役；④KB退役落盘（以本轮Phase1重扫为准）：kb-panel+kb-roles归档·source-trust传递恢复·mammoth按引用留任；⑤待办：bg手术（kb触点live分组图=Phase4）/M4粘贴按钮定案/model-catalog复核/KB存储键缓存杀/观察项（Region双求解冷却·多选全选判分·stem残片）。

- 轮19 三问题修复+UI清理侦察（c72f7b8回归判读）：①准确率三层实锤——投票5/5→A共识100%(3415ms·api×5并行·SLB领域抽检A正确:Tengine七层/LVS四层·B/D错)·0.65闸门双向验证(51%无参考后缀/97%有参考)·bank直答18ms零开销·Q16 ABCE fill verified·17:31 fill被radio互斥拒=旧era错误BC被既有防线正确拦截；②问题1根因=轮16 P5b的!/单选题/守卫被整页污染stem反噬(Q26题块发现失败→stem含全部分组标题→judge分支被拦→L171单选text无守卫命中)——TODO轮14残余记账预言兑现；修复=P5c布尔分支(radio&&恰2选项&&文本∈正确/错误/对/错/是/否/√/×/true/false)插入P5a后·纯DOM+语义证据零stem依赖·污染免疫(行业标准)；③问题3=日志复制按钮(clipboard+按钮文字反馈1.5s·对标patternfly clipboard-copy/ux.stackexchange确认反馈模式)+倒序(render赋值唯一时插行级反转·否则dump下轮)·user-select排查；④问题2侦察(只拍不改)：panel.html结构/建国隐藏×3逻辑真身/C1按钮清单/batch-3十项死活/四html代码引用核查(零引用=死面实锤·offscreen/tabs.create不走manifest需代码级核查)/panel✅C1求解与solve✅重复trace点/user-select；⑤下轮=UI清理执行：死面html处置/判分导入+题库管理双import路径合并(渐进披露·主次分明)/batch-3死代码删除(验收已过·名单解冻)/依据区解析行去冗余(轮11预案)/stem导航文本剥离(<上一题/答题卡)/重复trace去重/建国task行处置决策。

- 轮18 自一致性N=5落地（轮19判读·b2863aa·api.js 71行真身）：①Case A+定案——chat(messages,opts)签名已在L29·opts.model/timeoutMs已消费(L35/L44)·唯一阻塞=temperature硬编码0.2(L44)——api单行参数化opts.temperature||0.2向后兼容（不加参=行为不变·波及面=solve.js L7唯一真实引用·c1-ship.js L212为生成器模板字符串非真实import·kb系列temperature属另一套栈）；②c1-ship.js生成器雷记账：内嵌solve.js源码模板——重跑会用旧模板覆盖已打补丁的solve.js(S7/S9/投票全灭)——禁跑·若重建管线先同步模板；③solve投票：锚点L118/L125现场grep命中=1·N=5 Promise.all并行温度0.6(对标0.5-0.8)·每样本extractJson+归一化后计票(optMap合法性过滤按声明位置grep条件启用·未验证不引用=变量闸门)·letters=众数·confidence=round(共识×100)(替换手拍75/55)·低共识<60% trace警示·A7多选单项40罚保留投票后·A1闸门=bank直答零模型开销·全灭优雅降级resp.text空串走原失败语义·429由chat内部退避兜底；④成本：模型路径每题5次调用·N5/T5常量可调；⑤冗余侦察启动(只拍不改)：manifest全文/html×manifest交叉(无引用=死面候选)/lib零入向引用模块扫描/panel-c1区块结构标记(含轮11预案未做的依据区解析行去冗余定位)/TODO退役名单grep——下轮按证据出删除清单(先分析后删)；⑥置信度语义变更记录：模型路径=投票支持度20-100%(原75/55手拍)·bank直答路径不变·UI显示数字变化属预期。

- 轮17 轮18判读（ec76f81·solve.js全文147行锚点清单+S8结案+Phase2路径bug#5）：①自一致性锚点全验证——A1|112|if(!letters)闸门（bank直答题零模型开销·N=5只在模型路径生效）·A2|118|单采样调用await chat([{system sys},{user usr}])（轮12grep「L117」实为L118·未盲用作锚=协议自证）·A3|119|extractJson·A4|121|valid校验·A5|123|去重排序=投票key形态·A6|125|硬编码置信度75/55（投票支持度替换靶点）·A7|126|多选单项40罚（投票后保留）·A8|115/116|sys/usr prompt逐字复用；②S8结案：L113 bankRef阈值0.65已在库=轮12best-effort确认落地·L2相似噪声修复生效存档，v1直答0.8/参考0.65/v0兜底0.85阶梯合理；③Phase2路径基准bug#5（误报家族第5例·与#2同属路径数学）：resolve('.','./api.js')应以solve.js所在目录lib/c1为基准→五条相对import全解析到不存在路径→api.js零dump——chat签名/温度可配置性/重试未知=自一致性硬前提缺失；④对标补证：自一致性必须temp>0多样性（0.7推荐·过低链坍缩=伪共识·N=5-40边际递减·MCQ字母=理想投票对象·已知局限=强错误信念投票也选错）；⑤下轮：dump lib/c1/api.js（dirname基准·Phase1已含）→Case A(chat已收options)仅solve侧N=5 Promise.all投票+投票支持度置信度+低共识<60%标记/Case B(api需向后兼容options参数·影响半径=Phase2清单)双补丁。

- 轮16 轮15判读（61e1832·审计闸门首跑抓到自己）：①三雷证伪——Phase1审计显示optionNodes L96/hasChoiceOptions L164/rawOptionNodes L95全部真实声明（轮16判读报「未验证引用」为误报·判读层漏看dump细节实锤·审计闸门同时校验代码与主张·page.js零修改正确行为）；②S9迁位成功：删L84旧行（TDZ实锤）→重插force L85之后L86「isJudge&&opts.length>2→false+traceC1」（变量闸门isJudge|85|/opts|73|/typeStr|80|/traceC1 import✓）——judge型+3+选项ReferenceError与纠正失效双雷拆除；③转发链recon：panel无executeScript·链路panel→port c1-v2→bg-c1 L17 solveQuestion(msg.question)——panel[typeEvidence] 0处=字段死亡确认，但决策降级不修：主防线P5a源头（radio+3+→single）+次防线S9题面自证（opts>2与judge定义矛盾·零转发依赖）双层覆盖两大误判形态，S7成不可达死代码无害保留（未来接通即激活）；④S9设计亮点=证据来自选项数量语义而非跨层元数据；⑤准确率剩余欠账两项：L3单采样→自一致性N=5投票（对标Self-Consistency ICLR23·GSM8K+17.9%·N=5-10·温度0.5-0.8·投票支持度=真置信度·「L117 chat」行号未经实文验证不作锚点）+S8阈值死活未知（轮12 best-effort未确认）——本轮dump solve.js全文+chat来源模块真身出锚，下轮按真锚实现。

- 轮14（补写·原entry因子串碰撞被跳过）: 真锚修复c0459a6——judge值定案(judgement→judge·轮13零候选之谜)；L170判断分支无守卫实锤(Q6定案)；P5a radio且选项>2→single前置于文本标记；P5b judge分支加固(!单选+恰2选项·truefalse豁免)；S9安全化重写(q.options>2语义矛盾式·traceC1导入核查✓)。
- 轮15 变量审计闸门落地（c0459a6判读+自查纠错）：①雷报告证伪——Phase1审计显示opts在L73已声明，轮16「S9自埋opts雷」判断错误；真雷两个且都漏看：TDZ（S9在L84·let isJudge在L85之前赋值→judge型+3+选项即ReferenceError）+优先级（L86 isJudge=true在S9后强制覆盖·纠正必失效）——dump已示L84-86顺序而判读未察。②未验证变量审计：P5a/P5b的optionNodes与轮12的hasChoiceOptions均未验证（node --check只查语法不查引用；radio页hasRadio=true即求值→read崩；checkbox页同险）——审计驱动条件修复：未声明则换rawOptionNodes（声明+位置序校验）/hasCheckbox独立成立。③S9迁位：删旧行→重插于force行之后「isJudge&&opts.length>2→false+trace」（变量闸门全dump验证）。④协议升级：变量存在性闸门=插入代码每个标识符须dump见过声明（对标eslint no-undef/no-use-before-define·node --check=语法层/grep审计=引用层最小实现）；TODO幂等锚点「- 轮N 」防子串碰撞。⑤转发链recon：panel无executeScript/pageAction→q经state链·typeEvidence存留待本轮dump判定；source修复(P5a)为主·纵深(S9)为辅·转发修复视recon下轮定。待下轮：转发修复(如需)+自一致性N=5投票。

- 轮13 失败复盘+S9落地（经轮14重发执行）：①adaptive定位器两正则零命中type=judgement赋值——该字面值在page.js不存在，轮12对判断分支的行级描述部分来自dump摘要记忆重构（P1a/P1b/P2/P3锚点经命中=1验证为真·判断分支写法为假设）；教训升级：补丁当轮必须现场grep为准，记忆摘要会漂移。②检查器误报#4：轮14 Phase0健康检查把status任何输出当异常——19个??未跟踪文件=历轮管线脚本（ship轮起从未入库·既往Phase0或按路径scope或不中止，轮14首次全局硬中止即触雷）；原则固化：只对已知坏模式中止（已跟踪M/A/D变更），??管线脚本=常态；Phase0检查块本轮起为规范实现后续照抄不再重写。③卫生债：.gitignore+=c1-*.js/p0-*.js。④S9落地：type=judgement类+typeEvidence=radio+opts>=3→isJudge=false+trace（锚点=轮12 S7自写行命中=1），第6题功能级修复；badge归正待P5（锚点以Phase1 dump真身为准）。⑤生效前提=typeEvidence流到panel.q（bg转发丢字段与否Phase2 dump判定·若丢轮15补搬运）。轮15(下轮)：P5按dump真身出锚+bg转发修复(如需)+自一致性N=5投票（solve.js L117 chat锚点·轮12 Phase2c已侦察）。

- 轮11 题型误判+准确率三层根因判读（截图4例互证+对标搜索）：①L1题型判定——建国read对eco.issedu365.com把radio单选判成多选（建国badge自证·4例全错），C1如实继承无交叉验证；轮6防御在错误type下反向放大：S3多选prompt「至少两个」逼模型在单选题给出BC(55%)——第5题D(40%)vs BC(55%)两次求解=错误指令下不稳定实锤，S2/S4把正确行为（单选1项）误判为存疑；②L2相似参考噪声——23%(磁盘快照)/42%(OSS)/45%(VPC)全不相关，normalizeString中文短题干判别力差（行业实测单字Jaccard 82.9%无关对过线/精度0.07%，3-gram+DF剔除高频是标准解），0.4阈值过低；③L3单采样不稳定——温度0.2一次采样无自一致性投票，置信度是拍的。对标：AI自动答题助手题型判定=radio/checkbox/text DOM硬证据+站点模板；Self-Consistency(ICLR23·GSM8K+17.9%)N=5-10温度0.5-0.8多数投票+投票支持度=真置信度；中文相似度=3-gram+DF双口径。决策：暂停扩展先修准确率——预览不可靠则人工核对失效，且错误prompt诱导错答+成绩页解析失败会固化错误凭证pv=1（自愈回线地基）。证据附注：选项摘要混入「<上一题下一题」按钮文本=stem-clean平台清洗缺口。轮11侦察三真身：page.js read（题型判定/提取/平台适配）+similarity.js+stem-clean.js→轮12修：read传inputType硬证据/C1交叉验证/相似度3-gram+阈值收紧/自一致性N=5投票/依据区去冗余。

- 轮10 归档对齐kb-fs真身：135行dump判读——appendNew(profileId,kind,items[])三参/句柄权限内部自理/reason码不抛错/items契约hash必填(L79无hash静默丢弃)/kind不校验KINDS(grades.jsonl不被clearProfile清理=已知孤儿·审计留痕语义可接受)；归档bug定案=三签名违约(arg3字符串→L79 items.filter炸·arg2会建双后缀·dir语义错)，数据无损(bank先落库+独立catch)。修复：tryArchive重写(items[]带确定性hash=c1|kind|q|a|d→同数据去重·修复留审计史→appendNew(c1,kind,items)+reason码诚实显示+added计数)；refreshFs显示目录名+授权态。至此C1依赖全部模块体均已逐行读毕。

- 轮9 轮8闭环验证+归档bug侦察：成绩页DOM读取端到端实证——解析30/修复10/升级1/新增17/库232→249；审计复跑多字母0→10（本卷10道多选全修复）·MapReduce A→ACD pv0→1（起点病灶自愈实锤）；数字全对账：232+17=249 ✓ 10+1+17+2=30 ✓ 226-10+1+17=234 ✓ 零误报零重复（水印未误捕）；G2题头剥离命中旧键由修复>0实证；trace 16:27vs16:45=轮6前后活对照（旧[A]84%builtin直答错→新[多选]→模型ACD→option-0/2/3落页）。新bug：归档「items.filter is not a function」——根因=轮8凭K段行号猜appendNew签名未先读模块体（协议违规自查）；数据无损（bank先落库·归档尽力而为·catch诚实披露）；本轮dump kb-fs真身后下轮对齐tryArchive。存档：bg L1847 KB旧管线有pv计数但字母仍截断→采集侧截断实锤；.gitignore L19 audit-*.js=需-f原因。治理状态：234单字母池单选可信；他卷多选截断条目待各自重做修复——做卷即治理，自愈回线operational。

- 轮7 多选修复验证+题库审计判读：截图实证轮6修复链端到端——S2守卫触发（题库v1多选仅1项…降级问模型）→模型+题库参考→[ACD]→落页勾选A/C/D（B未勾）；badge 75%·模型+题库参考·建国apiConfig=两段式配置首次实战实证；UI polish全部在位。审计实锤：232条全单字母·0多字母·0answerText，对照卷面结构(15单+10多+5判)→KB时代采集系统性首字母截断实锤；MapReduce条目letters=A(真值ACD·answerText空·v1)→此前84% v1徽章=假置信——守卫+模型救援对自家脏数据生效，防御双路架构自证。v1语义修正：单选可信/多选仅代表「曾判分·字母可能截断」；库无type字段→无法枚举损坏条目→守卫路由为正确系统响应（226=疑似上限）。自愈设计（轮8·待本轮bank.js真身）：判分回环=权威修复源——pv=1覆盖存量letters+修复计数+trace「凭证修复A→ACD」，pv=0不碰v1；修复后多选恢复直答省模型调用；pv=1覆盖同样修正单选历史误答。行动：做完本卷→提交→成绩页全文粘贴判分导入（一次最多修复30条含~10多选）→重跑audit验证letters=ACD。化妆backlog：建国残留文案（置信度80%自动填写/Alt快捷键提示）与在手模式语义不符。

- 轮6 多选修复：截图实证多选题(Q24 MapReduce)仅填A——填入管线如实工作，根因在求解层三缺口：q.type未用(类型盲区)/模型prompt非题型感知(14:10旧era模型对多选回单字母[C]实证)/无题型×答案数一致性守卫。对标：ocsjs协议type直传+多选答案分隔符串；cxflow MULTI_PROMPT("多选必须出字母串，丢给文本生成会回来一整句话，提交即错")+提取≥2字母硬闸+低置信不硬交。修复：solve.js v2.1类型感知(S1 typeStr/typeMulti/判断强制/S2 v1多选少项降级问模型/S3多选专用prompt含独立判断/S4模型少项降置信40/S5 v0守卫/S6轨迹标注)+panel多选少项警示；审计脚本audit-c1-bank.js待导出JSON后运行(确认MapReduce条目原始答案+232条质量分布)。观察项：page.js fill不清除预选中项(换题重填场景verified:false诚实披露)——不改page.js(建国共用)，入backlog。

- 轮3-5 复盘：polish 10补丁由polish2写盘成功（截图实证G1/A2生效）但三次中止均未入库——轮3计数公式误报(adoptRestored实为2处)、轮4演练基准路径误报(resolve(lib/c1,./)幻影)、polish3 A1 trim误报(.trim()吃掉porcelain首列空格)。检查器三连误报教训：检查器自身也要过闸门；先校验后写盘保住零污染。本轮修正状态检查(子串匹配)后原样入库。

- 轮1 c1-ship：TODO台账独立入库✓；Phase6语法闸门拦截 panel-c1.js（init ping 行缺一右括号，我方笔误）——闸门首次实战生效，零坏码入库；4个完好文件留工作区。
- 轮2 hotfix：括号修复 + 作答/设置宿主fallback链（settings-view/practice-workspace为未实证id）+ 导入JSON改走runtime实证的applyGrades（弃用未验证的putEntry）+ clearC1Trace条件兜底 + 全闸门重放后才提交。
