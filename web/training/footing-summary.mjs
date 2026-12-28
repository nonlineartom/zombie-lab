import {readFile} from 'node:fs/promises';
const cols=['win','stayed','across','touched','samples','support','lift','advance','minH','relative','best','flight','power','meanPower','up','upright'];
for(const arg of process.argv.slice(2)){
  const rows=(await readFile(arg,'utf8')).trim().split('\n').map(JSON.parse);
  const avg=(kk,all)=>all.reduce((s,r)=>s+r[kk],0)/all.length;
  const header=['ID','Count',...cols];console.log(arg);console.log(header.map(k=>k.padStart(8)).join(' '));
  for(const id of [...new Set(rows.map(r=>r.who)),-1]){
    const rr=rows.filter(r=>r.who===id||id===-1);
    console.log([id,rr.length,...cols.map(k=>avg(k,rr).toFixed(3))].map(k=>String(k).padStart(8)).join(' '));
  }
}
