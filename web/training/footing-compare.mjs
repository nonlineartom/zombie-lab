import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const sum=x=>x.reduce((a,b)=>a+b,0);
const stats=(rows,f)=>mean(rows.map(f));
const key=x=>[x.seed,x.who,x.real,x.seconds].join('.');
let scenes;
for(const name of process.argv.slice(2)){
  const rows=(await readFile(name,'utf8')).trim().split('\n').map(JSON.parse);
  const n=rows.length,keys=rows.map(key).sort();
  if(scenes)assert.deepEqual(keys,scenes);
  else scenes=keys;
  const up=stats(rows,r=>r.upright);
  let result;
  if(rows[0].who!==undefined){
    result={paired:n,passes:sum(rows.map(r=>r.win)),kept:sum(rows.map(r=>r.kept)),upright:up,
      final:stats(rows,r=>r.up),power:stats(rows,r=>r.meanPower),peak:stats(rows,r=>r.power)};
  }else{
    const crossings=rows.flatMap(r=>r.climbs);
    result={grouped:n,passes:crossings.length,steady:crossings.filter(c=>c.stable>=.6&&c.coast>=.19).length,
      reached:stats(rows,r=>r.reached),falls:stats(rows,r=>r.falls),upright:up,power:stats(rows,r=>r.mean),peak:mean(rows.flatMap(r=>r.peaks))};
    if(rows[0].trial){
      const ts=rows.map(r=>r.trial);
      result={platform:n,playerHits:ts.filter(t=>t.contact).length,assisted:ts.filter(t=>t.assisted).length,
        supported:ts.filter(t=>t.supported.i>=0).length,bestLift:Math.max(...ts.map(t=>t.bestLift.lift)),meanLift:stats(ts,t=>t.bestLift.lift),
        meanGap:stats(ts,t=>t.best.gap),minGap:Math.min(...ts.map(t=>t.best.gap)),progress:stats(ts,t=>t.progress),
        falls:result.falls,upright:up,power:result.power,peak:result.peak};
    }
  }
  console.log(name,JSON.stringify(result,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
}
