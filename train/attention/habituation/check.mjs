import assert from 'node:assert/strict';
import {load,seeds,verify,sensitised,verifyRenewal} from './weights.mjs';
import {crowd} from '../profiles/trial.mjs';
import {matched,A,B,group} from './trial.mjs';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {attachRecall,plasticity} from '../../../web/src/soundMemory.ts';
import {RenewalNet} from '../../../web/src/renewalNet.ts';
import {HISTORY} from '../../../web/src/recallNet.ts';

const seed=721,d=load(317),f=crowd(6,seed,[],50,30);
const a=attachAttention(f,d.attention,seed);
const m=attachRecall(a,d.recall,seed);
const reading={key:8,x:4,y:2,level:.8,origin:1,signature:A};
const slot=(i=0,key=8)=>a.tracks.key.findIndex((v,k)=>Math.floor(k/3)===i&&v===key);
const read=(i=0,r=reading)=>{
  a.hear(i,r);
  const k=slot(i,r.key);assert(k>=0);
  return k;
};
const score=(k,i=0)=>m.score(i,k,0,0,0)?.[0]??0;
assert.throws(()=>attachRecall(a,d.recall,0,{plasticity:-.01}));
assert.throws(()=>m.assign(30,Infinity));
assert.throws(()=>m.assign(30,NaN));
for(const signature of [[1,2],[-1,0,0],[1,1,.5,.1],[NaN,0,0],new Array(3),'abc',null]){
  assert.throws(()=>a.hear(0,{...reading,signature}));
}
assert.equal(slot(),-1);
assert.equal(m.rate[0],Math.fround(plasticity(seed,30)));
m.assign(30,.96);
assert(!a.confirm(0,8)&&!a.reject(0,8));
for(let i=0;i<11;i++){
  assert.equal(score(read()),0);
  a.advance(.4);
}
assert(a.reject(0,8)&&a.reject(0,8));
assert(!a.confirm(0,8));
assert(!a.reject(1,8));
read(0,{...reading,key:9,origin:2});
assert(!a.confirm(0,9));
a.advance(2.5);
assert(!a.reject(0,8)&&!a.confirm(0,8));
let k=read(0,{...reading,key:91});
assert.equal(m.comparisons[k],1);
assert(score(k)<-.6);
assert(score(k)<m.score(0,k,.9,.9,0)[0]);
assert(score(k)<m.score(0,k,0,0,1)[0]);
m.assign(30,0);assert.equal(score(k)+0,0);
m.assign(30,.96);
assert.equal(score(read(1),1),0);
assert(a.confirm(1,8)&&!a.reject(1,8));
a.advance(5);
assert(score(read(1),1)>0);
assert.equal(score(read(2),2),0);
assert(a.reject(2,8));

// Returning identities carry their own completed history through a slot swap.
a.replace(2,500);
assert(!a.reject(2,8));
a.advance(6);
assert.equal(score(read(2),2),0);
a.replace(4,32);
m.assign(32,.96);
assert(score(read(4),4)<-.5);
f.adopt(4,0,0,0,0,0,0);
assert(!a.reject(4,8));
a.advance(5);
assert(score(read(4),4)<-.4);
f.reset(seed);
assert.equal(a.id[4],34);
assert.equal(score(read(4),4),0);
assert.equal(score(read()),0);
m.assign(30);
assert.equal(m.rate[0],Math.fround(plasticity(seed,30)));

// Refuse feedback for dropped reports, inaudible readings and peer cues.
for(const key of [1,2,3])read(3,{...reading,key,x:key*3});
a.hear(3,{...reading,key:4,level:.2});
assert(!a.reject(3,4));
assert.equal(a.emit({...reading,radius:40},()=>false),0);
a.signal[0]=1;a.begin(5);a.peer(5,0,1);
assert(!a.confirm(5,8));
a.advance(5);
assert.equal(score(read(5),5),0);

for(const fit of seeds){
  const weights=load(fit);
  const both=sensitised(fit);
  console.log(verifyRenewal(both.renewal));
  console.log(verify(weights.recall));
  const c=crowd(3,seed),b=attachAttention(c,weights.attention,seed);
  const z=attachRecall(b,weights.recall,seed,{plasticity:.96});
  const cue=(i,s=A)=>{
    b.hear(i,{...reading,signature:s});
    return b.tracks.key.findIndex((v,k)=>Math.floor(k/3)===i&&v===8);
  };
  for(let j=0;j<12;j++){
    for(let i=0;i<3;i++){
      const k=cue(i);
      assert.equal(z.comparisons[k],Math.min(HISTORY,j));
      if(i===1)assert(b.confirm(i,8));else assert(b.reject(i,8));
    }
    b.advance(8);
  }
  const recheck=(i,s)=>z.score(i,cue(i,s),0,0,0)[0];
  assert(recheck(0,A)<-1);
  assert(recheck(1,A)>1);
  assert(Math.abs(recheck(2,B))<.11);
  b.advance(180);
  assert(Math.abs(recheck(0,A))<.18);
  b.advance(241);
  assert.equal(z.comparisons[cue(0)],0);
  const baseline=matched(177,weights,{legacy:true},true);
  for(const opt of [{},{history:5,rate:0},{history:5,gap:241}]){
    const trial=matched(177,weights,opt,true);
    assert.deepEqual(trial.frames,baseline.frames);
    assert.deepEqual(trial.mid,baseline.mid);
  }
  const test=matched(177,weights,{history:5},true);
  assert.deepEqual(matched(177,both,{},true).frames,baseline.frames);
  const suppressed=matched(177,{...both,excitement:0,joining:0},{history:5},true);
  assert.deepEqual(suppressed.frames,test.frames);
  const extra=matched(177,both,{history:5},true);
  assert.notDeepEqual(extra.frames,test.frames);
  assert.deepEqual(extra.frames,matched(177,both,{history:5,sameKey:true},true).frames);
  for(const x of extra.rows){
    assert(x.rate===test.rows[x.id].rate&&x.profile===test.rows[x.id].profile);
  }
  const s=new RenewalNet(both.renewal);
  function estimate(sound,age){
    s.begin();
    for(let j=0;j<5;j++)
      s.accumulate(new Float32Array([1,...sound.map((v,i)=>Math.abs(v-A[i])),.01,Math.sqrt((age+j*8)/240)]));
    return s.probability();
  }
  const p=estimate(A,4);
  assert(p>.69&&estimate(B,4)<.06&&estimate(A,170)<.07);
  const heardOnly=s.score(p,.8,0,0,.85,.7,.99,0)[0];
  assert(heardOnly>.5);
  // Inspecting a site should suppress the learned incentive, relative
  // to that listener's initial excitement. Fit error can leave a residual.
  const residual=s.score(p,.8,0,0,.85,.7,.99,1)[0];
  assert(Math.abs(residual)<.15*heardOnly);
  console.log('Fraction of approach incentive after inspection',residual/heardOnly);
  assert(s.score(p,0,0,1,.85,.7,.99,0)[0]===0);
  assert(s.score(p,0,.9,1,.85,.7,.99,0)[0]>.35);
  const u=attachRecall(b,weights.recall,seed,{renewal:s});
  const before=u.affinity.slice();
  assert.throws(()=>u.setMotivation(0,NaN));
  assert.deepEqual(u.affinity,before);
  u.setMotivation(0,1);assert(u.affinity.every(v=>v===0));
  u.setMotivation(1,1);assert.deepEqual(u.affinity,before);
  b.replace(1,128);b.replace(0,1);
  assert.equal(u.affinity[0],before[1]);
  c.reset(seed);assert.deepEqual(u.affinity,before);
  assert.notDeepEqual(test.mid,baseline.mid);
  assert.deepEqual(test.frames,matched(177,weights,{history:5,sameKey:true},true).frames);
  assert.deepEqual(test.frames,matched(177,weights,{history:5},true).frames);
}
console.log('Personal history, feedback, lifetime, independence, identity and movement checks passed');

// A second reporting key for one burst can remain bound while it moves.
// Rapid updates from the alias must not fill six slots with one incident.
f.reset(seed);
read(0);
read(0,{...reading,key:11});
for(let i=0;i<6;i++){
  a.advance(.4);
  read(0,{...reading,key:11,x:4+2*(i+1)});
}
assert(a.reject(0,11));
a.advance(5);
assert.equal(m.comparisons[read(0)],1);

// Identical present evidence and locations, opposite individual experience.
// Interleave two signatures so neither a location nor a blanket cooldown
// can explain which track wins. A third listener had no prior experience.
for(const fit of seeds){
  const w=sensitised(fit);
  const {a:actor,m:mem,f:flow}=group(3,33,w,{rate:.97});
  const event=(key,signature)=>({key,x:5,y:4,level:.9,signature});
  for(let t=0;t<3;t++){
    for(let i=0;i<2;i++){
      actor.hear(i,event(t+1,A));actor.hear(i,event(t+4,B));
      assert(actor.reject(i,i?t+4:t+1));
      assert(actor.confirm(i,i?t+1:t+4));
    }
    actor.advance(8);
  }
  for(let i=0;i<3;i++){
    flow.adopt(i,0,i*1.4,0,0,0,0);
    actor.assign(i,'impulsive');actor.muted[i]=1;
    for(let j=0;j<2;j++){
      actor.hear(i,event(41+j,j?B:A));
      const k=actor.tracks.find(i,41+j,24);
      const delta=mem.score(i,k,0,0,0);
      if(i===2)assert.equal(delta,undefined);
      else{
        assert.equal(mem.comparisons[k],6);
        assert(delta[2]*(i===j?-1:1)>.7);
      }
    }
  }
  for(let j=0;j<5;j++)flow.step(.05,13,0);
  assert.equal(actor.focus[0],42);
  assert.equal(actor.focus[1],41);
}
console.log('Opposite histories at one site triggered opposite focus choices');
