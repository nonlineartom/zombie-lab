// Train a spatial gate on variable crowd densities. Its inputs are the
// same as in the original experiment. The narrow channel weights close
// calls more heavily. There are no extra target or map observations.
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {focusSize} from '../src/packPulse.ts';
import {initial,routes,run} from './pulse-arena.mjs';
import {score as reference} from './pulse-learn.mjs';
import {search} from './pack-search.mjs';

export const first=[...initial,...Array(focusSize-initial.length).fill(0)];
export const experiment={pairs:10,reps:4,steps:100,val:24,every:10};
export const settings={sigma:1.12,rate:1.14,seed:272701,focus:true};
export const testStart=256403221;
export function scenes(validation,step,count){
  const offset=validation?251240341:250122061+step*1531;
  return Array.from({length:count},(_,i)=>{
    const u=i+step;
    let n;
    if(validation)n=[281,545,1040][Math.floor(i/8)];
    else n=[178,270,392,step%5?568:1030][u%4];
    return {n,seed:offset+31*i,seconds:validation?14:11,
      way:(Math.floor(i/2)+Math.floor(i/8)+step)%2?1:-1,
      mix:(i+Math.floor(step/2))%2?'wild':'mixed',
      pose:routes[(Math.floor(i/2)+Math.floor(step/2)+step)%4]};
  });
}
export function score(a){
  // Reward a rush after a slowdown and penalise common-clock motion.
  // Never condition the reward on a proposed rather than realised speed.
  return reference(a)+1.6*Math.min(1.45,a.cycles)+21*a.excess+5.2*a.coMotion+
    2.1*a.progress-5*Math.max(0,a.spread-.039)-3.8*a.highSpeed;
}
if(workerData?.type==='pulse-focus'){
  const mode=workerData.options.mode;
  parentPort.on('message',tasks=>{
    if(!tasks){parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>{
      const {stats}=run(t,mode);
      return {reward:score(stats),...stats};
    }));
  });
}
if(isMainThread&&import.meta.main){
  await search(import.meta.url,'pulse-focus',{initial:first,bank:scenes,
    defaults:{mode:process.env.NO_PEERS?'free':'coupled',...settings},options:async cfg=>({mode:cfg.mode})});
}
