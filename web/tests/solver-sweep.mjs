// Matched-state sweep. Clone the full integration state after drive and
// muscle limits have been computed, then step each solver in fresh scratch.
// The live trajectory always uses the shipping defaults.
import {strict as assert} from 'node:assert';
import {mj,env,world,still,settings,summary,plain,group,diff3} from './solver-common.mjs';
const [budget='23',seed='42',interval='19',seconds='18']=process.argv.slice(2);
const h=world(+budget,+seed),{pack:p}=h,{data:d,model:m,sims}=p;
const sampleEvery=+interval,dt=m.opt.timestep,steps=Math.round(+seconds/h.spec.control_dt);
const base=settings(m),opt=m.opt;
const variants={
 copy:{},sensor:{disableflags:mj.mjtDisableBit.mjDSBL_SENSOR.value},
 iter6:{iterations:6},iter4:{iterations:4},iter3:{iterations:3},iter2:{iterations:2},iter1:{iterations:1},
 tol6:{tolerance:1e-6},tol4:{tolerance:1e-4},tol3:{tolerance:1e-3},tol2:{tolerance:1e-2},
 search5:{ls_iterations:5},search2:{ls_iterations:2},
 midphase:{disableflags:mj.mjtDisableBit.mjDSBL_MIDPHASE.value},
 unity:{disableflags:mj.mjtDisableBit.mjDSBL_ISLAND.value},
 cg50:{solver:mj.mjtSolver.mjSOL_CG.value},
 cg28:{solver:mj.mjtSolver.mjSOL_CG.value,iterations:28},
 cg20:{solver:mj.mjtSolver.mjSOL_CG.value,iterations:20},
 cg12:{solver:mj.mjtSolver.mjSOL_CG.value,iterations:12},
 cg5:{solver:mj.mjtSolver.mjSOL_CG.value,iterations:5},
};
if(process.env.ONLY)for(const k of Object.keys(variants))if(!process.env.ONLY.split(',').includes(k))delete variants[k];
const keys=Object.keys(variants),rows=[],counts=[];
const scratch=new mj.MjData(m),spec=mj.mjtState.mjSTATE_INTEGRATION.value;
const state=new mj.DoubleBuffer(mj.mj_stateSize(m,spec)),ref=new mj.DoubleBuffer(m.nv),mom=new mj.DoubleBuffer(m.nv);
const roots=sims.map(s=>s.rootV);
const original=p.step.bind(p);
let tick=0;
function solve(vx,vy,cap){
 const k=tick++,sample=k%sampleEvery===0;
 if(sample){
   sims[0].drivePlayer(vx,vy,cap);
   for(const s of sims)s.muscleLimits();
   mj.mj_getState(m,d,state,spec);
   mj.mj_step(m,d);
 }else original(vx,vy,cap);
 const it=d.solver_niter.subarray(0,d.nisland),phase=k<2/dt?'approach':k>=(+seconds-5)/dt?'jam':'middle';
 counts.push({phase,ncon:d.ncon,nisland:d.nisland,nefc:d.nefc,it:Array.from(it)});
 if(!sample)return;
 mj.mj_mulM(m,d,ref,d.qvel);
 const q0=ref.GetView(),v0=d.qvel;
 for(let i=0;i<keys.length;i++){
   const key=keys[(i+k/sampleEvery)%keys.length];
   Object.assign(opt,base,variants[key]);
   mj.mj_setState(m,scratch,state.GetView(),spec);
   const start=performance.now();mj.mj_step(m,scratch);const ms=performance.now()-start;
   const v=scratch.qvel;let maxDV=0,sqErr=0;
   for(let j=0;j<v.length;j++){const e=v[j]-v0[j];sqErr+=e*e;maxDV=Math.max(maxDV,Math.abs(e))}
   assert.equal(scratch.ncon,d.ncon);assert.ok(Number.isFinite(sqErr));
   if(key==='copy'||key==='sensor'){
     assert.equal(maxDV,0,key+' qvel drift');
     assert.ok(scratch.qpos.every((x,j)=>x===d.qpos[j]),'qpos drift');
     assert.ok(scratch.qacc_warmstart.every((x,j)=>x===d.qacc_warmstart[j]),'warm start drift');
   }
   mj.mj_mulM(m,scratch,mom,v);
   const q=mom.GetView();
   const deltaMom=Math.max(...roots.map(j=>diff3(q,q0,j)));
   const deltaSpeed=Math.max(...roots.map(j=>diff3(v,v0,j)));
   const deltaPlayer=diff3(q,q0,0);
   const counts=scratch.solver_niter.subarray(0,scratch.nisland),maxIter=Math.max(...counts);
   rows.push({key,k,phase,ms,maxIter,deltaMom,deltaSpeed,deltaPlayer,maxDV,rms:Math.sqrt(sqErr/v.length)});
 }
 Object.assign(opt,base);
}
try{
  h.reset(-1);for(let i=0;i<100;i++)h.tick(still);
  p.step=solve;h.reset(+seed);
  for(let k=0;k<steps;k++)h.tick(still);
  assert.equal(sims[0].warningCount(),0);
  const by={},iterations={};
  for(const [phase,list] of Object.entries(group(counts,r=>r.phase))){
    const n=list.map(r=>Math.max(...r.it));
    iterations[phase]={
      observed:list.reduce((a,r)=>a+r.it.length,0),islands:list.reduce((a,r)=>a+r.nisland,0),
      ncon:summary(list.map(r=>r.ncon)),nefc:summary(list.map(r=>r.nefc)),nisland:summary(list.map(r=>r.nisland)),
      active:summary(list.flatMap(r=>r.it)),max:summary(n),above:[2,3,4,5,6,8,10,15,20].map(k=>[k,n.filter(x=>x>k).length,n.length])};
  }
  for(const [phase,list] of Object.entries(group(rows,r=>r.phase))){
    const ref=list.filter(r=>r.key==='copy');
    by[phase]={};
    for(const [key,samples] of Object.entries(group(list,r=>r.key))){
      const props=Object.keys(samples[0]).slice(3);
      by[phase][key]={count:samples.length,...Object.fromEntries(props.map(k=>[k,summary(samples.map(r=>r[k]))])),
        ratio:summary(samples.map((r,i)=>r.ms/ref[i].ms)),exact:samples.filter(r=>r.maxDV===0).length};
    }
  }
  console.log(JSON.stringify({env,seed:+seed,budget:+budget,base,variants,sampleEvery,seconds:+seconds,iterations,by},plain,2));
}finally{Object.assign(opt,base);scratch.delete();state.delete();mom.delete();ref.delete();h.dispose()}
