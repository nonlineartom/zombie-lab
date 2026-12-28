// A single isolated rig using exactly the deployment model, muscles,
// character, observation history and frozen neural controller.
import {resources} from './evaluate.mjs';
import {Sim} from '../src/sim.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
export const root=new URL('../../evidence/sprint/',import.meta.url);
export const read=async key=>JSON.parse(await readFile(new URL(key+'.json',root)));
export const save=async (key,obj)=>writeFile(new URL(key+'.json',root),JSON.stringify(obj)+'\n');
const res=resources();
export async function sprintLab(rig,lean,runout=false){
  assert.ok(rig===1||rig===5);
  const [mj,{cast,spec,manifest}]=await res,z=cast[rig];
  // The stock arena ends at x=12 m. The continuation test moves just the
  // far wall. Its replay must still reproduce the exact selected transforms.
  const xml=runout?z.xml.replace(/(name="wall_px"[^>]*pos=")12\.25 /,'$136.25 '):z.xml;
  if(runout)assert.notEqual(xml,z.xml);
  const s=new Sim(mj,xml,spec,z.policy.simOptions);
  const traits=new Traits(z.policy.bundle,new URLSearchParams(),manifest.characters);
  traits.fit(s,z.id);
  if(lean!==undefined)traits.set({lean});
  traits.apply(s);
  const engine=createFastPolicy(z.policy),d=s.data,m=s.model,r=s.rootQ,v=s.rootV;
  assert.equal(s.nAct,26);assert.equal(m.nbody-s.pelvis,15);
  const feet=[0,1].map(leg=>{
    const body=mj.mj_name2id(m,1,(leg?'r':'l')+'_foot');
    const geoms=Array.from({length:m.ngeom},(_,i)=>i).filter(i=>s.geomBody[i]===body);
    assert.ok(geoms.length===2&&geoms.every(i=>m.geom_type[i]===3));
    return geoms.map(i=>({i,z:i*3+2,axis:i*9+8,r:m.geom_size[3*i],half:m.geom_size[3*i+1]}));
  });
  const height=(leg,g=d.geom_xpos,R=d.geom_xmat)=>{
    const a=feet[leg][0],b=feet[leg][1];
    return Math.min(g[a.z]-a.half*Math.abs(R[a.axis])-a.r,g[b.z]-b.half*Math.abs(R[b.axis])-b.r);
  };
  const step=(speed,apply)=>{
    const a=engine.act(s.observe(speed,25,0));
    s.setAction(apply?apply(a):a);
    for(let k=0;k<s.substeps;k++)s.step(0,0,spec.player.walk_force_cap);
  };
  // Muscle limits and spine tone change these model fields each step.
  // Reset them before mj_forward initializes the touch sensors.
  const initial=['actuator_forcerange','actuator_gainprm','actuator_biasprm'].map(key=>[key,m[key].slice()]);
  const reset=()=>{for(const [key,src] of initial)m[key].set(src);s.reset(30,0);traits.apply(s)};
  return {mj,s,m,d,engine,traits,feet,step,reset,z,r,v,height,spec};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)for(const rig of [5,1]){
  const {s,d,m,step,reset,r,v,height}=await sprintLab(rig);
  const t0=performance.now();
  for(const speed of [1.15,1.25,1.35,1.45,1.55,1.65,1.8,2,2.2,2.4,2.6,3]){
    reset();let max=0,air=0,top=0,x=0,peak=0;
    for(let t=0;t<350;t++){
      step(speed);
      const q=d.qpos;
      if(q[r+2]<s.restPelvis-.27||s.pelvisR()[8]<.55)break;
      let z=Math.min(height(0),height(1));
      peak=Math.max(peak,s.effort().power);
      if(t>30){max=Math.max(max,z);if(z>.004)air++;top=Math.max(top,d.qvel[v])}
      x=q[r];
    }
    console.log(rig,speed,...[d.time,x,x/d.time,top,max*1e3,air*.02,peak].map(v=>v.toFixed(3)));
  }
  console.log('ms',Math.round(performance.now()-t0));
}
