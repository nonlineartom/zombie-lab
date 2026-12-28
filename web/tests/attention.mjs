// Verify the optional gaze policy in isolation. Drives no joints below
// the neck, adds no forces, and leaves knockout recovery unmodified.
import loadMujoco from '@mujoco/mujoco';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Attention,attentionSize,neckSize,attentionWeights} from '../src/attention.ts';
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
assert.ok([neckSize,attentionSize].includes(attentionWeights.length));
const h=new Horde(mj,assets,8);
const {sims,model,data}=h.pack;
const modelHead=new Attention(sims);
assert.throws(()=>modelHead.reset([NaN]));
h.reset(8);
let used=0;
for(let t=0;t<100;t++){
  const forces=Float64Array.from(model.actuator_forcerange);
  const q=Float64Array.from(data.qpos),v=Float64Array.from(data.qvel);
  for(let i=0;i<sims.length;i++){
    const s=sims[i];
    const initial=Float32Array.from(s.prevAction);
    const action=modelHead.modulate(i,initial.slice());
    let changed=false;
    for(let k=0;k<action.length;k++){
      assert.ok(Number.isFinite(action[k]));
      if(action[k]!==initial[k]){
        changed=true;
        assert.equal(s.limb[k],4);
        assert.ok(Math.abs(action[k]-initial[k])<1.461);
      }
    }
    if(changed)used++;
    const out=s.out;s.out=1;
    assert.deepEqual(modelHead.modulate(i,initial.slice()),initial);
    s.out=out;
  }
  assert.deepEqual(Float64Array.from(model.actuator_forcerange),forces);
  assert.deepEqual(Float64Array.from(data.qpos),q);
  assert.deepEqual(Float64Array.from(data.qvel),v);
  assert.ok(data.xfrc_applied.every(x=>x===0)&&data.qfrc_applied.every(x=>x===0));
  h.tick();
}
assert.ok(used>=100);
modelHead.reset([]);
for(let i=0;i<sims.length;i++){
  const raw=Float32Array.from(sims[i].prevAction);
  assert.deepEqual(modelHead.modulate(i,raw.slice()),raw);
}
console.log('OK: 11 rigs, neck-only action residual, unchanged strength, no external forces or altered poses, inert when disabled or knocked out.');
// Freeze an upright snapshot to time only the policy, outside the solver.
h.reset(8);
modelHead.reset(attentionWeights);
const actions=sims.map(s=>s.prevAction.slice()),runs=[];
for(let j=0;j<2400;j++){
  for(let i=0;i<sims.length;i++)actions[i].set(sims[i].prevAction);
  const start=performance.now();
  for(let i=0;i<sims.length;i++)modelHead.modulate(i,actions[i]);
  if(j>=400)runs.push(performance.now()-start);
}
runs.sort((a,b)=>a-b);
console.log('CPU time for 11 neck controllers per tick, excluding physics. Median',runs[1000].toFixed(3),'ms, p95',runs[1900].toFixed(3),'ms.');
h.dispose();
