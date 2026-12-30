import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {lungeSize,styleFor,scaleLunge} from '../src/lunge.ts';
import {personas} from '../src/persona.ts';
import {liveHunt} from '../src/huntPolicy.ts';
const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f))]);
const cast=assets.cast,[a,b]=cast.map(c=>c.id);
const weights=Array.from({length:lungeSize},(_,i)=>Math.sin(i*.53));
const styles={aggressive:{ids:[a],weights},clever:{ids:[a,b],weights:weights.map(x=>-x)}};
assert.equal(styleFor(styles,b,0),undefined);
assert.equal(styleFor(styles,b,3),styles.clever.weights);
const tuned=styleFor({aggressive:{ids:[a,b],weights,gains:{[a]:.31}}},a,0);
assert.deepEqual(tuned.slice(0,192),weights.slice(0,192));
assert.deepEqual(tuned.slice(192),weights.slice(192).map(w=>w*.31));
for(const gain of [0,NaN,-1,1.0001])assert.throws(()=>scaleLunge(weights,gain));
const config=liveHunt({mix:'clever',shuffle:0,quiet:false});
const h=new Horde(mj,{...assets,cast},51,undefined,true,1000,false,undefined,false,false,
  {hunt:{...config,styles},near:11});
try{
  const f=h.fight,z=h.pack.sims[0];
  const zero=()=>new Float32Array(z.nAct);
  h.reset(51);
  const plan=f.posture(0);
  assert.ok(plan);assert.notEqual(plan,f.posture(1),'state shared across zombies');
  plan.sense(z,3,.87,true,false,.05);
  assert.ok(f.finish(0,zero()).some(v=>v!==0));
  h.hunt.config.mix='aggressive';
  h.reset(51);
  assert.ok(f.posture(0));assert.notEqual(plan,f.posture(0));
  assert.equal(f.posture(1),undefined);
  assert.deepEqual(plan.apply(zero()),zero(),'shuffle retained the previous approach');
  h.hunt.config.mix='fast';
  h.replace(0,52);
  assert.equal(f.posture(0),undefined);
  h.hunt.config.mix='clever';h.replace(0,53);
  assert.equal(f.posture(0),plan);
  assert.deepEqual(f.finish(0,zero()),zero(),'previous occupant leaked');
  f.setLunges(cast.map((_,i)=>i?undefined:weights));
  assert.notEqual(f.posture(0),plan,'the body model should take priority');
  assert.throws(()=>f.setStyles([a],styles));
}finally{h.dispose()}
const full=await loadCast(f=>asset('lab/'+f),true);
const lab=new Horde(mj,full,52,undefined,true,0,false,undefined,false,false,{hunt:config});
try{
  const evidence=JSON.parse(await readFile(new URL('../../evidence/hunt/styles.json',import.meta.url),'utf8'));
  const ids=full.cast.map(c=>c.id);
  assert.equal(ids.length,26);
  for(const [role,key] of personas.entries()){
    const {released}=evidence[key];
    assert.deepEqual(config.styles[key].ids,released);
    assert.ok(released.every(id=>ids.includes(id)&&!config.lunges[id]));
    config.mix=key;
    lab.reset(91);
    for(const [i,id] of ids.entries()){
      assert.equal(lab.hunt.roles[i],role);
      const w=config.lunges[id]??styleFor(config.styles,id,role);
      assert.equal(!!w,!!config.lunges[id]||released.includes(id),id+' / '+key);
      assert.deepEqual(lab.fight.posture(i)?.w,w,id+' / '+key);
    }
  }
}finally{lab.dispose()}
console.log('Close attack posture follows the live identity through reset and handoff.');
