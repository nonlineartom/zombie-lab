// Evolve two small motor gates *in* the powered 11-body scene. The hand,
// steering, forecast and optional gait networks remain frozen. No rewards
// are derived from frame-drawn animations or estimates of contact.
// RUSH=... JOBS=6 node training/stride-learn.mjs results/stride
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {search} from './pack-search.mjs';
import assert from 'node:assert/strict';
import {random} from './interaction-rollout.mjs';
import {laboratory} from './hunt-yard.mjs';
import {attackWeights as attack} from '../src/attackWeights.ts';
import {strideSize} from '../src/stride.ts';

const cap=x=>Math.max(0,Math.min(1,x));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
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
if(workerData?.type==='stride'){
  const lab=await laboratory(workerData.options);
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>score(lab.run(t).row)));
  });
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
  await search(import.meta.url,'stride',{initial,bank,
    defaults:{rush:process.env.RUSH??null,strike:process.env.STRIKE??null},
    async options(cfg,load){
      const options={attack,stride:initial,rush:cfg.rush?await load(cfg.rush):undefined,
        strike:cfg.strike?await load(cfg.strike):undefined};
      if(options.rush)options.rush.speed_cmd=1.91; // Search used an earlier 20M gait.
      return options;
    },
  });
}
