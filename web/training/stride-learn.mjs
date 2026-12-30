// Evolve two small motor gates *in* the powered 11-body scene. The hand,
// steering, forecast and optional gait networks remain frozen. No rewards
// are derived from frame-drawn animations or estimates of contact.
// RUSH=... JOBS=6 node training/stride-learn.mjs results/stride
import {mkdir,readFile,writeFile,appendFile,rename} from 'node:fs/promises';
import {Worker,workerData,parentPort,isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {random} from './interaction-rollout.mjs';
import {laboratory} from './hunt-yard.mjs';
import {attackWeights as attack} from '../src/attackWeights.ts';
import {strideSize} from '../src/stride.ts';
import {evolve} from './evolve.mjs';

const cap=x=>Math.max(0,Math.min(1,x));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const clean=(_,n)=>typeof n==='number'?+n.toFixed(6):n;
export const initial=[
  -.04,.31,-.33,-.22,-.29,-.48,-.29,.33,-.33,-.11,
  -.06,.12,-.08,.14,.12,.44,.0,.07,
  .55,-.38,0,.32,.13,.08,0,0,0,0,0,0,0,0,-.2,0,0,.14,
];
assert.equal(initial.length,strideSize);
export function score(r){
  const n=r.actors-1;
  const far=r.bodies.reduce((s,b)=>s+b.falls-b.fallenNear,0);
  const speed=r.stats.map(s=>s.advance/Math.max(1,s.samples));
  const effort=cap(.5+(speed[1]-.5*(speed[2]+speed[3]))*1.9);
  const pressure=1.1*r.threat+1.12*cap(r.nearby/2)+1.1*r.pincer+.75*cap(r.reached/3);
  const contact=.85*r.hit+.9*cap(r.damage/24)+.55*cap(r.attackers/2)+.3*cap(r.latches);
  const balance=9.8*r.upright-.85*r.falls/n-1.1*far/n;
  const chase=cap(mean(speed)*1.6);
  return {reward:pressure+contact+balance+.58*effort+.5*chase,hit:r.hit,damage:r.damage,
    reached:r.reached,falls:r.falls,far,upright:r.upright,threat:r.threat,pincer:r.pincer,
    runner:speed[1],others:mean([speed[0],speed[2],speed[3]])};
}
const summarize=rows=>Object.fromEntries(Object.keys(rows[0]).map(k=>[k,mean(rows.map(r=>r[k]))]));
if(workerData?.type==='stride'){
  const lab=await laboratory(workerData.options);
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>score(lab.run(t).row)));
  });
}
function batch(n,options){
  const workers=Array.from({length:n},()=>new Worker(new URL(import.meta.url),{workerData:{type:'stride',options}}));
  return {
    async run(tasks){
      const chunks=await Promise.all(workers.map(async (w,i)=>{
        const ready=once(w,'message');
        w.postMessage(tasks.filter((_,k)=>k%n===i));
        return (await ready)[0];
      }));
      return tasks.map((_,k)=>chunks[k%n][Math.floor(k/n)]);
    },
    async close(){await Promise.all(workers.map(async w=>{
      const exit=once(w,'exit');w.postMessage(null);assert.equal((await exit)[0],0);
    }))},
  };
}
export function bank(held,step,n){
  const rng=random(60606+step*977);
  return Array.from({length:n},(_,i)=>({
    seed:held?4200408+47*i:4000000+Math.floor(1e5*rng()),
    guard:(step+i)%2===0,scatter:((step+i)&2)!==0,
    seconds:held?16:12
  }));
}
if(isMainThread&&import.meta.main){
  const [out='results/stride',resume]=process.argv.slice(2);
  const load=async path=>JSON.parse(await readFile(path,'utf8'));
  await mkdir(out,{recursive:true});
  const save=async (name,obj)=>{
    const path=join(out,name+'.json');
    await writeFile(path+'.tmp',JSON.stringify(obj)+'\n');
    await rename(path+'.tmp',path);
  };
  const last=resume==='resume'?await load(join(out,'latest.json')):null;
  const cfg=last?.cfg??{pairs:+(process.env.PAIRS||10),reps:+(process.env.REPS||6),
    steps:+(process.env.GENS||80),val:+(process.env.VALID||36),every:+(process.env.EVERY||8),
    rush:process.env.RUSH??null,strike:process.env.STRIKE??null};
  const {pairs,reps,steps,val,every}=cfg;
  const options={attack,stride:initial,rush:cfg.rush?await load(cfg.rush):undefined,
    strike:cfg.strike?await load(cfg.strike):undefined};
  if(options.rush)options.rush.speed_cmd=1.91; // Search used an earlier 20M gait.
  const lab=batch(+(process.env.JOBS||5),options);
  const weights=last?.weights??(resume?(await load(resume)).weights:initial.slice());
  if(!last&&resume)cfg.initial=resume;
  if(weights.length!==strideSize||!weights.every(Number.isFinite))throw Error('Invalid stride seed');
  const validation=bank(true,0,val);
  const begin=Date.now();
  let best=last?.best??-Infinity,state=last?.state;
  if(!last)await writeFile(join(out,'history.jsonl'),'');
  try{
    for(let step=last?last.step+1:0;step<=steps;step++){
      const data={step};
      if(step>0){
        const rng=random(503891+step*941),t=(steps-step)/steps;
        const sigma=.115+.21*t,rate=.023+.10*t;
        const es=evolve(weights,rng,state);
        const candidates=es.ask(pairs,sigma),scenes=bank(false,step,reps);
        const results=await lab.run(candidates.flatMap(weights=>scenes.map(r=>({...r,weights}))));
        const scores=candidates.map((_,i)=>mean(results.slice(i*reps,(i+1)*reps).map(r=>r.reward)));
        es.update(candidates,scores,sigma,rate);state=es.state();
        data.training=summarize(results);data.peak=Math.max(...scores);
      }
      if(!step||step===steps||step%every===0){
        data.validation=summarize(await lab.run(validation.map(r=>({...r,weights}))));
        const ck={step,weights,validation:data.validation};
        await save('step-'+step,ck);
        if(data.validation.reward>best){best=data.validation.reward;await save('best',ck)}
      }
      data.elapsed=(Date.now()-begin)/1000;
      await save('latest',{cfg,step,weights,best,state});
      const row=JSON.stringify(data,clean);
      await appendFile(join(out,'history.jsonl'),row+'\n');
      console.log(row);
    }
  }finally{await lab.close()}
}
