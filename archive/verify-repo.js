// verify-repo.js - 仓库指纹：每轮分析前跑一次，贴回输出即可对账
const crypto=require('crypto'),fs=require('fs'),cp=require('child_process');
function sha8(p){try{return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0,8);}catch(e){return '--------';}}
const files=['manifest.json','background.js','panel.js','README.md'];
['lib','lib/kb'].forEach(d=>{try{fs.readdirSync(d).forEach(f=>{if(/\.m?js$/.test(f))files.push(d+'/'+f);});}catch(e){}});
let head='nogit';try{head=cp.execSync('git log --oneline -1',{encoding:'utf8'}).toString().trim();}catch(e){}
console.log('repo@'+new Date().toISOString().slice(0,16)+' · HEAD: '+head+' · '+files.length+' files');
files.forEach(p=>{let L=[];try{L=fs.readFileSync(p,'utf8').split('\n');}catch(e){}
  const fns=[];for(const l of L){const m=l.match(/(?:^|\s)(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=/);if(m&&fns.length<5)fns.push(m[1]||m[2]);}
  console.log(p+' | '+L.length+'行 | '+sha8(p)+' | '+fns.join(','));
});
