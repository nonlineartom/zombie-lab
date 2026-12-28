// Tests for the physical pool only. The layout and rigs are the same as in
// the district. No renderer, promotions or proxy steering in this harness.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {cpus} from 'node:os';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
const load=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
export const [mj,assets,student]=await Promise.all([loadMujoco(),loadCast(f=>load('lab/'+f)),load('student.json').then(JSON.parse)]);
export const env={when:new Date().toISOString(),cpu:cpus()[0].model,node:process.version,mj:mj.mj_versionString(),platform:process.platform};
export const still={vx:0,vy:0};
export function world(n=11,seed=42,combat=false,scheduledTouch=false){
 const h=new Horde(mj,assets,seed,undefined,combat,1000,combat,student,combat,false,{near:n,autoDefense:combat,scheduledTouch});
 assert.equal(h.actors.length,n);
 assert.equal(h.spec.substeps,4);assert.equal(h.spec.control_dt,.02);
 assert.equal(h.pack.model.opt.timestep,.005);
 return h;
}
export function settings(m){
 const fields=['timestep','iterations','ls_iterations','tolerance','ls_tolerance','disableflags','solver','jacobian','integrator'];
 const a=m.opt;
 return Object.fromEntries(fields.map(k=>[k,a[k]]));
}
export const sum=a=>a.reduce((s,x)=>s+x,0);
export const mean=a=>sum(a)/a.length;
export function summary(a){
 const b=Array.from(a).sort((x,y)=>x-y),p=q=>b[Math.ceil(q*b.length)-1];
 return {mean:mean(a),p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)};
}
export function verify(d){
 assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite)&&d.qacc.every(Number.isFinite));
}
export const plain=(key,v)=>typeof v==='number'?+v.toPrecision(6):v;
export const group=(a,fn)=>Object.fromEntries(Object.entries(Object.groupBy(a,fn)).map(([k,v])=>[k,v]));
export const norm3=(a,k)=>Math.hypot(a[k],a[k+1],a[k+2]);
export const diff3=(a,b,k)=>Math.hypot(a[k]-b[k],a[k+1]-b[k+1],a[k+2]-b[k+2]);
