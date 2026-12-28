// Offline, fully dynamic body pile + one extra sensor-driven motor residual.
// No external forces, authored movement, pinned limbs, or extra geometry.
import {resources} from './evaluate.mjs';
import {snapshot} from './resume.mjs';
import {reachWatch} from './reach-load.mjs';
import {layouts} from './pile.mjs';
import {BodyRamp} from '../src/bodyRamp.ts';
import {HandSupport,handWeights} from '../src/handSupport.ts';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const assets=resources();
export const root=new URL('../../evidence/reach/',import.meta.url);
export const read=async (name)=>JSON.parse(await readFile(new URL(name+'.json',root)));
const zero=()=>Array(handWeights).fill(0);
const fixed=x=>Number(x.toFixed(4));
function fork(h){
 const basic=snapshot(h),r=h.report;
 const locals=['ground','loaded','steps','bestZ','fall','streak','longest','onTop','lastLoad','climbs'];
 const local=structuredClone(Object.fromEntries(locals.map(k=>[k,h[k]])));
 const foot=h.footing,walk=foot?.walk??foot,ss=h.pack.sims;
 const pressure=foot?.snapshot?.(),report=structuredClone(r);
 const mem=[...ss.map(s=>s.ctx),...(walk?[walk.pressure,...walk.legs.flat().map(l=>l.out)]:[]),
  ...[h.trial.force,h.trial.core,h.trial.heights,h.trial.cx,h.trial.cy],...(h.scramble?.binding?.legs?.map(l=>l.out)||[])].map(a=>[a,a.slice()]);
 return ()=>{
   basic();Object.assign(h,structuredClone(local));Object.assign(r,structuredClone(report));
   if(pressure)foot.restore(pressure);
   for(const [a,b] of mem)for(let j=0;j<b.length;j++)a[j]=b[j];
 };
}
export async function ledgeLab(o){
 const [mj,bank]=await assets;
 const cfg={...o.cfg},height=cfg.height;
 if(typeof cfg.layout==='string')cfg.layout=layouts[cfg.layout];
 const names=cfg.policy==='pressure'||cfg.policy==='brace'?{pressure:(await read('../../web/public/'+cfg.policy)).weights}:{};
 if(cfg.scramble)names.scramble=(await read('../../web/public/scramble')).weights;
 const h=new BodyRamp(mj,bank,cfg,!!o.bare,names),binding=h.binding();
 const {pack}=h,{model:m,data:d,sims:[s]}=pack,r=s.rootQ;
 const brain=new HandSupport(s,o.weights??zero(),o.gate??.115,o.range??2.3);
 const stir=s.stir.bind(s);
 s.stir=(a,g)=>stir(brain.act(s,a),g);
 const step=pack.step.bind(pack);
 const tracked=o.trackReach?reachWatch(h,height):null;
 const byGeom=Array.from({length:m.ngeom},(_,g)=>{
   const id=s.geomBody[g];
   return {id,on:h.rootIndex[s.bodyRoot[id]],name:h.joints[id].replace(s.suffix,'')};
 });
 const deck=mj.mj_name2id(m,5,'deck'),bw=s.totalMass*9.81;
 const arms=[0,1].map(side=>Array.from({length:s.nAct},(_,k)=>k)
   .filter(k=>s.limb[k]===side).map(k=>s.firstMotor+k));
 let report;
 function reset(w=o.weights??zero(),seed=cfg.seed){
   h.reset(seed);brain.reset(w);
   report=h.report={peak:0,peakMotor:0,passive:0,external:0,bestPower:0,low:0,bestZ:0,loaded:[],deckSteps:0,fall:0,
     grip:0,maxGrip:0,first:0,weightTime:0,gripUp:0,gripX:0,work:0,bestHand:0,
     stableX:-1.35,stableHeight:-1,stableTop:-1.35,stableDeck:0,stableCarry:0,mount:-2,braced:-2,crest:0,active:0,activeRun:0,activeBest:0,activeRise:0,activeTravel:0,activeNs:0,stun:0,upright:-1,clear:-1,
     powered:0,motorNs:0,armJ:0,driveRise:0,driveTime:0,driveTravel:0,plantBySide:[0,1].map(()=>({time:0,x:0,z:0,u:0,v:0})),
     maxX:cfg.x,maxZ:0,progress:-10,bestCtrl:0,top:0,maxKnee:0,maxUp:0,feet:0,alt:0,assist:0,
     startZ:0,startX:0,pushX:0,pushZ:0,catches:0,lastHand:0,rest:0,left:0,right:0,force:0,contact:null};
   return h;
 }
 pack.step=(...args)=>{
   step(...args);
   if(tracked)tracked(!!o.audit);
   const a=report,caps=m.actuator_forcerange,forces=d.actuator_force;
   let power=0;
   for(let k=0;k<s.nAct;k++){
     power+=Math.max(0,forces[k]*d.actuator_velocity[k]);
     a.peakMotor=Math.max(a.peakMotor,forces[k]-caps[k*2+1],caps[k*2]-forces[k]);
   }
   for(let k=s.nAct;k<m.nu-2;k++)a.passive=Math.max(a.passive,Math.abs(forces[k]));
   a.peak=Math.max(a.peak,power/s.totalMass);
   if(o.audit)for(const arr of [d.xfrc_applied,d.qfrc_applied])for(let k=0;k<arr.length;k++)a.external=Math.max(a.external,Math.abs(arr[k]));
   // MuJoCo can grow its heap during a long training session. Never hold
   // a view into that heap across solver steps or candidate rollouts.
   const q=d.qpos,px=q[r],pz=q[r+2],lift=pz-s.restPelvis;
   if(px< -1.35)return;
   const cons=d.contact;
   let l=0,b=0,feet=0,knee=0,rear=0,x=0,y=0,z=0;
   for(let j=0;j<d.ncon;j++){
     const c=cons.get(j);
     try{
       if(c.dist>0)continue;
       const side=c.geom1===deck?1:c.geom2===deck?-1:0;
       if(!side||c.pos[2]<height-.025||c.pos[0]<-.012)continue;
       const desc=byGeom[side===1?c.geom2:c.geom1];
       if(desc.on!==0)continue;
       const part=desc.name;
       mj.mj_contactForce(m,d,j,h.f6);
       const f=h.f6.GetView(),R=c.frame;
       const up=side*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/bw;
       if(up<=.01)continue;
       if(part.endsWith('_hand')){
         if(part[0]==='l')l+=up;else b+=up;
         if(up>.07){const k=part[0]==='l'?'leftGrip':'rightGrip';a[k]={x:c.pos[0],y:c.pos[1],z:c.pos[2]}}
         if(c.pos[2]>z){x=c.pos[0];y=c.pos[1];z=c.pos[2]}
       }else if(part.endsWith('_foot'))feet+=up;
       else if(/shin|thigh/.test(part))knee+=up;
       else rear+=up;
     }finally{c.delete()}
   }
   cons.delete();
   const force=l+b;
   const lean=s.pelvisR()[8],above=d.site_xpos[3*s.headRef+2]-height;
   if(s.out>0)a.stun+=.005;
   // Record the furthest balanced approach before the first fall. This does
   // not prescribe a particular sequence of hand, knee or foot contacts.
   if(!a.stun&&lean>.62&&pz>s.restPelvis*.79+s.groundZ&&above>.57){
     a.stableX=Math.max(a.stableX,px);
     a.stableHeight=Math.max(a.stableHeight,lift);
     a.stableCarry=Math.max(a.stableCarry,h.loaded.size);
     a.stableTop=Math.max(a.stableTop,Math.min(.75,px)+1.42*lift+.13*(lean-.9));
     if(feet>.10&&px>-.12)a.stableDeck+=.005;
   }
   const active=force>.095&&rear<.1&&s.out<=0&&above>.16&&pz>height+.13;
   if(!a.stun&&lean>.32&&pz>height+.20&&above>.34&&rear<.09){
     const balance=Math.min(px,.56)+1.23*Math.min(.6,lift)+.17*lean+.13*Math.min(1.5,above);
     a.mount=Math.max(a.mount,balance);
     if(active||feet+knee>.13)a.braced=Math.max(a.braced,balance);
     if(px>-.30)a.crest+=.005*Math.max(0,Math.min(1,1.35*lift+.67*lean));
   }
   if(active){
     if(!a.activeRun){a.pushX=px;a.pushZ=pz}
     a.active+=.005;a.activeRun+=.005;a.activeNs+=force*bw*.005;
     a.activeBest=Math.max(a.activeBest,a.activeRun);
     a.activeRise=Math.max(a.activeRise,pz-a.pushZ);a.activeTravel=Math.max(a.activeTravel,px-a.pushX);
   }else a.activeRun=0;
   // A palm landing while stunned or with a slack, unloaded arm is contact
   // only. Track useful bracing per arm without changing the motor commands.
   let engaged=false;
   for(let side=0;side<2;side++){
     const up=side?b:l,pt=side?a.rightGrip:a.leftGrip,run=a.plantBySide[side];
     if(!active||!pt||up<=.07){run.time=0;continue}
     let torque=0,work=0;
     for(const j of arms[side]){
       torque+=Math.abs(forces[j]);
       work+=Math.max(0,forces[j]*d.actuator_velocity[j]);
     }
     if(torque<=1){run.time=0;continue}
     if(!run.time||Math.hypot(run.u-pt.x,run.v-pt.y)>.05){
       run.u=pt.x;run.v=pt.y;run.x=px;run.z=pz;run.time=0;
     }
     run.time+=.005;engaged=true;
     a.driveTime=Math.max(a.driveTime,run.time);
     a.driveTravel=Math.max(a.driveTravel,px-run.x);
     a.driveRise=Math.max(a.driveRise,pz-run.z);
     a.armJ+=work*.005;a.motorNs+=up*bw*.005;
   }
   if(engaged)a.powered+=.005;
   if(px>-.36&&lean>.3&&rear<.18){
     a.upright=Math.max(a.upright,Math.min(px,.6)+.9*lift+.16*lean+.31*Math.min(1.48,above));
     if(feet+knee>.16)a.clear=Math.max(a.clear,Math.min(px,.9)+lift+.28*lean+.34*Math.min(1.48,above));
   }
   if(force>.095){
     if(!a.first){a.first=d.time;a.startX=px;a.startZ=pz}
     if(!a.grip)a.catches++;
     if(l>.05)a.left+=.005;if(b>.05)a.right+=.005;
     a.lastHand=d.time;a.force=Math.max(a.force,force);a.grip+=.005;
     a.contact={x,y,z,t:d.time,up:force*bw};
     a.maxGrip=Math.max(a.maxGrip,a.grip);a.weightTime+=.005*Math.min(1,force);
     a.gripUp=Math.max(a.gripUp,pz-a.startZ);a.gripX=Math.max(a.gripX,px-a.startX);
     a.work+=.005*Math.max(0,d.qvel[s.rootV+2])*Math.min(1,force);
     a.bestHand=Math.max(a.bestHand,lift);
   }else a.grip=0;
   if(a.first&&d.time-a.lastHand<.9){
     a.maxUp=Math.max(a.maxUp,pz-a.startZ);a.alt=Math.max(a.alt,lift);
     if(knee>.1&&rear<.1)a.maxKnee+=.005;
     if(feet>.1&&px>-.18)a.feet+=.005;
     a.assist=Math.max(a.assist,px-a.startX);
     const lean=s.pelvisR()[8],high=d.site_xpos[3*s.headRef+2]-height;
     a.progress=Math.max(a.progress,Math.min(px,.70)+.62*lift+.24*lean+.25*Math.min(high,1.5));
   }
   if(px>0&&rear<.1&&feet>.1&&pz>height+.6*s.restPelvis)a.top+=.005;
   a.maxX=Math.max(a.maxX,px);a.maxZ=Math.max(a.maxZ,lift);
 };
 const tick=h.tick.bind(h);
 h.tick=()=>{
   h.report.contact=h.report.leftGrip=h.report.rightGrip=null;tick();
   const a=h.report,q=d.qpos;
   a.loaded=[...h.loaded];a.fall=h.fall;a.deckSteps=h.steps;a.bestZ=h.bestZ;
   if(!a.low&&s.posture().low)a.low=h.time;
   if(o.trace&&h.ticks%4===0)console.error([h.time,q[r],q[r+1],q[r+2]-s.restPelvis,s.groundZ,brain.memory,a.grip,a.maxGrip,a.top,h.trial.hand.gap].map(fixed).join(' '));
 };
 const result=()=>{
   const a=report,q=d.qpos;
   assert.equal(s.warningCount(),0);
   assert.ok(!a.passive&&!a.external&&a.peakMotor<1e-6&&q.every(Number.isFinite));
   return {...a,x:q[r],z:q[r+2]-s.restPelvis,standing:s.posture().up,held:h.longest*.005,hand:h.trial.hand,
     hit:h.trial.strike,head:h.trial.maxZ,highest:h.trial.bestLift,t:h.time};
 };
 const stop=()=>o.uprightOnly&&(report.stun>0||h.longest>=105)||
   (report.low&&h.time>report.low+(o.allowRecovery??.4)||report.top>.8||height>2.4&&h.trial.strike);
 const run=(seconds=o.seconds??7,quick=false)=>{
   while(h.time<seconds-.004){
     h.tick();
     if(quick&&stop())break;
   }
   return result();
 };
 const branch=(permissive=false,seed=cfg.seed)=>{
   reset(zero(),seed);
   while(!brain.activation(s)&&h.time<7){
     h.tick();
     if(o.forkLimit&&(stop()||h.time>=o.forkLimit-.004)){
       const terminal=result();
       return {t:h.time,roll:()=>terminal};
     }
   }
   if(!brain.activation(s)){
     if(permissive)return null;
     throw Error('No activation');
   }
   const t=h.time,restore=fork(h),state=report,random=h.random,start={...h.fixture};
   return {t,roll:(w,seconds,quick)=>{
     Object.assign(h.fixture,start);report=h.report=state;h.random=random;h.seed=seed;
     restore();brain.reset(w);return run(seconds,quick);
   }};
 };
 return {binding,h,reset,run,result,branch,brain};
}
export async function ledgeScene(o){
 const {binding,reset}=await ledgeLab(o);
 return {binding,world:reset()};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const obj=await read(process.argv[2]),o={...obj,audit:true,trace:!!process.env.TRACE,...JSON.parse(process.argv[3]||'{}')};
 const {h,reset,run}=await ledgeLab(o);
 try{reset();console.log(JSON.stringify(run(),(k,v)=>typeof v==='number'?fixed(v):v))}finally{h.dispose()}
}
