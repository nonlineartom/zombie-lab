// Aggregate a matched run after tests/pursuit-flow-yard.mjs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const [name='paired']=process.argv.slice(2);
const out=new URL('../../evidence/pursuit-flow/',import.meta.url);
const {rows,cpu,node}=JSON.parse(await readFile(new URL(name+'.json',out),'utf8'));
const avg=v=>v.reduce((a,b)=>a+b,0)/v.length;
function report(arr){
  const fields=['flowFrames','moving','pressed','fastPressed','pressedM','plowM','travel','clearTravel','bodyClip',
    'closeFrames','encounters','escapes','touchFrames','sprintFrames','contacts','reached','swaps','damage','parries','shoves'];
  const sums=Object.fromEntries(fields.map(k=>[k,arr.reduce((v,r)=>v+r[k],0)]));
  const {pressed,flowFrames,moving,clearTravel,travel}=sums;
  return {...sums,episodes:arr.length,pressedAll:pressed/flowFrames,pressedMoving:pressed/moving,
    freeShare:clearTravel/travel,meanNearest:avg(arr.map(r=>r.nearest)),peak:Math.max(...arr.map(r=>r.peak)),
    pilotMs:avg(arr.map(r=>r.pilotMs.mean)),worldMs:avg(arr.map(r=>r.worldMs.mean)),flowMs:avg(arr.map(r=>r.flowMs.mean))};
}
const result={node,cpu,comparisons:[]};
for(const count of new Set(rows.map(r=>r.count))){
  const all=rows.filter(r=>r.count===count);
  const split=[false,true].map(v=>all.filter(r=>r.aware===v));
  const seeds=split[0].map(r=>r.seed);
  assert.deepEqual(seeds,split[1].map(r=>r.seed));
  assert.ok(seeds.length&&all.every(r=>r.seconds===all[0].seconds));
  const [legacy,aware]=split.map(report);
  const [off,on]=[0,1].map(j=>avg(all.map(r=>r.pairedCpuMs[j].p50)));
  const comp={count,seeds,seconds:all[0].seconds,legacy,aware,
    pairedCpuMs:{off,on,delta:on-off,amortizedPer20ms:(on-off)/5},
    fewerPressed:1-aware.pressed/legacy.pressed,fewerFast:1-aware.fastPressed/legacy.fastPressed,
    lessForcedDepth:1-aware.plowM/legacy.plowM,freeMotionGain:aware.clearTravel/legacy.clearTravel-1};
  assert.ok(aware.pressed<legacy.pressed&&aware.plowM<legacy.plowM&&aware.clearTravel>legacy.clearTravel);
  assert.ok(aware.contacts>0&&aware.escapes>0&&aware.travel>legacy.travel*.65);
  assert.ok(aware.peak<4.5&&aware.bodyClip===0);
  result.comparisons.push(comp);
}
const str=JSON.stringify(result,(k,x)=>typeof x==='number'?+x.toFixed(6):x,2)+'\n';
await writeFile(new URL(name+'-summary.json',out),str);
console.log(str);
