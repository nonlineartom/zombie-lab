// The same body attacks on the same approach choosing each hand to lead.
// Only a solver-confirmed damaging hand impact earns a direction reward.
// Also train a fixed four-joint bias, with the same limits and budget.
import assert from 'node:assert/strict';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {leadSize,fixedSize,leadFeatures} from '../src/leadHand.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {approaches} from './strike-sample.mjs';
import {experiment,random} from './interaction-rollout.mjs';
import {search} from './pack-search.mjs';

export const trainPlan={pairs:10,reps:16,steps:140,val:420,every:10};
export const fitConfig={sigma:.57,rate:.57,seed:416977};
export const eligible=Array.from({length:26},(_,i)=>i).filter(i=>![4,6,20,21,22].includes(i));
const cap=v=>Math.min(1,Math.max(0,v));
const {attack,strike:planner,styles,lunges}=liveHunt({mix:'mixed',quiet:false,shuffle:0});
export function startWeights(fixed){
  const r=random(218783);
  return Array.from({length:fixed?fixedSize:leadSize},(_,j)=>fixed||j>=leadFeatures?0:.64*(r()-.5));
}
export function cases(first,n){
  const rng=random(first^0x19258);
  const order=eligible.slice();
  for(let j=order.length-1;j>0;j--){
    const i=Math.floor(rng()*(j+1));
    [order[j],order[i]]=[order[i],order[j]];
  }
  return approaches(n,first).map((t,i)=>{
    const who=order[i%order.length],role=i%4;
    const pace=[1.43,1.81,1.26,1.18][role]*(.78+rng()*.42);
    return {...t,who,role,pace};
  });
}
export const scenes=(held,step,n)=>cases(held?263921141:263144237+step*737,n);
export function strike(lab,t,weights,side,gain=1){
  const {seed,role}=t;
  const r=lab.run({...t,attack,strike:planner,styles,lunges,lead:{weights,side,gain}});
  assert.equal(r.seed,seed);assert.equal(r.role,role);
  assert.equal(r.lead,weights?side:-1);
  assert.equal(r.sides.filter(e=>e.kind==='hand').length,r.hands);
  assert.equal(r.sides.reduce((v,e)=>e.damage+v,0),r.damage);
  assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts&&r.maxForce<=650.001);
  const opening=r.sides.find(e=>e.kind==='hand');
  const first=opening?.side??-1;
  if(opening)assert.ok((first===0||first===1)&&opening.damage>0);
  const both=+r.sides.some(e=>e.kind==='hand'&&e.side!==first);
  const {damage}=r;
  const hit=+(damage>0),bite=+(r.mouths>0),grip=+(r.latches>0),repeat=+(r.hands>=2);
  const time=r.sides.find(e=>e.damage)?.t;
  assert.equal(time!==undefined,!!hit);
  const early=time==null?0:cap(1-time/4.4);
  const shape=[.65*bite+.35*cap(damage/20),early,.68*grip+.32*cap(r.gripPull/3),
    .52*repeat+.48*hit*(r.up===1)][role];
  const power=r.meanPower,low=1-r.up,fall=+(r.up<1);
  const value=2.3*hit+2*cap(damage/25)+.6*early+.7*grip+.7*bite+.48*repeat+.42*both+
    1.35*shape-2.4*fall-5.2*low-.11*Math.max(0,power-6);
  return {onset:r.onset,decision:r.decision,id:r.id,first,
    metrics:{hand:+!!opening,both,hit,bite,grip,repeat,early,shape,power,low,fall,value,damage,
      firstHit:time??t.seconds,hold:r.held}};
}
export function pair(a,b){
  assert.equal(a.decision,b.decision);
  assert.equal(a.id,b.id);
  assert.deepEqual(a.onset,b.onset);
  const both=+(a.first>=0&&b.first>=0);
  const correct=+(a.first===0&&b.first===1);
  const wrong=+(a.first===1&&b.first===0);
  const match=.5*(+(a.first===0)+ +(b.first===1));
  const other=.5*(+(a.first===1)+ +(b.first===0));
  const advantage=match-other;
  const stats=Object.fromEntries(Object.keys(a.metrics).map(k=>[k,(a.metrics[k]+b.metrics[k])/2]));
  const reward=stats.value+1.73*advantage+.53*correct;
  return {reward,advantage,match,other,correct,wrong,bothHitWithHands:both,
    switched:correct+wrong,differentDamage:+(a.metrics.damage!==b.metrics.damage),
    differentTime:Math.abs(a.metrics.firstHit-b.metrics.firstHit),...stats};
}
if(workerData?.type==='lead'){
  const lab=await experiment(true);
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(({weights,...t})=>
      pair(strike(lab,t,weights,0),strike(lab,t,weights,1))));
  });
}
if(isMainThread&&import.meta.main){
  const fixed=!!process.env.FIXED;
  await search(import.meta.url,'lead',{initial:startWeights(fixed),bank:scenes,
    defaults:{...fitConfig,fixed},options:async cfg=>{
      assert.equal(fixed,cfg.fixed,'Resume using the same model');
      return {};
    }});
}
