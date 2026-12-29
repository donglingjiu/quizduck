// archive-batch1.js - 机械归档（只移动零风险文件）+ 动态引用侦察（为batch-2取证：sidePanel/executeScript/HTML引用/孤儿代码真死活）
const fs=require('fs'),path=require('path'),cp=require('child_process');
function read(p){try{return fs.readFileSync(p,'utf8');}catch(e){return '';}}
console.log('=== 归档 batch-1（机械批：codebase-dump + fix/recon/临时脚本）===');
fs.mkdirSync('archive',{recursive:true});
let moved=0,lines=0;
function mv(rel,dest){const src=path.resolve(rel);if(!fs.existsSync(src)){console.log('  跳过(不存在): '+rel);return;}
  const dst=path.resolve(dest);fs.mkdirSync(path.dirname(dst),{recursive:true});
  try{cp.execSync('git mv "'+src+'" "'+dst+'"',{stdio:'pipe'});}catch(e){fs.renameSync(src,dst);}
  moved++;try{lines+=read(dst).split('\n').length;}catch(e){}}
if(fs.existsSync('codebase-dump')){try{cp.execSync('git mv codebase-dump archive/codebase-dump',{stdio:'pipe'});console.log('  codebase-dump/ → archive/ (整目录)');moved++;}catch(e){fs.renameSync('codebase-dump','archive/codebase-dump');console.log('  codebase-dump/ → archive/ (rename)');moved++;}}
else console.log('  codebase-dump 已归档');
fs.readdirSync('.').forEach(f=>{if(/^fix-v\d+.*\.js$/.test(f)||/^(recon-|fix-v\d+-recon)/.test(f)||['verify-repo.js','migrate-kb.mjs','AUDIT-REPORT.txt','inventory-c0.js'].indexOf(f)>=0){mv(f,'archive/'+f);}});
console.log('  移动文件数: '+moved+' · 约 '+lines+' 行出库');
cp.execSync('git add -A',{stdio:'pipe'});
try{cp.execSync('git commit -m "archive-batch1: codebase-dump快照+37个补丁/侦察脚本移入archive（机械批，零风险）"',{stdio:'pipe'});console.log('  commit ok');}catch(e){console.log('  commit: 无变更');}
try{console.log('  push: '+cp.execSync('git push origin master 2>&1',{encoding:'utf8'}).trim());}catch(e){console.log('  push: '+String(e.stderr||e.message).slice(0,120));}

console.log('\n=== 动态引用侦察（batch-2 取证）===');
function grepIn(file,pats,tag){const s=read(file);if(!s){console.log('  ['+tag+'] '+file+' 不存在');return;}
  s.split('\n').forEach((l,i)=>{for(const p of pats){if(l.indexOf(p)>=0){console.log('  '+file+':'+(i+1)+': '+l.trim().slice(0,170));break;}}});}
console.log('-- D1 sidePanel 注册（panel.html 真实加载方式）--');
grepIn('background.js',['sidePanel.setOptions','sidePanel'],'D1');
console.log('-- D2 executeScript files 注入清单（content 侧真实文件）--');
grepIn('background.js',['executeScript'],'D2');
grepIn('lib/course-runtime.js',['executeScript'],'D2b');
console.log('-- D3 HTML 静态引用（<script>/<link>）--');
['panel.html','help.html','native-setup.html','api-runner.html','third-party.html'].forEach(h=>{const s=read(h);if(!s)return;s.split('\n').forEach((l,i)=>{if(/<script[^>]*src=|<link[^>]*href=/.test(l))console.log('  '+h+':'+(i+1)+': '+l.trim().slice(0,170));});});
console.log('-- D4 孤儿代码真死活（字符串级引用）--');
['page-write','huawei-adapter',"lib/llm","llm.js","api-runner","course-runtime","course-page","kb-quiz","kb-doc","syllabus","firefox"].forEach(tok=>{let n=0;['background.js','panel.js','lib/page.js','lib/kb/kb-panel.js','lib/solver.js','lib/contracts.js','lib/contracts-qbank.js','lib/qbank-lite.js','panel.html','manifest.json'].forEach(p=>{const s=read(p);if(!s)return;const c=s.split(tok).length-1;if(c>0){n++;console.log('  「'+tok+'」← '+p+' ×'+c);}});if(!n)console.log('  「'+tok+'」全库主文件零引用 ✓死');});
console.log('-- D5 course 模块触发链（它何时运行？）--');
grepIn('background.js',['course-runtime','course-page','course-platforms','course'],'D5');
console.log('-- D6 manifest 全文（content_scripts/sidePanel/permissions 终审）--');
read('manifest.json').split('\n').forEach((l,i)=>console.log('  |'+(i+1)+'|'+l.trim().slice(0,170)));
