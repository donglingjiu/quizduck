import fs from 'fs'; import path from 'path';
const ROOT = 'C:/Users/ghfan/Desktop/kiddle/knowlage/quizduck-kb';
function stripBom(s){return s.charCodeAt(0)===0xFEFF?s.slice(1):s;}
function kbHash(s){let h=5381;const str=String(s);for(let i=0;i<str.length;i++){h=((h<<5)+h+str.charCodeAt(i))|0;}return 'kb-'+(h>>>0).toString(16);}
function cleanStem(s){return String(s||'').replace(/^\s*\d{1,3}\s*[\.、．]\s*/,'').replace(/^\s*\[?(单选题|多选题|判断题)\]?\s*/,'').replace(/\s+/g,' ').trim();}
function normKey(s){return cleanStem(s).toLowerCase().replace(/[，,。．\.、\s]/g,'');}
function parseQOpts(q){const s=String(q||'');const re=/(?:^|\s)([A-F])\s*[:：.、．]\s*/g;const marks=[];let m;while((m=re.exec(s)))marks.push({key:m[1],at:m.index+m[0].length,markStart:m.index});if(marks.length<2)return null;const stem=s.slice(0,marks[0].markStart).replace(/\s+/g,' ').trim();const options=marks.map(function(mk,i){return{key:mk.key,text:s.slice(mk.at,i+1<marks.length?marks[i+1].markStart:s.length).replace(/\s+/g,' ').trim()};});if(!stem||stem.length<8||options.some(function(o){return !o.text;}))return null;return{stem,options};}
function ansToText(ans,options){return (String(ans||'').match(/[A-F]/g)||[]).map(function(L){const o=(options||[]).find(function(x){return x.key===L;});return o?o.text:'';}).filter(Boolean).join('#');}
function textToLetters(texts,options){const list=String(texts||'').split('#').filter(Boolean);const out=[];for(const t of list){const cl=t.replace(/\s+/g,'').toLowerCase();const o=options.find(function(x){return x.text.replace(/\s+/g,'').toLowerCase()===cl;})||options.find(function(x){const ox=x.text.replace(/\s+/g,'').toLowerCase();return ox&&(ox.includes(cl)||cl.includes(ox));});if(!o)return null;if(!out.includes(o.key))out.push(o.key);}return out.join('');}
if(!fs.existsSync(ROOT)){console.log('KB目录不存在: '+ROOT);process.exit(1);}
let totalIn=0,totalOut=0,totalUp=0,totalLegacy=0,totalSup=0,totalConflict=0;
for(const d of fs.readdirSync(ROOT)){const p=path.join(ROOT,d,'quiz.jsonl');if(!fs.existsSync(p))continue;
  const lines=stripBom(fs.readFileSync(p,'utf8')).split('\n').filter(function(s){return s.trim();});
  const groups=new Map();let up=0,leg=0,sup=0;
  for(const ln of lines){let o;try{o=JSON.parse(ln);}catch(e){continue;}
    const pq=parseQOpts(o.text||'');
    if(pq&&o.answer){up++;const at=ansToText(o.answer,pq.options);const key=normKey(pq.stem);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({stem:pq.stem,options:pq.options,answer:o.answer,answerText:at,src:o.src,at:o.at||0});}
    else{leg++;const key=normKey(o.text||'');if(!groups.has(key))groups.set(key,[]);groups.get(key).push({raw:o});}}
  const outRows=[];const conflicts=[];let idx=0;
  for(const [key,grp] of groups){idx++;const ups=grp.filter(function(g){return g.stem;});const raws=grp.filter(function(g){return g.raw;});
    if(ups.length){
      const votes=new Map();ups.forEach(function(u){if(!u.answerText)return;const w=(String(u.src||'').indexOf('verified')>=0)?3:1;votes.set(u.answerText,(votes.get(u.answerText)||0)+w);});
      const vs=[...votes.entries()].sort(function(a,b){return b[1]-a[1];});
      const optVotes=new Map();ups.forEach(function(u){const k=u.options.map(function(o){return o.key+'|'+o.text;}).join('§');optVotes.set(k,(optVotes.get(k)||0)+1);});
      const topOpt=[...optVotes.entries()].sort(function(a,b){return b[1]-a[1];})[0][0];
      const options=topOpt.split('§').map(function(t){const pr=t.split('|');return{key:pr[0],text:pr.slice(1).join('|')};});
      let winner='',letters=ups[0].answer||'';
      if(vs.length){winner=vs[0][0];const tl=textToLetters(winner,options);if(tl)letters=tl;}
      if(vs.length>1)conflicts.push({stem:ups[0].stem.slice(0,40),variants:vs.map(function(v){return v[0]+'×'+v[1];}).join(' / ')});
      const srcs=ups.map(function(u){return String(u.src||'quizduck-bank');});const srcV=srcs.find(function(s){return s.indexOf('verified')>=0;});
      outRows.push({hash:kbHash(d+'|quiz|'+ups[0].stem),text:ups[0].stem,options,answer:letters,answerText:winner,explain:'',src:srcV||srcs[0],at:Math.max.apply(null,ups.map(function(u){return u.at||0;}))});
      sup+=raws.length;
    }
    else raws.forEach(function(r){outRows.push(r.raw);});}
  fs.writeFileSync(p,outRows.map(function(r){return JSON.stringify(r);}).join('\n')+'\n','utf8');
  totalIn+=lines.length;totalOut+=outRows.length;totalUp+=up;totalLegacy+=leg;totalSup+=sup;totalConflict+=conflicts.length;
  console.log('['+d+'] 输入'+lines.length+'行 → 归并'+outRows.length+'行（升级'+up+' · legacy保留'+leg+' · 同题吸收'+sup+' · 冲突组'+conflicts.length+'）');
  conflicts.slice(0,8).forEach(function(c){console.log('  ⚠ 冲突: '+c.stem+' ← '+c.variants);});}
console.log('总计: 输入'+totalIn+'行 → 输出'+totalOut+'行 · 升级'+totalUp+' · legacy'+totalLegacy+' · 同题吸收'+totalSup+' · 冲突'+totalConflict+' · hash已对齐flush方案(防重复append) · 重写UTF-8无BOM');