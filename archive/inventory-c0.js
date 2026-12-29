// inventory-c0.js - C0冻结tag + 仓库只读盘点：入口/引用图/死文件候选/归档候选/行数账本（不删任何文件）
const fs=require('fs'),path=require('path'),cp=require('child_process');
const SKIP=['node_modules','.git','dist','build','.vscode','kb-data','knowlage','archive'];
function walk(dir,base){base=base||dir;let out=[];let ents;try{ents=fs.readdirSync(dir,{withFileTypes:true});}catch(e){return out;}
  for(const en of ents){if(SKIP.indexOf(en.name)>=0)continue;const full=path.join(dir,en.name);
    if(en.isDirectory()){out=out.concat(walk(full,base));}
    else if(/\.(js|mjs|json|md|txt|html|css)$/.test(en.name)){let lines=0;try{lines=fs.readFileSync(full,'utf8').split('\n').length;}catch(e){}out.push({rel:path.relative(base,full).replace(/\\/g,'/'),full:full,lines:lines});}}
  return out;}
const files=walk('.');
console.log('=== C0 冻结 ===');
try{cp.execSync('git add -A',{stdio:'pipe'});cp.execSync('git commit -m "C0: 冻结点——v100终态存档，C1重构起点"',{stdio:'pipe'});console.log('commit ok');}catch(e){console.log('commit: 无新变更或已冻结');}
try{cp.execSync('git tag -f C0-freeze',{stdio:'pipe'});cp.execSync('git push origin --tags 2>&1',{stdio:'pipe'});console.log('tag C0-freeze 已推送');}catch(e){console.log('tag: '+String(e.stderr||e.message).slice(0,120));}

console.log('\n=== manifest 入口 ===');
let mf={};try{mf=JSON.parse(fs.readFileSync('manifest.json','utf8'));}catch(e){console.log('manifest.json 解析失败: '+e.message);}
const entries=new Set();
function addEntry(p){if(typeof p==='string'){entries.add(p.replace(/^\.?\//,'').replace(/\\/g,'/'));}}
addEntry(mf.background&&(mf.background.service_worker||mf.background.scripts&&mf.background.scripts[0]));
(mf.content_scripts||[]).forEach(cs=>(cs.js||[]).forEach(addEntry));
(mf.web_accessible_resources||[]).forEach(r=>{(Array.isArray(r)?r:r.resources||[]).forEach(addEntry);});
if(mf.action&&mf.action.default_popup)addEntry(mf.action.default_popup);
console.log('  入口: '+Array.from(entries).join(', '));

console.log('\n=== 引用图 ===');
const RE_IMP=/(?:import\s[^'\";]*?|import\s*\(\s*|require\s*\(\s*)['\"]([^'\"]+)['\"]/g;
const byTarget={},importedBy={},importList={};
for(const f of files){if(!/\.m?js$/.test(f.rel))continue;let src='';try{src=fs.readFileSync(f.full,'utf8');}catch(e){continue;}
  let m;RE_IMP.lastIndex=0;const deps=[];
  while((m=RE_IMP.exec(src))){let t=m[1];if(!t.startsWith('.')&&!t.startsWith('/'))continue;
    const base=path.dirname(f.full);let cand=path.join(base,t);
    if(!fs.existsSync(cand)){if(fs.existsSync(cand+'.js'))cand+='.js';else if(fs.existsSync(cand+'.mjs'))cand+='.mjs';else if(fs.existsSync(path.join(cand,'index.js')))cand=path.join(cand,'index.js');}
    const rel=path.relative('.',cand).replace(/\\/g,'/');
    deps.push({raw:t,rel:rel});
    (byTarget[rel]=byTarget[rel]||[]).push(f.rel);
    if(!fs.existsSync(cand)){(importList[f.rel]=importList[f.rel]||[]).push('BROKEN→'+t);}}}
for(const f of files){if(!/\.m?js$/.test(f.rel))continue;importedBy[f.rel]=(byTarget[f.rel]||[]).filter(x=>x!==f.rel);}

console.log('\n=== 分类账本 ===');
const orphan=[],alive=[],entriesList=[],archive=[];
for(const f of files){
  const isEntry=entries.has(f.rel);
  const cited=(importedBy[f.rel]||[]).length>0;
  if(isEntry){entriesList.push(f);continue;}
  if(/^fix-v\d+\.js$/.test(f.rel)||/^(inventory|check|tmp|gen|chk)/.test(path.basename(f.rel))){archive.push(f);continue;}
  if(/\.m?js$/.test(f.rel)){
    if(cored(f.rel)){alive.push(f);continue;}
    function cored(){return false;}
  }
  if(!cited){orphan.push(f);}else{alive.push(f);}}
function cored(rel){return /lib\/kb\/(kb-trace|kb-store|kb-ingest|kb-quiz|syllabus|direct-solve|kb-panel)\.js$/.test(rel);}

console.log('\n-- 入口文件 --');entriesList.forEach(f=>console.log('  '+f.rel+' — '+f.lines+' 行'));
console.log('\n-- ALIVE（被引用）--');alive.sort((a,b)=>b.lines-a.lines).forEach(f=>console.log('  '+f.rel+' — '+f.lines+' 行 ← '+(importedBy[f.rel]||[]).join(', ')));
console.log('\n-- ORPHAN（无引用·死文件候选·不删待确认）--');orphan.sort((a,b)=>b.lines-a.lines).forEach(f=>console.log('  '+f.rel+' — '+f.lines+' 行'));
console.log('\n-- 归档候选（fix-v*/临时脚本）--');archive.sort((a,b)=>b.lines-a.lines).forEach(f=>console.log('  '+f.rel+' — '+f.lines+' 行'));

console.log('\n-- BROKEN import（引用了不存在文件）--');
let nb=0;for(const k in importList){if(importList[k].length){nb++;console.log('  '+k+' → '+importList[k].join(', '));}}
if(!nb)console.log('  无');

console.log('\n=== 行数总账 ===');
const byDir={};let total=0;
for(const f of files){const d=f.rel.split('/').slice(0,-1).join('/')||'(根)';byDir[d]=(byDir[d]||0)+f.lines;total+=f.lines;}
for(const d in byDir)console.log('  '+d+' — '+byDir[d]);
console.log('  合计 '+total+' 行 / '+files.length+' 文件');
console.log('\n=== 下一步 ===');
console.log('  1. ORPHAN 清单贴回 → 确认后移入 archive/');
console.log('  2. C1 按新架构重写（background/panel/content/lib×3）');
