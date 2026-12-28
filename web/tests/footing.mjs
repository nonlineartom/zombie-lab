// Contracts for the learned step-over residual. A clear lane must preserve
// the original network's exact output.
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {readFile} from 'node:fs/promises';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Footing,footingWeights,footingSize} from '../src/footing.ts';
import {lab} from '../training/footing-sim.mjs';
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const h=new Horde(mj,assets,42,undefined,false,0,false,undefined,true);
const {pack}=h,foot=new Footing(pack);
assert.equal(footingWeights.length,footingSize);assert.throws(()=>foot.reset([1]));
pack.reset(15,0,pack.sims.map((_,i)=>({x:0,y:3*i,yaw:0})));
for(const [i,s] of pack.sims.entries()){
  const a=Float32Array.from({length:s.nAct},(_,j)=>Math.sin(2.7*j));
  assert.deepEqual(foot.modulate(i,a.slice()),a);
}
pack.reset(15,0,pack.sims.map((_,i)=>({x:i===4?.72:0,y:i===4?0:3*i,yaw:0})));
const before={q:pack.data.qpos.slice(),v:pack.data.qvel.slice(),ctrl:pack.data.ctrl.slice()};
const zero=new Float32Array(pack.sims[0].nAct);
const active=foot.modulate(0,zero.slice());
assert.notDeepEqual(active,zero);
assert.ok(active.every(x=>Number.isFinite(x)&&Math.abs(x)<.42));
assert.deepEqual(pack.data.qpos,before.q);assert.deepEqual(pack.data.qvel,before.v);assert.deepEqual(pack.data.ctrl,before.ctrl);
foot.modulate(0,zero.slice());foot.replace(0);
assert.deepEqual(foot.modulate(0,zero.slice()),active);
const trace=()=>{
  h.reset(41);
  for(let k=0;k<210;k++)h.tick();
  assert.ok(pack.data.xfrc_applied.every(x=>x===0)&&pack.data.qfrc_applied.every(x=>x===0));
  assert.equal(pack.sims[0].warningCount(),0);
  // Position actuators use the joint range. MuJoCo's separate optional
  // actuator_ctrlrange is unset on these rigs.
  const ctrl=pack.data.ctrl,tau=pack.data.actuator_force,limits=pack.model.actuator_forcerange;
  for(const s of pack.sims)for(let i=0;i<s.nAct;i++){
    const j=s.firstMotor+i;
    assert.ok(Number.isFinite(ctrl[j])&&ctrl[j]>=s.lo[i]&&ctrl[j]<=s.hi[i]);
    assert.ok(Number.isFinite(tau[j])&&tau[j]>=limits[2*j]-1e-6&&tau[j]<=limits[2*j+1]+1e-6);
  }
  return Array.from(pack.data.qpos);
};
try{assert.deepEqual(trace(),trace());console.log('Footing: clear lanes unchanged, 11 bodies, no extra forces, motor bounds and deterministic replay passed.')}
finally{h.dispose()}
// A measured regression case from the paired holdout. Both agents start on
// the ground and use ordinary active control. Check balance after the pass.
const paired=await lab();
try{
  const setup={who:5,seed:803,seconds:4.6};
  const plain=paired.run({...setup,weights:[]});
  const learned=paired.run({...setup,weights:footingWeights});
  assert.equal(plain.win,0);
  assert.ok(learned.kept&&learned.after>=.6&&learned.landing>=.08&&learned.tail>.28);
  assert.ok(learned.samples>=4&&learned.impulse>=.03&&learned.peak>=.25);
  console.log('Footing: supported torso crossing, loaded floor landing and continued travel passed.');
}finally{paired.close()}
