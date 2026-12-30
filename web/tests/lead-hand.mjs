import assert from 'node:assert/strict';
import {LeadHand,leadSize,preference} from '../src/leadHand.ts';
import {experiment} from '../training/interaction-rollout.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {startWeights,eligible,scenes,pair,strike} from '../training/lead-learn.mjs';

const w=startWeights(false);
assert.equal(leadSize,154);
assert.equal(w.length,leadSize);
assert.throws(()=>new LeadHand(2,w.with(17,NaN)));
assert.throws(()=>new LeadHand(2,w.slice(1)));
assert.throws(()=>new LeadHand(2,w,1.26));
assert.equal(new Set(Array.from({length:40},(_,i)=>preference(704,i,2))).size,2);
const sim={data:{time:0,geom_xpos:[.1,.2,1,.1,-.2,1],qpos:[0,0]},pxQ:0,pyQ:1,crawler:false};
const arms=[0,1].map(g=>({hand:{g,r:.12},last:-1}));
const weights=w.map((v,j)=>v||Math.sin(j)*.46);
const net=new LeadHand(2,weights);
net.assign(0,0,sim,arms);net.assign(1,1,sim,arms);
assert.throws(()=>net.assign(0,-1,sim,arms));
const move=(i,s,grip=0)=>net.move(i,s,sim,arms,0,[1,.2,.1,0,grip,0,.4,.2,.6],.19,.04,1.2,.11,false,2)?.slice();
const first=move(0,0);
assert.ok(first.length===4&&first.every(v=>Math.abs(v)<1.86));
assert.deepEqual(first,move(1,1));
assert.notDeepEqual(first,move(0,1));
assert.notDeepEqual(first,move(0,0));
assert.equal(move(0,0,1),undefined);
assert.deepEqual(first,move(0,0));
net.clear(0);assert.deepEqual(first,move(0,0));
net.assign(0,1,{...sim,crawler:true},arms);
assert.equal(net.side[0],-1);
assert.equal(move(0,0),undefined);
const held=scenes(true,0,420);
assert.equal(new Set(held.map(r=>r.who+'-'+r.role)).size,84);
const sample=Array.from({length:140},(_,j)=>scenes(false,j+1,16)).flat();
assert.equal(new Set(held.concat(sample).map(r=>r.seed)).size,held.length+sample.length);

const lab=await experiment(true);
const {attack,strike:planner,styles,lunges}=liveHunt({mix:'mixed',shuffle:0,quiet:false});
try{
  for(const who of [4,6,20,21,22]){
    const t={who,seed:91533+who,role:1,attack,strike:planner,styles,lunges};
    assert.ok(!eligible.includes(who));
    const old=lab.run({...t,lead:{}});
    assert.deepEqual(old,lab.run({...t,lead:{weights,side:0}}));
  }
  const t=held[0],old=strike(lab,t),a=strike(lab,t,weights,0),b=strike(lab,t,weights,1);
  assert.deepEqual(old,strike(lab,t,w,1));
  assert.deepEqual(old,strike(lab,t,weights,1,0));
  assert.deepEqual(old,strike(lab,t));
  assert.deepEqual(a,strike(lab,t,weights,0));
  assert.deepEqual(a.onset,old.onset);
  const raw=pair(a,b);
  assert.ok(Number.isFinite(raw.reward));
  assert.equal(raw.advantage,-pair(b,a).advantage||0);
  assert.equal(pair(a,a).advantage,0);
  assert.equal(pair(a,a).switched,0);
  assert.throws(()=>lab.run({...t,approach:[1,2]}),/distance/);
}finally{lab.close()}
console.log('Handedness, carry-over, contact events, disabled hands and baseline replay passed.');
