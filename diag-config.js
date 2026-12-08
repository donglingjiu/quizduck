// diag-config.js - locate native config keys / banner / settings UI / answer-path client
const fs = require('fs'), path = require('path');
const files = [];
(function w(d){
  for (const f of fs.readdirSync(d)) {
    if (/node_modules|\.git|\.bak$/.test(f)) continue;
    const p = path.join(d, f);
    const s = fs.statSync(p);
    if (s.isDirectory()) w(p);
    else if (/\.js$/.test(f)) files.push(p);
  }
})('.');
const PATS = [
  [/请先配置|未选择模型|尚未配置|未保存/,            'BANNER-TEXT'],
  [/模型连接|使用方式|刷新连接/,                     'SETTINGS-UI'],
  [/apiVault|api-vault|vault\./i,                   'VAULT'],
  [/apiConfig|api_config|API_CONFIG/,               'API-CONFIG-KEY'],
  [/storage\.sync\.get|storage\.local\.get/,        'STORAGE-READ'],
  [/BUILTIN_API/,                                   'BUILTIN-API'],
  [/api-providers|PROVIDERS/,                       'PROVIDERS'],
  [/from ['"]\.\/llm|from ['"]\.\.\/llm|import.*llm/i, 'LLM-CLIENT'],
];
const hits = {};
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  lines.forEach((ln, i) => {
    for (const [re, tag] of PATS) {
      if (re.test(ln)) (hits[tag] = hits[tag] || []).push(
        f.replace(/\\/g,'/') + ':' + (i+1) + ': ' + ln.trim().slice(0,150));
    }
  });
}
for (const tag of Object.keys(hits).sort()) {
  console.log('\n===== ' + tag + ' (' + hits[tag].length + ' hits, showing 12) =====');
  hits[tag].slice(0, 12).forEach(l => console.log('  ' + l));
}
