// Headless CPU timing for the eleven-body lab. Whole-rollout times include
// all contacts, which may differ by controller. The direct timer surrounds
// just the learned feedback calls, excluding the base motor nets and solver.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {performance} from 'node:perf_hooks';
import {arch,cpus,platform} from 'node:os';
import {Horde} from '../src/hordeWorld.ts';
import {resources} from './evaluate.mjs';
const [mj,assets]=await resources();
const read=async f=>JSON.parse(await readFile('public/'+f+'.json','utf8'));
const trial=await read('platform');
const modes=['baseline','pressure','brace'];
const seconds=+(process.env.DURATION??8),seeds=[38235177,85318111,32389902,1018670,89344232];
const rows=[];
const runners=await Promise.all(modes.map(async mode=>{
 const weights=mode==='baseline'?undefined:(await read(mode)).weights;
 const h=new Horde(mj,assets,seeds[0],trial,false,0,false,undefined,false,false,{pressure:weights,scheduledTouch:true});
 let direct=0,started=0,calls=0;
 if(h.footing){
   const feedback=h.footing.modulate.bind(h.footing);
   h.footing.modulate=(...args)=>{
     const t=performance.now(),out=feedback(...args);
     direct+=performance.now()-t;
     calls++;
     return out;
   };
 }
 const run=(seed,steps)=>{
   h.reset(seed,false);direct=0;calls=0;started=performance.now();
   for(let j=0;j<steps;j++)h.tick();
   const elapsed=performance.now()-started;
   assert.equal(calls,mode==='baseline'?0:steps*11);
   assert.equal(h.pack.sims[0].warningCount(),0);
   return {mode,seed,steps,msPerTick:elapsed/steps,feedbackMsPerTick:direct/steps,shareOfTick:direct/elapsed,
     msPerSimulatedSecond:direct*50/steps,peakLift:h.trial.bestLift.lift};
 };
 return {run,close:()=>h.dispose()};
}));
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
try{
 for(const r of runners)r.run(7777,100);
 for(let j=0;j<seeds.length;j++)for(let k=0;k<runners.length;k++)
  rows.push(runners[(j+k)%runners.length].run(seeds[j],Math.round(seconds*50)));
 const medians=modes.map(mode=>({mode,...Object.fromEntries(['msPerTick','feedbackMsPerTick','shareOfTick','msPerSimulatedSecond'].map(k=>[k,median(rows.filter(r=>r.mode===mode).map(r=>r[k]))]))}));
 console.log(JSON.stringify({platform:platform(),arch:arch(),cpu:cpus()[0].model,node:process.version,seconds,medians,rows},null,2));
}finally{runners.forEach(r=>r.close())}
