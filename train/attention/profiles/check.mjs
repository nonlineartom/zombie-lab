import assert from 'node:assert/strict';
import {crowd,trial,compare} from './trial.mjs';
import {weights,seeds,verify} from './weights.mjs';
import {profiles,AttentionModel} from '../../../web/src/attentionModel.ts';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {AttentionTracks,CAPACITY} from '../../../web/src/attentionTracks.ts';
import {profileIndex} from '../../../web/src/attentionTraits.ts';
import {district} from '../../../web/src/district.ts';

const d=weights(661);
for(const s of seeds)console.log(verify(weights(s)));

const f=crowd(100,321,[],50,15),roles=f.hunt.roles.slice();
const a=attachAttention(f,d,321);
assert.deepEqual(f.hunt.roles,roles);
for(let i=0;i<100;i+=5)assert.equal(new Set(a.profile.slice(i,i+5)).size,5);
for(let i=0;i<100;i++){
  assert.equal(a.id[i],15+i);
  assert.equal(a.profile[i],profileIndex(321,15+i));
}
const reading={key:4,x:6,y:4,level:.9,origin:7};
a.assign(557,'impulsive');
a.replace(3,557);
assert.equal(a.profile[3],1);
a.hear(3,reading);
assert(a.reject(3,4));
a.replace(3,162);
assert(!a.reject(3,4));
a.replace(12,557);
assert.equal(a.profile[12],1);
a.assign(557);
assert.equal(a.profile[12],profileIndex(321,557));
a.hear(12,reading);
f.adopt(12,0,0,0,0,0,0);
assert(!a.reject(12,4));
f.reset(321);
assert.deepEqual(f.hunt.roles,roles);
assert.equal(a.id[12],27);
assert(a.profile.every((p,i)=>p===profileIndex(321,i+15)));
assert.throws(()=>a.hear(-1,reading));
assert.throws(()=>a.hear(1,{...reading,key:0}));
assert.throws(()=>a.hear(1,{...reading,x:NaN}));
assert.throws(()=>a.emit({...reading,radius:0}));
assert.throws(()=>a.assign(0,'unknown'));
assert.throws(()=>attachAttention(f,d,321,{mix:[0,0,0,0,0]}));
assert.throws(()=>attachAttention(f,d,321,{mix:[0,0,-1,1,1]}));
assert.throws(()=>attachAttention(f,d,321,{variation:-.1}));
assert(attachAttention(f,d,321,{mix:[0,0,4,0,0]}).profile.every(p=>p===2));
for(const [j,mix] of profiles.entries()){
  assert(attachAttention(f,d,321,{mix}).profile.every(p=>p===j));
}

const tracks=new AttentionTracks(2),net=new AttentionModel(d);
tracks.hear(0,reading,0);
tracks.hear(0,{...reading,key:5},0);
const first=tracks.key.indexOf(4);
assert.equal(tracks.corroborated(first,0),0);
tracks.hear(0,{...reading,key:5,origin:8,x:15},0);
assert.equal(tracks.corroborated(first,0),0);
tracks.hear(0,{...reading,key:5,origin:8},0);
assert.equal(tracks.corroborated(first,0),1);
assert.equal(tracks.corroborated(first,.8),0);
assert(tracks.reject(0,5));
assert.equal(tracks.corroborated(first,.2),0);
const initial=Array.from(tracks.observe(first,net));
tracks.observe(first,net);
assert.equal(net.sensor[0],0);
tracks.hear(0,{...reading,x:6.6},.4);
tracks.observe(first,net);
assert(Math.abs(net.sensor[3]-.3)<1e-6);
tracks.hear(0,{...reading,key:7,level:.4},.4);
tracks.hear(0,{...reading,key:8,level:.65},.4);
assert(!tracks.key.includes(5));
tracks.hear(0,{...reading,key:9,level:.3},.4);
assert(!tracks.key.includes(9));
assert(tracks.key.slice(CAPACITY).every(x=>x===0));
tracks.expire(0,3);
assert(tracks.key.every(x=>x===0));
tracks.hear(0,reading,3);
assert.deepEqual(Array.from(tracks.observe(tracks.key.indexOf(4),net)),initial);

// Visual memory is unchanged even after a high-value alternative wins.
const q=crowd(1,4),m=attachAttention(q,d,4,{mix:'impulsive',variation:0});
q.adopt(0,0,0,0,0,0,0);
const flock=q.swarm.flock;
flock.update(.05,16,0,q);
assert.equal(flock.seen[0],1);
const keys=['goalX','goalY','confidence','seen','age','trackX','trackY'];
const before=keys.map(k=>flock[k][0]);
m.hear(0,{key:1,x:1,y:4,level:1});
assert(m.decide(0,flock,.9));
assert.deepEqual(keys.map(k=>flock[k][0]),before);
assert.equal(m.goalY[0],4);

// No chain through a wall or out of range. Observe one previous caller in
// an empty scene with no knowledge of any event coordinates.
function social(x,wall){
  const c=crowd(2,7,wall?[{x:0,y:0,w:.2,d:5}]:[]);
  const sense=attachAttention(c,d,7,{mix:'social',variation:0});
  c.adopt(0,-.65,0,0,0,0,0);
  c.adopt(1,x,0,0,0,0,0);
  sense.signal[1]=1;
  c.swarm.flock.update(.05,40,0,c);
  sense.decide(0,c.swarm.flock,.8);
  assert.equal(sense.signal[0],0);
  assert(!sense.tracks.key.some(Boolean));
  return sense.focus[0];
}
assert.equal(social(.65,false),-1);
assert.equal(social(.65,true),0);
assert.equal(social(3.1,false),0);
const acoustic=crowd(3,55,[{x:0,y:0,w:.1,d:5}]);
const listen=attachAttention(acoustic,d,55);
for(const [i,x] of [-1,3,15].entries())acoustic.adopt(i,x,0,0,0,0,0);
assert.equal(listen.emit({key:1,x:1,y:0,radius:8,level:1}),2);
const level=i=>Math.max(...listen.tracks.level.slice(i*CAPACITY,(i+1)*CAPACITY));
assert(Math.abs(level(0)/level(1)-.32)<1e-6);
assert.equal(level(2),0);

// An attached silent controller must be indistinguishable at every step.
// Include a non-integral scheduling budget and district occluders.
for(const dt of [.05,1/30]){
  const l=crowd(73,797,district),r=crowd(73,797,district);
  const att=attachAttention(r,d,797);
  for(let k=0;k<220;k++){
    const x=Math.sin(.04*k)*7,y=Math.cos(.04*k)*7;
    l.step(dt,x,y);r.step(dt,x,y);
    for(const field of ['x','y','vx','vy','yaw','floorHeight','phase'])assert.deepEqual(l[field],r[field]);
    assert.deepEqual(l.hunt.roles,r.hunt.roles);
    assert.deepEqual(l.swarm.flock.confidence,r.swarm.flock.confidence);
    assert(!att.focus.some(Boolean));
  }
}
const baseline=trial(6530,undefined,'silent');
assert.deepEqual(trial(6530,d,'silent').last,baseline.last);
const arm=trial(6530,d,'moving');
assert.deepEqual(arm,trial(6530,d,'moving'));
assert(compare(baseline,arm).some(r=>r.diverted));
assert(arm.last.every(row=>row[7]===0));
const controlled=trial(6530,d,'partial'),muted=trial(6530,d,'muted');
assert.deepEqual(controlled.hearing,muted.hearing);
assert(muted.stats.every((s,i)=>muted.hearing[i]||!s.ever));
assert(controlled.stats.every((s,i)=>controlled.hearing[i]||!s.sent));
assert(controlled.stats.some((s,i)=>!controlled.hearing[i]&&s.peer));
console.log('Passed identities, local evidence, sight isolation, walls, no echoes, silent parity, replay and muting');
