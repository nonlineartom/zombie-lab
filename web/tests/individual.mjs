// Contract tests for optional strength and speed variation at reset.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {varyIndividual} from '../src/individual.ts';
import {LIMBS} from '../src/sim.ts';
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const h=new Horde(mj,assets,7);
h.reset(7);
for(const [i,t] of h.traits.entries()){
  const {id}=h.cast[i],s=h.pack.sims[i],v0=t.values;
  const limit=s.limit.slice(),q=s.data.qpos.slice(),v=s.data.qvel.slice();
  let lo=Infinity,hi=0,minArm=1,minLeg=1;
  for(let k=0;k<1024;k++){
    varyIndividual(t,k,i);const profile=t.values;
    for(const [key,value] of Object.entries(profile)){
      const r=t.ranges[key];
      if(!r){assert.equal(value,0);continue}
      assert.ok(value>=r[0]&&value<=r[1]);
      if(LIMBS.includes(key))assert.ok(value<=v0[key]);
      else if(key!=='speed')assert.equal(value,v0[key]);
    }
    for(const side of ['arm','leg']){
      const l='l_'+side,r='r_'+side;
      assert.equal(Math.sign(profile[l]-profile[r]),Math.sign(v0[l]-v0[r]));
    }
    if(!s.crawler)assert.ok(Math.max(profile.l_leg,profile.r_leg)>=.7);
    t.apply(s);
    for(let j=0;j<s.nAct;j++){
      const key=LIMBS[s.limb[j]];
      assert.ok(s.limit[j]<=limit[j]);
      if(key)assert.ok(Math.abs(s.limit[j]*v0[key]-limit[j]*profile[key])<1e-9);
      else assert.equal(s.limit[j],limit[j]);
    }
    for(let j=0;j<4;j++)assert.equal(s.ctx[j],profile[LIMBS[j]]);
    lo=Math.min(lo,profile.speed);hi=Math.max(hi,profile.speed);
    minArm=Math.min(minArm,Math.max(profile.l_arm,profile.r_arm)/Math.max(v0.l_arm,v0.r_arm));
    if(!s.crawler)minLeg=Math.min(minLeg,Math.max(profile.l_leg,profile.r_leg)/Math.max(v0.l_leg,v0.r_leg));
    varyIndividual(t,k+5,i);varyIndividual(t,k,i);
    assert.deepEqual(t.values,profile);
  }
  assert.ok(hi>lo&&minArm<.99);
  assert.deepEqual(s.data.qpos,q);assert.deepEqual(s.data.qvel,v);
  t.preset('Its own');t.apply(s);assert.deepEqual(t.values,v0);
  console.log(id, 'speed m/s',lo.toFixed(2),hi.toFixed(2),'stronger arm min % of original',Math.round(100*minArm),'leg',s.crawler?'-':Math.round(100*minLeg));
}
console.log('Passed 11,264 seeded profiles. No amplified torque, invalid trait, state override, or lost asymmetry.');
const test=(platform,crowd=0,fight=false)=>new Horde(mj,assets,7,platform,fight,crowd,false,undefined,false,true);
for(const disabled of [test({}),test(undefined,1000)]){
  assert.equal(disabled.variety,false);
  disabled.dispose();
}
for(const fight of [false,true]){
  const varied=test(undefined,0,fight);
  assert.equal(varied.variety,true);
  const run=seed=>{
    h.reset(seed);
    varied.reset(seed);
    assert.deepEqual(varied.pack.data.qpos,h.pack.data.qpos);
    assert.deepEqual(varied.pack.data.qvel,h.pack.data.qvel);
    assert.equal(varied.random.checkpoint(),h.random.checkpoint());
    assert.notDeepEqual(varied.traits.map(t=>t.values),h.traits.map(t=>t.values));
    for(let k=0;k<32;k++)varied.tick();
    assert.equal(varied.pack.sims[0].warningCount(),0);
    return varied.pack.data.qpos.slice();
  };
  const first=run(7);
  assert.notDeepEqual(run(10),first);
  assert.deepEqual(run(7),first);
  varied.dispose();
}
h.dispose();
console.log('Horde integration passed. Repeated yard and contact seeds matched after reset. Platform and capacity modes stayed unchanged.');
