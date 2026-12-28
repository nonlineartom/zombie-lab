// Recompute pre-deck clean supported trials from the floor. Observe each
// completed 200 Hz physics step, including the last step of a control tick,
// to check whether duration, impulse, work and rise coincide on one palm.
import assert from 'node:assert/strict';
import {palmsLab} from './palms-lab.mjs';
import {Palms} from './palms-policy.mjs';
import {read,save} from './palms-pool.mjs';
const [file,which='learned,load2/best']=process.argv.slice(2);
const run=await read(file),{weights,response,push,flank,route,elevated,...base}=await read(run.source);
assert.ok(!run.pilot&&base.id===5);
const keys=which.split(','),cases=[];
async function verify(cfg,ref){
 const lab=await palmsLab(cfg),h=lab.reset({...cfg,audit:true}),{pack,report:t}=h;
 const {sims:[s],data:d}=pack,rig=new Palms(s);
 const act=rig.sides.map(side=>side.map.slice(6).filter(j=>j>=0).map(j=>j+s.firstMotor));
 const list=[],now=[null,null],previous=[null,null];
 const step=pack.step.bind(pack),dt=s.dt;let steps=0;
 function observe(){
    if(t.firstDeck||steps===0)return;
    const x=d.qpos[s.rootQ],z=d.qpos[s.rootQ+2];
    for(let i=0;i<2;i++){
      const a=t.handNow[i]?t.presses.findLast(q=>q.side===i):null;
      const prev=previous[i]?.a===a?previous[i]:null;
      previous[i]=a?{a,slip:a.slipM,foot:a.footNs,knee:a.kneeNs}:null;
      if(!t.motorTime[i]){now[i]=null;continue}
      assert.ok(a&&t.handNow[i]>.06);
      if(!now[i]){
        now[i]={hand:i?'right':'left',geom:a.geom,x,z,start:d.time-dt,peak:0,impulse:0,work:0,slip:0,foot:0,knee:0,rise:0,stride:0};
        list.push(now[i]);
      }
      const b=now[i],n=t.handNow[i]*t.weightN;
      b.end=d.time;b.seconds=t.motorTime[i];
      b.peak=Math.max(b.peak,n);b.impulse+=n*dt;
      b.slip+=a.slipM-(prev?.slip??0);b.foot+=a.footNs-(prev?.foot??0);b.knee+=a.kneeNs-(prev?.knee??0);
      for(const j of act[i])b.work+=Math.max(0,d.actuator_force[j]*d.actuator_velocity[j])*dt;
      b.dx=x-b.x;b.dz=z-b.z;b.rise=Math.max(b.rise,b.dz);
      b.stride=Math.max(b.stride,Math.min(b.dx,2*b.dz));
    }
 }
 try{
   pack.step=(...args)=>{observe();step(...args);steps++};
   for(let j=0;j<run.seconds*50;j++)h.tick();
   observe();
   assert.equal(steps,run.seconds*200);
   assert.deepEqual(t.beforeDeck,ref.before);
   assert.equal(t.firstDeck,ref.first);
   assert.equal(h.trial.strike?.t,ref.hitTime);
   assert.equal(t.initial,0);assert.equal(t.external,0);assert.ok(t.excess<1e-6);
   assert.equal(s.warningCount(),0);
   const sum=k=>list.reduce((v,b)=>v+b[k],0);
   const peak=k=>Math.max(0,...list.map(b=>b[k]));
   for(const [v,expected] of [[sum('work'),ref.before.work],[sum('impulse'),ref.before.impulse],
      [peak('seconds'),ref.before.plant],[peak('stride'),ref.before.stride],[peak('rise'),ref.before.rise]]){
      assert.ok(Math.abs(v-expected)<1e-7,JSON.stringify({v,expected}));
   }
   return list;
 }finally{lab.dispose()}
}
for(const [kind,{rows}]of Object.entries(run.suites)){
 for(const k of keys){
   const batch=[];
   for(const [index,r]of rows.entries()){
      const t=r[k];if(!t?.cleanAssisted)continue;
      const cfg={...base,...r.start,...run.policies[k]};
      const plants=await verify(cfg,t);
      const failures=Object.keys(run.policies).filter(key=>!r[key].deck);
      const substantial=b=>b.seconds>=.12&&b.impulse>=20&&b.work>=3;
      const valid=b=>b.seconds>=.05&&b.impulse>=8;
      const row={kind,index,seed:r.start.seed,policy:k,failures,plants,
         contact:plants.some(valid),heavy:plants.some(substantial),
         rise:plants.some(b=>valid(b)&&b.stride>=.02),
         heavyRise:plants.some(b=>substantial(b)&&b.stride>=.02&&b.rise>=.02),
         fourByTwo:plants.some(b=>substantial(b)&&b.stride>=.04)};
      batch.push(row);cases.push(row);
   }
   console.log(kind,k,batch.length,Object.fromEntries(['contact','heavy','rise','heavyRise','fourByTwo'].map(f=>[f,batch.filter(t=>t[f]).length])));
 }
}
await save(file+'-contacts',{file,which,cases});
