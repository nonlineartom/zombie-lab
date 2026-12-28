// Replay from the actual initial pose, then read every post-step constraint.
// Positive and braking work are reported separately from 50 Hz decision stats.
import {strict as assert} from 'node:assert';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {lab} from './assist-lab.mjs';
const [run,name,which='long',actor]=process.argv.slice(2);
const path='../evidence/assists/'+run+'/';
const {alternatives,scenes}=JSON.parse(await readFile(path+'design.json','utf8'));
const {weights}=alternatives.find(x=>x.key===name);
const rows=(await readFile(path+name.replaceAll('/','_')+'.jsonl','utf8')).trim().split('\n').map(l=>JSON.parse(l));
if(which==='all'){
  const candidates=rows.filter(row=>row.lifted>0),jobs=+(process.env.JOBS??4);
  assert.ok(jobs>0&&jobs<=4);
  const replay=promisify(execFile);
  for(let j=0;j<candidates.length;j+=jobs){
    const batch=await Promise.all(candidates.slice(j,j+jobs).map(async row=>{
      const target=row.longest?.i??row.top.i;
      const args=[process.argv[1],run,actor??name,String(row.seed),String(target)];
      const {stdout}=await replay(process.execPath,args,{env:{...process.env,TRACE:''}});
      return JSON.parse(stdout);
    }));
    for(const row of batch)console.log(JSON.stringify(row));
  }
  process.exit(0);
}
const top=which==='long'?rows.sort((x,y)=>y.bestPeriod-x.bestPeriod)[0]:
  which==='high'?rows.sort((x,y)=>y.lifted-x.lifted)[0]:which==='near'?rows.sort((x,y)=>x.support.gap-y.support.gap)[0]:rows.find(x=>x.seed===+which);
const scene=scenes.find(x=>x.seed===top.seed),env=await lab(),h=await env.setup({...scene,weights});
const {pack,trial}=h,{mj,data:d,sims:ss,model:m}=pack;
const idx=+(actor??(which==='long'?top.longest?.i:which==='near'?top.support.i:top.top.i)??top.hit?.i??0);
assert.ok(idx>=0&&idx<ss.length,'Specify a valid actor');
const s=ss[idx],rest=Number(m.qpos0[s.rootQ+2]),mass=s.totalMass,bw=mass*9.81,dt=m.opt.timestep;
const roots=ss.map(a=>a.pelvis),owner=g=>roots.indexOf(s.bodyRoot[s.geomBody[g]]);
const body=g=>mj.mj_id2name(m,1,s.geomBody[g]);
// A geometric bound only. Even a straight arm with unconstrained joints
// cannot extend farther from this shoulder than its segment lengths.
const arms=['l','r'].map(side=>{
 const find=part=>mj.mj_name2id(m,1,side+'_'+part+s.suffix);
 const g=mj.mj_name2id(m,5,side+'_hand'+s.suffix);
 return {side,g,shoulder:find('upper_arm'),elbow:find('forearm'),wrist:find('hand')};
}).filter(a=>a.g>=0&&a.shoulder>=0&&a.elbow>=0&&a.wrist>=0);
const separation=(x,a,b)=>Math.hypot(x[3*a]-x[3*b],x[3*a+1]-x[3*b+1],x[3*a+2]-x[3*b+2]);
function reach(time,lift){
 const x=d.xpos,geom=d.geom_xpos,rot=d.geom_xmat,p=3*s.playerBody;
 let best=null;
 for(const {side,g,shoulder,elbow,wrist} of arms){
   const q=3*shoulder;
   const distance=Math.hypot(Math.max(0,Math.hypot(x[q]-x[p],x[q+1]-x[p+1])-.22),
     Math.max(0,x[p+2]+.15-x[q+2],x[q+2]-x[p+2]-1.7));
   const length=m.geom_size[3*g+1];
   let last=0;
   for(const sign of [1,-1]){
     const u=geom[3*g]+sign*length*rot[9*g+2]-x[3*wrist];
     const v=geom[3*g+1]+sign*length*rot[9*g+5]-x[3*wrist+1];
     const w=geom[3*g+2]+sign*length*rot[9*g+8]-x[3*wrist+2];
     last=Math.max(last,Math.hypot(u,v,w));
   }
   const span=separation(x,shoulder,elbow)+separation(x,elbow,wrist)+last+m.geom_size[3*g];
   const bound=distance-span;
   if(!best||bound<best.bound)best={side,time,lift,span,distance,bound};
 }
 return best;
}
const digest={run,name,scene,actor:h.cast[idx].id,idx,mass,dt,initial:h.actors.map(a=>[a.x,a.y]),maxLift:-10,peakPositive:0,peakBraking:0,positive:0,braking:0,
 peakPower:0,peakForce:0,bearingImpulse:0,bearingSeconds:0,holdingSeconds:0,offFloorSeconds:0,largestOffFloor:0,pairs:{},measuredHits:[],solverWarnings:0};
const contact=new mj.DoubleBuffer(6),forward=pack.step.bind(pack),tape=[];
let offFloor=0;
let lastSupport=-10,lastLift=0;
const uninterrupted=new Uint32Array(ss.length),forces=new Float64Array(ss.length);
digest.longestSameSupport=0;
digest.bySupport={};digest.concurrent={samples:0,seconds:0,longest:0};
let overlap=0,previousGroup='';
const window=new Float64Array(Math.round(.10/dt));
let rated=0,cursor=0;
digest.workRate={peak:0,peakAt:0,peak100ms:0,mean:0,peakLoaded:0};
pack.step=(...args)=>{
 forward(...args);
 const time=+d.time.toFixed(6),lift=d.qpos[s.rootQ+2]-rest;
 let drive=0,brake=0,positive=0;
 for(let j=0;j<s.nAct;j++){
   const p=d.actuator_force[s.firstMotor+j]*d.qvel[s.jv[j]]/mass;
   drive+=Math.max(0,p);brake+=Math.max(0,-p);
   positive+=Math.max(0,d.actuator_force[s.firstMotor+j]*d.actuator_velocity[s.firstMotor+j])/mass;
 }
 // Independently use MuJoCo's velocity at the actuator's force evaluation.
 // The existing lab metric above uses the joint velocity after integration.
 const rate=digest.workRate;
 assert.ok(Number.isFinite(positive));
 if(positive>rate.peak){rate.peak=positive;rate.peakAt=time}
 rate.mean+=positive*dt/scene.seconds;
 rated+=positive-window[cursor];
 window[cursor]=positive;cursor=(cursor+1)%window.length;
 rate.peak100ms=Math.max(rate.peak100ms,rated/window.length);
 assert.ok(!d.xfrc_applied.some(v=>v)&&!d.qfrc_applied.some(v=>v));
 digest.positive+=drive*dt;digest.braking+=brake*dt;
 digest.peakPositive=Math.max(digest.peakPositive,drive);digest.peakBraking=Math.max(digest.peakBraking,brake);
 digest.peakPower=Math.max(digest.peakPower,drive+brake);
 digest.maxLift=Math.max(digest.maxLift,lift);
 const contacts=d.contact,observed=[];
 let floor=0,load=0;
 forces.fill(0);
 for(let k=0;k<d.ncon;k++){
   const c=contacts.get(k);
   try{
     const a=owner(c.geom1),b=owner(c.geom2);
     if(c.dist>0||a===b||a!==idx&&b!==idx)continue;
     const dir=b===idx?1:-1,g=dir===1?c.geom2:c.geom1,o=dir===1?c.geom1:c.geom2;
     mj.mj_contactForce(m,d,k,contact);
     const f=contact.GetView(),frame=c.frame,z=c.pos[2],other=owner(o);
     const up=dir*(f[0]*frame[2]+f[1]*frame[5]+f[2]*frame[8]);
     const part=body(g),against=body(o);
     if(other<0&&s.geomBody[o]!==s.playerBody)floor+=Math.max(0,up);
     if(s.geomBody[o]===s.playerBody&&f[0]>.001&&part.includes('hand')){
       const xyz=[...c.pos],p=s.playerBody*3;
       assert.ok(d.xpos[p]>0&&d.xpos[p]<3.6&&Math.abs(d.xpos[p+1])<2.3&&d.xpos[p+2]+.15>=trial.h+.12);
       digest.measuredHits.push({time,part,xyz,normal:f[0],up,lift});
     }
     if(other<0||frame[2]*dir<=.35||up<=0||z<=.12||!/foot|shin|thigh|pelvis/.test(part)||!/head|pelvis|chest|upper_arm|thigh|shin/.test(against))continue;
     const key=part+' on '+against,pair=digest.pairs[key]??={other:h.cast[other].id,from:time,impulse:0,peak:0};
     pair.to=time;pair.impulse+=up*dt;pair.peak=Math.max(pair.peak,up);
     observed.push({part,against,up,z});load+=up;forces[other]+=up;
   }finally{c.delete()}
 }
 contacts.delete();
 const upright=s.posture().up;
 const group=[];
 for(let j=0;j<ss.length;j++){
   uninterrupted[j]=upright&&lift>.085&&floor<.08*bw&&forces[j]>.10*bw?uninterrupted[j]+1:0;
   const duration=uninterrupted[j]*dt;
   if(duration){
     const id=h.cast[j].id;
     group.push(id);
     const entry=digest.bySupport[id]??={samples:0,first:time,longest:0};
     entry.samples++;entry.last=time;entry.longest=Math.max(entry.longest,duration);
   }
   if(duration>digest.longestSameSupport){
     digest.longestSameSupport=duration;
     digest.continuous={other:h.cast[j].id,samples:uninterrupted[j],from:time+dt-duration,to:time};
   }
 }
 const who=group.join('/');
 overlap=group.length>1?(who===previousGroup?overlap+1:1):0;
 previousGroup=who;
 if(overlap){
   const q=digest.concurrent;
   q.samples++;q.seconds=q.samples*dt;
   if(overlap*dt>q.longest){
     q.longest=overlap*dt;
     q.interval={supporters:group,from:time+dt-q.longest,to:time,samples:overlap};
   }
 }
 digest.peakForce=Math.max(digest.peakForce,load);
 digest.bearingImpulse+=load*dt;
 if(load>.1*bw){
   digest.bearingSeconds+=dt;
   rate.peakLoaded=Math.max(rate.peakLoaded,positive);
   if(lift>.085&&upright){
     digest.holdingSeconds+=dt;
     lastSupport=time;lastLift=lift;
     const bound=reach(time,lift);
     if(bound&&(!digest.supportReach||bound.bound<digest.supportReach.bound))digest.supportReach=bound;
     if(floor<.08*bw){digest.offFloorSeconds+=dt;offFloor+=dt}
     else offFloor=0;
     digest.largestOffFloor=Math.max(digest.largestOffFloor,offFloor);
   }else offFloor=0;
 }else offFloor=0;
 if(time-lastSupport<=.200001&&lift>=lastLift){
   const bound=reach(time,lift);
   if(bound&&(!digest.pushOffReach||bound.bound<digest.pushOffReach.bound))digest.pushOffReach=bound;
 }
 if(load>.1*bw||lift>.085)tape.push({time,lift,drive,brake,load:load/bw,floor:floor/bw,observed,upright});
};
try{
 for(let j=0;j<scene.seconds*50;j++)h.tick();
 digest.solverWarnings=s.warningCount();digest.trial=trial.stats();
 assert.equal(digest.solverWarnings,0);
 assert.ok(Math.abs(trial.bestLift.lift-top.lifted)<1e-6);
 assert.equal(digest.measuredHits.length>0,!!top.reached&&top.hit.i===idx);
 assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
 digest.positive/=scene.seconds;digest.braking/=scene.seconds;
 const format=(k,v)=>typeof v==='number'?+v.toFixed(6):v;
 console.log(JSON.stringify(digest,format,2));
 if(process.env.TRACE)for(const row of tape)console.error(JSON.stringify(row,format));
}finally{contact.delete();await env.close()}
