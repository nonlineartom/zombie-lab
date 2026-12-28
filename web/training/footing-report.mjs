// Report physical transfer without counting repeated claims on a pile.
import {readFile} from 'node:fs/promises';
for(const filename of process.argv.slice(2)){
  const rows=(await readFile(filename,'utf8')).trim().split('\n').map(JSON.parse);
  const n=rows.length,avg=x=>x.reduce((s,y)=>s+y,0)/x.length;
  const list=rows.flatMap(r=>r.climbs.map(c=>({...c,seed:r.seed})));
  const steady=list.filter(c=>c.stable>=.6&&c.coast>=.19);
  console.log(filename,JSON.stringify({n,seconds:rows[0].seconds,climbs:list.length,noncrawler:list.filter(c=>c.bottom!==4).length,steady:steady.length,
    falls:avg(rows.map(r=>r.falls)),upright:avg(rows.map(r=>r.upright)),distinct:avg(rows.map(r=>r.reached)),pairs:avg(rows.map(r=>r.pairs)),
    power:avg(rows.map(r=>r.mean)),mean_peak:avg(rows.flatMap(r=>r.peaks)),worst:Math.max(...rows.flatMap(r=>r.peaks))},(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  for(const c of list)console.log(c.seed,c.time,c.name,'over',c.base,'load',+c.load.toFixed(2),'steady',c.stable,'s,',+c.coast.toFixed(2),'m');
}
