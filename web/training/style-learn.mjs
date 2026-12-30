// Learn the posture of a particular kind of attacker while the router
// chooses the hands. An individual trial uses only the observed player,
// never the guard's buttons or the training objective.
// STYLE=aggressive JOBS=4 PAIRS=14 REPS=24 VALID=504 GENS=144 node training/style-learn.mjs results/rend
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {personas} from '../src/persona.ts';
import {lungeSize} from '../src/lunge.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {search} from './pack-search.mjs';
import {experiment,random} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';

const sat=x=>Math.min(1,Math.max(0,x));
// Five rigs already have dedicated posture searches.
export const rigs=Array.from({length:26},(_,j)=>j).filter(j=>![4,19,20,21,22].includes(j));
export const neutral=Array(lungeSize).fill(0);
export function fights(n,start,role){
  const rng=random(798231^start),order=rigs.slice();
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(rng()*(i+1));
    [order[i],order[j]]=[order[j],order[i]];
  }
  return approaches(n,start).map(({entry,...scene},i)=>{
    const who=order[i%order.length];
    const pace=[1.43,1.81,1.26,1.18][role]*(.78+rng()*.42);
    return {...scene,role,who,pace,probe:true};
  });
}
export function score(r){
  const hit=+(r.damage>0),bite=+(r.mouths>0),burst=+(r.hands>=2),hold=+(r.latches>0);
  const early=r.firstHit==null?0:sat(1-r.firstHit/3.5);
  const hurt=sat(r.damage/24),tug=sat(r.gripPull/3),push=sat(r.hitImpulse/6);
  const stayed=+r.finished,up=r.up,hitTime=r.firstHit??4.4;
  const style=[
    2.55*bite+1.15*hurt+.7*r.mouthApproach+.62*burst, // tear into a target
    3.1*early+.38*push+.3*hit,                          // make contact quickly
    2.1*hold+1.6*tug+.83*sat(r.maxHold/.36)+.56*push,  // seize and drag
    1.1*hit+1.26*hurt+1.2*burst+2*up+.65*stayed,      // repeat without overcommitting
  ][r.role];
  const reach=.48*sat(1-r.handGap*2.3)+.47*sat(1-r.near*1.9);
  const cost=6.5*(1-up)+2.6*(1-stayed)+.05*Math.max(0,r.power-23)+.13*Math.max(0,r.meanPower-6);
  const reward=2.75*hit+1.35*hurt+.45*early+.33*hold+.45*bite+reach+style-cost;
  return {reward,hit,damage:r.damage,bite,hold,burst,early,hitTime,tug,up,stayed,power:r.meanPower};
}

if(workerData?.type==='style'){
  const lab=await experiment(true);
  const {strike,attack}=liveHunt({mix:'mixed',quiet:false,shuffle:0});
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(({weights,...scene})=>{
      const r=lab.run({...scene,lunge:weights,strike,attack});
      assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts&&r.maxForce<=650.001);
      return score(r);
    }));
  });
}

if(isMainThread&&import.meta.main){
  const style=process.env.STYLE??'aggressive';
  const role=personas.indexOf(style);
  assert.ok(role>=0);
  const seed=+(process.env.SEED||209071)+role*481;
  const rng=random(seed);
  // Random features, neutral output heads. Zero hidden units AND zero
  // outputs would leave the ES population relying on second-order effects.
  const initial=neutral.map((_,i)=>i<192?(rng()-.5)*.89:0);
  // A second, finer search can keep the neutral hands nearly intact.
  // Save its draw stream and gains with the optimiser for exact resumes.
  let offset=+(process.env.OFFSET||0);
  const sigma=+(process.env.SIGMA||.68),rate=+(process.env.RATE||.71);
  await search(import.meta.url,'style',{initial,
    bank:(held,step,n)=>fights(n,held?20900111:20000441+offset+step*773,role),
    defaults:{style,seed,sigma,rate,offset},
    options:async cfg=>{
      assert.equal(cfg.style,style,'Resume with the same STYLE');
      offset=cfg.offset??0;
      assert.ok(Number.isSafeInteger(offset)&&offset>=0);
      for(const value of [cfg.sigma,cfg.rate])assert.ok(value>0&&Number.isFinite(value));
      return {};
    },
  });
}
