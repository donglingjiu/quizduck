// recon-v84.js - 纯侦查零修改：读者body/filler body/DOM侦察/母本进店(v1出处)/st构造器全集/权威判定后文/直答扫描body/锚定body + v83落地验证
const fs=require('fs');
function read(p){let s=fs.readFileSync(p,'utf8');if(s.charCodeAt(0)===0xFEFF)s=s.slice(1);return s;}
const BG='background.js',PJ='panel.js',KP='lib/kb/kb-panel.js',DS='lib/kb/direct-solve.js';
const FILES=[BG,PJ,KP,DS,'lib/kb/kb-trace.js'];
function ctxAll(tok,bef,aft,tag,maxN){maxN=maxN||2;let n=0;FILES.forEach(p=>{if(n>=maxN||!fs.existsSync(p))return;const L=read(p).split('\n');for(let i=0;i<L.length;i++){if(n>=maxN)break;if(L[i].indexOf(tok)>=0){n++;console.log('-- '+tag+' | '+p+' @'+(i+1)+' --');for(let k=Math.max(0,i-bef);k<=Math.min(L.length-1,i+aft);k++)console.log('|'+(k+1)+'|'+L[k].slice(0,190));}}});if(!n)console.log('-- '+tag+' | 无「'+tok+'」--');}
function slice(p,from,n,tag){let L;try{L=read(p).split('\n');}catch(e){console.log('-- '+tag+' | '+p+' 读取失败 --');return;}console.log('-- '+tag+' | '+p+' @'+from+' --');for(let i=from-1;i<Math.min(from-1+n,L.length);i++)console.log('|'+(i+1)+'|'+L[i].slice(0,190));}
function grepAll(tok,tag){let n=0;FILES.forEach(p=>{if(!fs.existsSync(p))return;const L=read(p).split('\n');L.forEach((l,i)=>{if(l.indexOf(tok)>=0){n++;console.log('  '+p+':'+(i+1)+': '+l.trim().slice(0,175));}});});if(!n)console.log('  ['+tag+'] 无——★实锤');}

console.log('=== R1 ★读者body：题干从哪个节点来（可见性门v85插点）===');
ctxAll("题型真源", 48, 8, 'R1a 题型真源行+上游读者', 1);
grepAll("reader报", 'R1b reader报日志点');

console.log('=== R2 ★填写器body：fillStep 点的是哪套控件（隐藏控件防护v85插点）===');
grepAll("function fillStep", 'R2a 定义');
grepAll("fillStep", 'R2b 全部引用');
ctxAll("开始填写 期望", 6, 30, 'R2c 填写入口上下文', 1);

console.log('=== R3 DOM侦察body（input=16勾选8的统计逻辑）===');
ctxAll("DOM侦察", 10, 28, 'R3', 2);

console.log('=== R4 ★磁盘母本进店 body（v1出处审计）===');
ctxAll("磁盘母本进店", 40, 6, 'R4a', 1);
grepAll("母本", 'R4b 全部引用');

console.log('=== R5 ★v1写者全集（谁在st[]上盖v=1——凭证出处总审计）===');
grepAll(".v = 1", 'R5a v=1写者');
grepAll("v: 1", 'R5b v:1构造');
grepAll("pv:", 'R5c pv字段');

console.log('=== R6 ★权威判定后文：答案在哪装配（v1强制权威v85插点）===');
ctxAll("题库权威判定", 12, 35, 'R6', 2);

console.log('=== R7 ★直答扫描器body（v0@99%压过v1@100%的选择逻辑）===');
slice(DS, 30, 70, 'R7a direct-solve头部');
ctxAll("题库直答候选", 20, 6, 'R7b 直答候选上下文', 1);

console.log('=== R8 锚定body（v1字母→当前页映射的复用点）===');
ctxAll("直答文本锚定", 22, 8, 'R8', 1);
grepAll("kbBankDirectOn", 'R8b 直答开关');

console.log('=== RV v83落地验证（仓库内应有，加载与否看运行trace）===');
grepAll("_vN83", 'RV1 G1凭证回填');
grepAll("_doRestart83", 'RV2 doRestart统一闸');
grepAll("kbLoopPauseAt: 0", 'RV3 熔断清除');
grepAll("填写失败", 'RV4 填写失败+End');

console.log('=== RECON-v84 完毕（零修改）===');
