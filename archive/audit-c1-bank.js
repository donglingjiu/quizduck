const fs = require('fs');
if (!fs.existsSync('c1-bank-export.json')) { console.log('未找到 c1-bank-export.json——请在 设置→题库管理·C1→导出JSON，将下载文件移到仓库根目录改名 c1-bank-export.json 后重跑'); process.exit(0); }
const data = JSON.parse(fs.readFileSync('c1-bank-export.json', 'utf8'));
const entries = Array.isArray(data.entries) ? data.entries : Object.values(data.entries || {});
console.log('总条目: ' + entries.length);
let one=0, many=0, v1one=0, hash=0, blank=0; const hits=[];
for (const e of entries) {
  const L = String(e.letters||'').replace(/[^A-F]/g,'');
  const at = String(e.answerText||'');
  if (!L && !at) { blank++; continue; }
  if (L.length>1) many++; else if (L.length===1) one++;
  if (L.length===1 && (e.v||0)>=1) v1one++;
  if (at.indexOf('#')>=0) hash++;
  const hay = (String(e.q||'')+' '+at).toLowerCase();
  if (hay.indexOf('mapreduce')>=0 || hay.indexOf('易于扩展')>=0) hits.push(e);
}
console.log('单字母: '+one+' · 多字母: '+many+' · v1且单字母(多选疑似池·上限): '+v1one+' · answerText含#分隔(多选特征): '+hash+' · 空: '+blank);
console.log('--- MapReduce/易于扩展 命中 '+hits.length+' 条 ---');
for (const e of hits) console.log('  q='+String(e.q||'').slice(0,60)+' | letters='+e.letters+' | answerText='+String(e.answerText||'').slice(0,60)+' | v='+e.v+' pv='+e.pv+' d='+e.d);
