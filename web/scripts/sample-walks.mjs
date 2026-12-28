// Bake source motion straight from the deployed controllers on level ground.
// Includes all original joints, including the crawler's prone start. Matching
// complete strides is done later in massRenderer.gait, never by authoring poses.
import {writeFile,readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Pack} from '../src/pack.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
const root=new URL('../public/',import.meta.url);
const [mj,{manifest,spec,cast}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('lab/'+f,root),'utf8'))]);
const pack=new Pack(mj,spec,cast.map(z=>({xml:z.xml,opts:z.policy.simOptions})));
const engines=cast.map(z=>createFastPolicy(z.policy));
const sims=pack.sims,starts=sims.map((s,i)=>({x:0,y:3*(i-5),yaw:0}));
pack.reset(30,0,starts);
const speed=sims.map((s,i)=>{
  const t=new Traits(cast[i].policy.bundle,new URLSearchParams(),manifest.characters);
  t.fit(s,cast[i].id);t.apply(s);return t.values.speed;
});
const samples=100,step=5,stride=pack.model.nbody*7;
const out=new Float32Array(stride*samples+4);
out.set([1,pack.model.nbody,samples,step*spec.control_dt]);
for(let t=1;t<=samples*step;t++){
  for(const [i,s] of sims.entries())s.setAction(engines[i].act(s.observe(speed[i],18,starts[i].y)));
  for(let k=0;k<spec.substeps;k++)pack.step(0,0,spec.player.walk_force_cap);
  if(t%step===0){
    const j=4+(t/step-1)*stride;
    out.set(pack.data.xpos,j);out.set(pack.data.xquat,j+pack.model.nbody*3);
  }
}
if(!out.every(Number.isFinite)||sims[0].warningCount())throw Error('Invalid pose bank');
await writeFile(new URL('crowd-walk.bin',root),out);
console.log('Recorded',samples,'samples per body,',out.byteLength,'bytes. Travel:',sims.map(s=>s.pelvisPos()[0].toFixed(1)).join(' '));
pack.dispose();
