// c1-prep.js - batch2归档(真ORPHAN·零引用保险grep) + C1移植素材拍摄(core引擎全文/求解管线关键段/铸v1段)
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
function read(p){try{let s=fs.readFileSync(p,'utf8');if(s.charCodeAt(0)===0xFEFF)s=s.slice(1);return s;}catch(e){return '';}}

console.log('=== batch-2 归档（真 ORPHAN · 每个文件归档前先搜主文件零引用）===');
const HITS=['background.js','panel.js','panel.html','manifest.json','lib/page.js','lib/kb/kb-panel.js','lib/solver.js','lib/api-client.js','lib/course-panel.js','lib/panel-layout.js','lib/panel-log.js','lib/kb/kb-doc.js'];
const candidates=['lib/llm.js','lib/huawei-adapter.js','lib/page-write.js','lib/core/index.js','manifest.firefox.json','help.html','help.js','help.css','api-runner.js','api-runner.html'];
fs.mkdirSync('archive/batch2',{recursive:true});
let moved=0,lines=0;
candidates.forEach(rel=>{
  const needle=path.basename(rel);
  let citedBy='';
  HITS.forEach(h=>{const s=read(h);if(s&&s.indexOf(needle)>=0)citedBy+=h+' ';});
  if(citedBy){console.log('  ⚠ '+rel+' 被 ['+citedBy.trim()+'] 字符串引用——跳过待人工判读');return;}
  const src=path.resolve(rel);
  if(!fs.existsSync(src)){console.log('  跳过(不存在): '+rel);return;}
  const dst=path.resolve('archive/batch2/'+rel);fs.mkdirSync(path.dirname(dst),{recursive:true});
  try{cp.execSync('git mv "'+src+'" "'+dst+'"',{stdio:'pipe'});}catch(e){fs.renameSync(src,dst);}
  moved++;lines+=read(dst).split('\n').length;console.log('  ✓ '+rel+' → archive/batch2/ ('+lines+' 行累计)');
});
console.log('  batch-2: 移动 '+moved+' 文件');
cp.execSync('git add -A',{stdio:'pipe'});
try{cp.execSync('git commit -m "archive-batch2: 真孤儿代码归档(llm/huawei-adapter/page-write/core-index/firefox/help/api-runner)"',{stdio:'pipe'});console.log('  commit ok');}catch(e){console.log('  commit: 无变更');}

console.log('\n=== C1 移植素材 A：bank.js 母本（core 引擎 + 存储，全文）===');
['lib/core/text.js','lib/core/string-similarity.js','lib/core/similarity.js','lib/core/matcher.js','lib/kb/kb-store.js','lib/kb/kb-trace.js','lib/stem-clean.js'].forEach(p=>{
  const s=read(p);if(!s){console.log('\n---- '+p+' 不存在 ----');return;}
  const L=s.split('\n');console.log('\n---- '+p+' ('+L.length+' 行) ----');
  L.forEach((l,i)=>console.log('|'+(i+1)+'|'+l.slice(0,200)));
});

console.log('\n=== C1 移植素材 B：solve.js 母本（direct-solve 关键段）===');
function ctxDS(tok,bef,aft,tag){const L=read('lib/kb/direct-solve.js').split('\n');let n=0;for(let i=0;i<L.length;i++){if(n>=2)break;if(L[i].indexOf(tok)>=0){n++;console.log('-- '+tag+' @'+(i+1)+' --');for(let k=Math.max(0,i-bef);k<=Math.min(L.length-1,i+aft);k++)console.log('|'+(k+1)+'|'+L[k].slice(0,200));}}if(!n)console.log('-- '+tag+' 未命中 --');}
ctxDS('题库扫描',3,32,'S1 扫描器全body');
ctxDS('直答文本锚定',3,30,'S2 锚定全body');
ctxDS('判断',3,22,'S3 判断归一化');
ctxDS('bestOP',2,18,'S4 选项文本映射');
ctxDS('requestAnswer',0,20,'S5 管线入口签名');

console.log('\n=== C1 移植素材 C：bank.js 铸v1母本（bg 成绩页段）===');
function ctxBG(tok,bef,aft,tag,maxN){maxN=maxN||2;const L=read('background.js').split('\n');let n=0;for(let i=0;i<L.length;i++){if(n>=maxN)break;if(L[i].indexOf(tok)>=0){n++;console.log('-- '+tag+' @'+(i+1)+' --');for(let k=Math.max(0,i-bef);k<=Math.min(L.length-1,i+aft);k++)console.log('|'+(k+1)+'|'+L[k].slice(0,200));}}if(!n)console.log('-- '+tag+' 未命中 --');}
ctxBG('凭证',3,28,'B1 凭证铸v1');
ctxBG('题干匹配就地更新',3,22,'B2 就地更新');
ctxBG('kb-doc',2,15,'B3 文档导入调用点');
ctxBG('kbDoc',2,15,'B3b 文档导入调用点(alt)');
function ctxKP(tok,bef,aft,tag,maxN){maxN=maxN||1;const L=read('lib/kb/kb-panel.js').split('\n');let n=0;for(let i=0;i<L.length;i++){if(n>=maxN)break;if(L[i].indexOf(tok)>=0){n++;console.log('-- '+tag+' @'+(i+1)+' --');for(let k=Math.max(0,i-bef);k<=Math.min(L.length-1,i+aft);k++)console.log('|'+(k+1)+'|'+L[k].slice(0,200));}}if(!n)console.log('-- '+tag+' 未命中 --');}
ctxKP('kb-doc',2,18,'B4 panel文档导入入口');
ctxKP('kb-fs',2,12,'B5 磁盘归档调用点(事件驱动改造参考)');

console.log('\n=== 推送 ===');
try{console.log('push: '+cp.execSync('git push origin master 2>&1',{encoding:'utf8'}).trim());}catch(e){console.log('push: '+String(e.stderr||e.message).slice(0,120));}
console.log('\n=== 下一步 ===');
console.log(' 素材A/B/C全部贴回 → 下一轮写 lib/c1/{bank,solve,trace}.js（照真身移植，不凭记忆）');
