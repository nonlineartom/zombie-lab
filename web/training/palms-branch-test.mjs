import assert from 'node:assert/strict';
import {read} from './palms-pool.mjs';
import {palmsLab} from './palms-lab.mjs';
for(const file of ['teen-advance','shoulders5/case58','shoulders5/case6']){
  const cfg=await read(file),lab=await palmsLab(cfg);
  try{
    const cases=[cfg.push,undefined,cfg.push.map((v,i)=>i===320?v:v*.55),cfg.push];
    const direct=cases.map(push=>lab.run({...cfg,push},cfg.seconds));
    const replay=lab.branch(cfg,cfg.seconds);
    console.log(file,'prefix shared',lab.h.time);
    for(const [j,push] of cases.entries())assert.deepEqual(replay(push),direct[j]);
    const flanks=[undefined,Array.from({length:144},(_,j)=>Math.sin(j)*.045),Array.from({length:144},(_,j)=>Math.cos(j)*.16)];
    const expected=flanks.map(flank=>lab.run({...cfg,flank},cfg.seconds));
    const side=lab.branch({...cfg,branch:'flank'},cfg.seconds);
    console.log(file,'terrain prefix shared',lab.h.time);
    for(const [j,flank] of flanks.entries())assert.deepEqual(side(flank),expected[j]);
  }finally{lab.dispose()}
}

for(const file of ['teen-five','transfer','transfer-rise','transfer-load']){
 const cfg=await read(file),lab=await palmsLab(cfg);
 try{
   const base=Array.from({length:321},(_,i)=>Math.cos(i*.135)*.08);
   base[320]=.022;
   const variants=[base,undefined,base.map(v=>v*.55)];
   if(cfg.push)variants.push(cfg.push);
   const expected=variants.map(push=>lab.run({...cfg,push},8.5));
   const replay=lab.branch(cfg,8.5);
   for(const [i,v]of variants.entries())assert.deepEqual(replay(v),expected[i]);
 }finally{lab.dispose()}
}
