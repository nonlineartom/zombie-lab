// Regenerate after scripts/sample-walks.mjs. No keyed animation. Match the
// solved stride frames used by the instancer with their Phase 1 motor states.
// node tests/promotion-bank.mjs [destination.bin]
import {writeFile,readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import loadMujoco from '@mujoco/mujoco';
import {Pack} from '../src/pack.ts';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {gait} from '../src/promotionWalk.ts';
const root=new URL('../public/',import.meta.url);
const [mj,assets,raw]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),readFile(new URL('crowd-walk.bin',root))]);
const {manifest,spec,cast}=assets;
const h=new Horde(mj,assets,7,undefined,false,1000),bind=h.binding();
h.dispose();
const pack=new Pack(mj,spec,cast.map(z=>({xml:z.xml,opts:z.policy.simOptions})));
const engines=cast.map(z=>createFastPolicy(z.policy));
const sims=pack.sims,starts=sims.map((s,i)=>({x:0,y:3*(i-5),yaw:0}));
pack.reset(30,0,starts);
const speed=sims.map((s,i)=>{
  const t=new Traits(cast[i].policy.bundle,new URLSearchParams(),manifest.characters);
  t.fit(s,cast[i].id);t.apply(s);return t.values.speed;
});
const tape=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
const [version,n,count,dt]=tape,step=Math.round(dt/spec.control_dt);
assert.equal(version,1);assert.equal(n,bind.names.length);assert.equal(count*7*n+4,tape.length);
const frames=Array.from({length:count},(_,i)=>({
  pos:tape.subarray(4+i*7*n,4+i*7*n+n*3),rot:tape.subarray(4+i*7*n+n*3,4+(i+1)*7*n),t:i*dt
}));
const loops=bind.rigs.map((r,i)=>gait(r,bind.rigs[i+1]?.root??n,bind,frames));
const traces=bind.rigs.map(()=>[]);
const {data,model}=pack;
const sizes=sims.map((s,i)=>(sims[i+1]?.rootQ??model.nq)-s.rootQ);
for(let t=1;t<=count*step;t++){
  for(const [i,s] of sims.entries())s.setAction(engines[i].act(s.observe(speed[i],18,starts[i].y)));
  for(let k=0;k<spec.substeps;k++){
    pack.step(0,0,spec.player.walk_force_cap);
  }
  if(t%step===0){
    const frame=t/step-1;
    const observed=frames[frame];
    assert.ok(data.xpos.every((x,i)=>Math.abs(x-observed.pos[i])<.00001),'Regenerate crowd-walk.bin before compiling handoff data');
    // mj_step leaves xpos at the start of the last integration interval.
    // Save the next integration state, 5 ms beyond rendered geometry.
    for(const [i,s] of sims.entries()){
      const {start,end,dx,dy}=loops[i];
      if(frame<start||frame>=end)continue;
      // The renderer removes linear travel, leaving side-to-side sway.
      // Keep just that same pelvis offset in the two horizontal qpos slots.
      const j=s.pelvis*3,u=(frame-start)/(end-start),p=frames[start].pos;
      traces[i].push(observed.pos[j]-p[j]-u*dx,observed.pos[j+1]-p[j+1]-u*dy,
        ...data.qpos.subarray(s.rootQ+2,s.rootQ+sizes[i]),...data.qvel.subarray(s.rootV,s.rootV+sizes[i]-1),...s.prevAction);
    }
  }
}
assert.equal(sims[0].warningCount(),0);
const out=[86,2,sims.length];
for(const [i,s] of sims.entries()){
  const {start,end,distance}=loops[i],nominal=distance/(dt*(end-start)),id=cast[i].id;
  out.push(id.length,...Array.from(id,c=>c.charCodeAt(0)),sizes[i],s.nAct,end-start,distance,nominal,...traces[i]);
  console.log(i,id,start,end,distance.toFixed(3)+'m',nominal.toFixed(3)+'m/s');
}
assert.ok(out.every(Number.isFinite));pack.dispose();
const file=process.argv[2]??'../evidence/promotion/promotion.bin';
await writeFile(file,Float32Array.from(out));
console.log(file,4*out.length,'bytes');
