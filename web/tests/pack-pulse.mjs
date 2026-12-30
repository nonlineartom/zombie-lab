import assert from 'node:assert/strict';
import {huntLink} from '../src/huntLink.ts';
import {huntSettings} from '../src/huntView.ts';
import {districtHunt,ambushHunt} from '../src/huntScenes.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {readFile} from 'node:fs/promises';
import {first,scenes,score as focusScore,testStart} from '../training/pulse-focus.mjs';
import {PackPulse,pulseSize,focusSize} from '../src/packPulse.ts';
import {PackAcceleration} from '../src/packAcceleration.ts';
import {Hunt} from '../src/hunt.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {initial,run,flow} from '../training/pulse-arena.mjs';
import {score} from '../training/pulse-learn.mjs';

assert.equal(initial.length,pulseSize);
assert.throws(()=>new PackPulse(1,initial.slice(1)));
assert.throws(()=>new PackPulse(1,initial.with(4,NaN)));
const config={steering,pulse:initial,rhythm:true};
const physical=new Hunt(3,config);
physical.reset(4);
assert.equal(physical.pulse,undefined);
const mind=new Hunt(3,config,23,true);
mind.reset(4);
const p=mind.pulse;
assert.ok(p);
const obs=new Float32Array(23);
const f={pressure:[0,0,0],confidence:[1,1,1],seen:[1,1,1]};
function measure(quiet,coupling,order=[]){
  config.quiet=quiet;mind.reset(4);p.coupling=coupling;
  const a=[];
  for(let k=0;k<60;k++){
    mind.begin(0);
    for(const j of order)mind.peer(0,j,.74);
    p.step(0,mind,f,obs);
    a.push(p.pace[0]);
  }
  assert.ok(a.every(v=>v>.38&&v<1.92));
  assert.ok(Math.max(...a)-Math.min(...a)>.5);
  return a;
}
const lone=measure(false,1);
assert.deepEqual(lone,measure(true,1,[1,2]));
assert.deepEqual(lone,measure(false,0,[1,2]));
const group=measure(false,1,[1,2]);
assert.deepEqual(group,measure(false,1,[2,1]));
assert.notDeepEqual(group,lone);
mind.rest(0);assert.equal(p.pace[0],1);
mind.replace(0,26);const reset=p.cos[0];
assert.equal(p.pace[0],1);
mind.replace(0,25);assert.notEqual(p.cos[0],reset);
mind.replace(0,26);assert.equal(p.cos[0],reset);
config.rhythm=false;mind.reset(4);assert.equal(mind.pulse,undefined);

const trial={n:176,seed:15312,pose:'loop',seconds:6,mix:'wild',way:1,weights:initial};
const a=run(trial,'coupled',true),b=run(trial,'free',true),c=run(trial,'rally',true);
const meter=new PackAcceleration(trial.n);
let count=0;
const replay=()=>run(trial,'coupled',true,({f,px,py,rising})=>{
  if(!rising)return;
  const measured=meter.sample(f.x,f.y,px,py);
  assert.deepEqual(rising,measured);
  for(const v of measured)count+=v;
});
assert.deepEqual(a,replay());assert.ok(count>0);
meter.reset();assert.deepEqual(a,replay());
const one=new PackAcceleration(1);
for(let i=0;i<5;i++)one.sample([0],[0],10,0);
assert.equal(one.sample([.13],[0],10,0)[0],1);
one.forget(0);
for(let i=0;i<5;i++)assert.equal(one.sample([i*.19],[0],10,0)[0],0);
one.reset();
for(let i=0;i<5;i++)one.sample([0],[0],10,0);
assert.equal(one.sample([-.13],[0],10,0)[0],0);
assert.equal(one.sample([.19],[0],10,0,[0])[0],0);
for(let j=0;j<5;j++)assert.equal(one.sample([0],[0],10,0,[-1])[0],0);
assert.equal(one.sample([.12],[0],10,0,[-1])[0],1);
assert.deepEqual(a.start,b.start);assert.deepEqual(a.start,c.start);
assert.notDeepEqual(a.x,b.x);
assert.notDeepEqual(b.x,c.x);
assert.ok(Number.isFinite(score(a.stats))&&a.stats.rolesLinked>0);
assert.equal(a.start[0].length,trial.n);
const off=run({...trial,weights:undefined},'rally',true);
assert.deepEqual(off,c);
const {f:district}=flow(trial,'quiet');
for(let t=0;t<24;t++)district.step(1/30,0,0);
assert.ok(district.hunt.heard.every(v=>v===0));
assert.ok(district.hunt.pulse.pace.some(v=>v!==1));
const focused={...trial,weights:first};
assert.equal(first.length,focusSize);
const focusedRun=run(focused,'coupled',true);
assert.deepEqual(focusedRun,run(focused,'coupled',true));
assert.deepEqual(focusedRun.start,a.start);
assert.ok(Number.isFinite(focusScore(focusedRun.stats)));
assert.notDeepEqual(focusedRun.x,run(focused,'wide',true).x);
assert.notDeepEqual(focusedRun.x,run(focused,'free',true).x);
assert.notDeepEqual(focusedRun.x,run(focused,'scramble',true).x);
const training=Array.from({length:100},(_,j)=>scenes(false,j+1,4)).flat();
const validation=scenes(true,0,24);
const seeds=training.concat(validation).map(t=>t.seed);
assert.ok(Math.max(...seeds)<testStart);
assert.equal(new Set(seeds).size,seeds.length);
for(const count of new Set(validation.map(t=>t.n))){
  assert.equal(new Set(validation.filter(t=>t.n===count).map(t=>t.mix+t.pose)).size,8);
}
const get=async k=>JSON.parse(await readFile(new URL('../../evidence/hunt/'+k+'.json',import.meta.url),'utf8'));
for(const family of ['pulse','focus']){
  const report=await get(family);
  if(family==='focus'){
    const params=new URLSearchParams('surges=1&hunt=wild&near=17&crowd=6000');
    const picked=huntLink(districtHunt,params);
    assert.deepEqual(huntLink(districtHunt,new URLSearchParams(picked.suffix)),picked);
    const chosen=huntSettings(new URLSearchParams(picked.query));
    assert.equal(chosen.rhythm,true);
    assert.ok(report.eligible);
    const active=liveHunt(chosen,undefined,undefined,'district');
    assert.deepEqual(active.pulse,(await get('focus-coupled')).weights);
    assert.equal(huntSettings(new URLSearchParams(districtHunt)).rhythm,false);
    assert.equal(liveHunt(chosen).pulse,undefined);
    assert.ok(!huntLink(ambushHunt,params).query.includes('surges'));
    params.set('uniform','1');
    assert.equal(huntSettings(new URLSearchParams(huntLink(districtHunt,params).query)).rhythm,undefined);
  }
  assert.equal(report.layouts,96);
  assert.equal(report.eligible,report.bySize.every(t=>t.passed));
  assert.equal(report.modes.includes('wide'),family==='focus');
  for(const [key,mode] of [['coupled','coupled'],['solo','free']]){
    const {weights}=await get(family+'-'+key);
    assert.equal(weights.length,family==='focus'?focusSize:pulseSize);
    const scene={...trial,weights};
    const r=run(scene,mode,true);
    assert.deepEqual(r.start,a.start);
    assert.deepEqual(r,run(scene,mode,true));
    assert.notDeepEqual(r.x,a.x);
  }
}
console.log('Phase exchange, quiet, independent rhythms, fixed role draws and exact replay passed.');
