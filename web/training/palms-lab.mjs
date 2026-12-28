// One articulated walker and a stationary finite-mass target. The bank and
// target deck are solid world boxes. The only commands are ordinary joint
// actions through Sim.stir and s.setAction. No hand attachments or extra forces.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {resources} from './evaluate.mjs';
import {snapshot} from './resume.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {Palms,PalmResponse} from './palms-policy.mjs';
import {Flank} from './palms-flank.mjs';
import {approach,selectRoute} from './palms-route.mjs';
import {terrain} from './palms-terrain.mjs';
let cache;
const unit=x=>Math.max(0,Math.min(1,x));
export async function palmsLab(options={}){
 const {id=5}=options,bank=terrain(options);
 const [mj,assets]=await(cache??=resources());
 const h=new Horde(mj,{...assets,cast:[assets.cast[id]]},0,{h:bank.h},false,0,false,undefined,false,false,{settledBodies:bank.xml});
 const binding={...h.binding(),banks:bank.banks};
 const {pack,trial}=h,{model:m,data:d,sims:[s]}=pack,{rootQ:r,rootV:v}=s;
 const palm=new Palms(s),flank=new Flank(palm),react=new PalmResponse(s),push=new PalmResponse(s,true),mass=s.totalMass,weight=mass*9.81,dt=s.dt;
 let q=d.qpos,vel=d.qvel;
 const deck=mj.mj_name2id(m,5,'deck'),floor=mj.mj_name2id(m,5,'floor');
 const terrainIds=Array.from({length:m.ngeom},(_,j)=>/^(bank_|support_)/.test(mj.mj_id2name(m,5,j)));
 const bodyPart=Array.from({length:m.ngeom},(_,j)=>{
   const body=s.geomBody[j];if(s.bodyRoot[body]!==s.pelvis)return -1;
   const name=mj.mj_id2name(m,1,body).replace(s.suffix,'');
   const part=['l_foot','r_foot','l_hand','r_hand'].indexOf(name);
   return part>=0?part:/head|pelvis|chest/.test(name)?4:/shin|knee/.test(name)?6:5;
 });
 const handSites=['l','r'].map(side=>3*mj.mj_name2id(m,6,side+'_hand_touch'+s.suffix));
 const head=s.headRef*3;
 const load={foot:new Float64Array(2),palm:new Float64Array(2)};
 const surfaces=new Int32Array(2),limb=new Float64Array(7),speed=new Float64Array(4),zSum=new Float64Array(4),touched=new Float64Array(4);
 let cfg,state,trace,record,brain,baseSpeed,detail,ground;
 const reset=(o={})=>{
   cfg={seed:11,x:bank.origin-1.5,y:0,yaw:0,speed:1.13,playerX:1.2,playerY:0,weights:[],trace:false,...o};
   h.reset(cfg.seed);
   pack.reset(cfg.playerX,cfg.playerY,[{x:cfg.x,y:cfg.y,yaw:cfg.yaw}],bank.h);
   h.traits[0].apply(s);h.sense();
   q=d.qpos;vel=d.qvel;
   s.groundZ=ground=0;
   load.palm.fill(0);load.foot.fill(0);
   palm.reset(cfg.weights);
   flank.reset(cfg.flank??[]);
   react.reset(cfg.response??[]);
   push.reset(cfg.push??[]);
   brain=cfg.policy??palm;
   if(brain!==palm)brain.reset();
   const t=h.traits[0];baseSpeed=Math.min(t.ranges.speed[1],t.values.speed*cfg.speed);
   record=!!cfg.trace;detail=!!cfg.audit;
   trace=[];
   state={motorTime:[0,0],motorLowZ:[0,0],motorLowX:[0,0],motorReturn:0,motorTravel:0,motorLift:0,motorImpulse:0,motorPlant:0,motorWork:0,motorRise:0,motorStride:0,motorX:[0,0],motorZ:[0,0],motor:0,
     minHead:2,forwardZ:0,bestHead:0,healthyX:cfg.x,healthyRise:0,healthTime:0,stride:0,active:0,activeImpulse:0,maxActiveRise:0,maxActiveX:0,activeTime:[0,0],activeX:[0,0],activeZ:[0,0],maxPlant:0,stunTime:0,
     brace:[0,0],plant:[0,0],span:[0,0],plantX:[0,0],plantZ:[0,0],knee:0,
     braced:0,plantedImpulse:0,duo:0,riseOnHand:0,goOnHand:0,pressStart:null,after:0,above:0,pressDX:0,pressDZ:0,
     hand:[0,0],held:[0,0],run:[0,0],touched:[0,0],first:null,firstGood:null,stable:0,
     any:0,paired:0,loaded:0,palmWork:0,vertical:0,displace:0,highest:0,move:0,
     palmImpulse:0,peakContact:0,loadedX:0,loadedZ:0,loadedLift:0,loadedTravel:0,slip:0,footSlip:0,deck:0,solid:0,highestFoot:0,
     progress:0,carry:0,walk:0,standing:0,bodyTime:0,fall:0,low:0,
     highRoot:0,maxX:cfg.x,maxZ:q[r+2],maxUpX:cfg.x,maxSolidX:cfg.x,
     minGap:4,minHandGap:4,peak:0,energy:0,excess:0,external:0,initial:0,
     lastGround:0,firstDeck:null,goodDeck:0,rawImpulse:0,near:0};
   if(detail){state.bouts=[];state.presses=[];state.outTime=0;state.stirTime=0;state.weightN=weight;state.maxTorso=0;state.handNow=[0,0];state.peakAltitude=0;state.deckRun=0;state.longest=0;state.plants=0;state.deckSteps=0}
   h.report=state;
   const cs=d.contact;
   for(let k=0;k<d.ncon;k++){
     const c=cs.get(k);
     if(bodyPart[c.geom1]>=0&&terrainIds[c.geom2]||bodyPart[c.geom2]>=0&&terrainIds[c.geom1])
       state.initial=Math.min(state.initial,c.dist);
     c.delete();
   }
   cs.delete();
   assert.equal(state.initial,0,'Walker must start clear of bank');
   return h;
 };
 function measure(){
   limb.fill(0);speed.fill(0);zSum.fill(0);touched.fill(0);
   let onDeck=0,total=0,alt=0;
   const contacts=d.contact,cv=d.cvel,cm=d.subtree_com;
   for(let k=0;k<d.ncon;k++){
    const c=contacts.get(k);
    try{
      if(c.dist>0)continue;
      const a=c.geom1,b=c.geom2,sign=bodyPart[b]>=0?1:bodyPart[a]>=0?-1:0;
      if(!sign)continue;
      const body=sign===1?b:a,other=sign===1?a:b;
      const bankFace=terrainIds[other];
      if(other!==deck&&other!==floor&&!bankFace)continue;
      const part=bodyPart[body],R=c.frame,p=c.pos;
      mj.mj_contactForce(m,d,k,h.f6);
      const f=h.f6.GetView(),up=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/weight;
      if(up<=.005)continue;
      if(part>=4){limb[part]+=up;continue}
      if(part>=2&&(!bankFace&&other!==deck||p[2]<.04||other===deck&&p[2]<bank.h-.018||sign*R[2]<.30))continue;
      if(part<2){
        if(sign*R[2]<.25)continue;
        total+=up;alt+=p[2]*up;
        if(other===deck&&p[0]>.003&&p[2]>bank.h-.018)onDeck+=up;
      }
      const ci=s.geomBody[body]*6,o=s.pelvis*3;
      const x=p[0]-cm[o],y=p[1]-cm[o+1],z=p[2]-cm[o+2];
      const vx=cv[ci+3]+cv[ci+1]*z-cv[ci+2]*y,vy=cv[ci+4]+cv[ci+2]*x-cv[ci]*z,vz=cv[ci+5]+cv[ci]*y-cv[ci+1]*x;
      const normal=R[0]*vx+R[1]*vy+R[2]*vz;
      const slip=Math.sqrt(Math.max(0,vx*vx+vy*vy+vz*vz-normal*normal));
      if(detail&&part>=2&&up>limb[part])surfaces[part-2]=other;
      limb[part]+=up;speed[part]+=slip*up;zSum[part]+=p[2]*up;
      if(bankFace||other===deck)touched[part]=1;
    }finally{c.delete()}
   }
   contacts.delete();
   const x=q[r],y=q[r+1],z=q[r+2],sched=state,site=d.site_xpos;
   const feet=limb[0]+limb[1],hands=limb[2]+limb[3];
   for(let side=0;side<2;side++){
      load.foot[side]+=Math.min(3,limb[side])*.25;
      load.palm[side]+=Math.min(2,limb[side+2])*.25;
   }
   // Update the local ground estimate only under sole load. Legacy clips
   // retain Horde's floor/deck observation; new training can choose "soles".
   if(total>.1)state.lastGround=alt/total;
   const local=bank.probe(x,y),headZ=site[head+2]-bank.probe(site[head],site[head+1]);
   const clearance=Math.min(z-local,z-ground+.11)/s.restPelvis;
   const R=s.pelvisR(),standing=s.posture().up;
   const fit=x>bank.origin-1.05&&Math.abs(y)<bank.width*.49&&z>local+.20*s.restPelvis&&R[8]>.12&&headZ>.13;
   const firm=fit&&feet>.12&&limb[4]<.14&&clearance>.295&&headZ>.19&&state.low<.04;
   const progress=Math.max(0,Math.min(-bank.origin,x-bank.origin));
   sched.maxX=Math.max(sched.maxX,x);sched.maxZ=Math.max(sched.maxZ,z);
   if(standing){sched.standing+=dt;sched.maxUpX=Math.max(sched.maxUpX,x)}
   if(headZ<.24*s.restHead||clearance<.17||R[8]<.08){sched.low+=dt;if(!sched.fall)sched.fall=d.time}
   if(limb[4]>.14)sched.bodyTime+=dt;
   if(onDeck>.15&&x>=.025&&z>bank.h+.72*s.restPelvis&&standing&&Math.abs(y)<2.28){
      sched.deck+=dt;
      if(!sched.firstDeck){
        sched.firstDeck=d.time;
        sched.beforeDeck={plant:sched.motorPlant,seconds:sched.motor,impulse:sched.motorImpulse,
          work:sched.motorWork,stride:sched.motorStride,rise:sched.motorRise,recovery:sched.motorReturn,travel:sched.motorTravel,lift:sched.motorLift};
      }
      if(sched.firstGood)sched.goodDeck+=dt;
      if(detail){sched.deckSteps++;sched.longest=Math.max(sched.longest,++sched.deckRun)}
   }else if(detail)sched.deckRun=0;
   if(firm){
      sched.solid+=dt;
      sched.progress=Math.max(sched.progress,progress);
      sched.maxSolidX=Math.max(sched.maxSolidX,x);
      sched.highRoot=Math.max(sched.highRoot,z-s.restPelvis);
      if(standing)sched.walk=Math.max(sched.walk,progress);
      if(feet>.15){
        const height=(zSum[0]+zSum[1])/feet;
        sched.highestFoot=Math.max(sched.highestFoot,height);
        if(x>bank.origin-.35)sched.footSlip+=dt*(speed[0]+speed[1]);
      }
      if(sched.firstGood){
        const a=sched.firstGood;
        sched.displace=Math.max(sched.displace,x-a.x);
        sched.vertical=Math.max(sched.vertical,z-a.z);
        sched.carry=Math.max(sched.carry,Math.min(x-a.x,(z-a.z)*2.5));
      }
   }
   // Keep the stricter upright-approach metric above and separately count
   // planted palms in a crouch. Require concurrent support under a knee or
   // foot, a clear head and pelvis, and no significant vertical trunk load.
   const braced=feet+limb[6]>.12&&limb[4]<.10&&headZ>.12&&clearance>.18&&R[8]>.08;
   if(limb[6]>.10)sched.knee+=dt;
   let good=false,planted=false,active=false,motor=false;
   if(hands>.065){
     sched.any+=dt;sched.rawImpulse+=hands*weight*dt;
     sched.peakContact=Math.max(sched.peakContact,hands);
     sched.first??={t:d.time,x,y,z};
   }
   for(let i=0;i<2;i++){
     const u=limb[i+2],contact=u>.06,slip=contact?speed[2+i]/u:0;
     const height=contact?zSum[i+2]/u:0;
     if(detail)sched.handNow[i]=0;
     if(contact)sched.touched[i]+=dt;
     // Distinguish the passive slack arm of the original character from an
     // arm applying motor torque under load. These are read-only diagnostics.
     const ready=contact&&braced&&slip<.48&&u<3.5&&height>.035&&s.out<=0;
     let torque=0,work=0;
     if(ready){
        const map=palm.sides[i].map,forces=d.actuator_force,rates=d.actuator_velocity;
        for(let k=6;k<map.length;k++)if(map[k]>=0){
           const j=s.firstMotor+map[k];
           torque+=Math.abs(forces[j]);
           work+=Math.max(0,forces[j]*rates[j]);
        }
     }
     if(torque>1){
       motor=true;sched.motorImpulse+=u*weight*dt;sched.motorWork+=work*dt;
       if(!sched.motorTime[i]||z<sched.motorLowZ[i]){sched.motorLowX[i]=x;sched.motorLowZ[i]=z}
       sched.motorReturn=Math.max(sched.motorReturn,Math.min(x-sched.motorLowX[i],2*(z-sched.motorLowZ[i])));
       if(!sched.motorTime[i]){sched.motorX[i]=x;sched.motorZ[i]=z}
       sched.motorTime[i]+=dt;
       sched.motorPlant=Math.max(sched.motorPlant,sched.motorTime[i]);
       sched.motorRise=Math.max(sched.motorRise,z-sched.motorZ[i]);
       sched.motorStride=Math.max(sched.motorStride,Math.min(x-sched.motorX[i],2*(z-sched.motorZ[i])));
     }else sched.motorTime[i]=0;
     if(ready){
        active=true;sched.activeImpulse+=u*weight*dt;
        if(!sched.activeTime[i]){sched.activeX[i]=x;sched.activeZ[i]=z}
        sched.activeTime[i]+=dt;
        sched.maxPlant=Math.max(sched.maxPlant,sched.activeTime[i]);
        sched.stride=Math.max(sched.stride,Math.min(x-sched.activeX[i],2*(z-sched.activeZ[i])));
        sched.maxActiveRise=Math.max(sched.maxActiveRise,z-sched.activeZ[i]);
        sched.maxActiveX=Math.max(sched.maxActiveX,x-sched.activeX[i]);
     }else sched.activeTime[i]=0;
     if(contact&&braced&&slip<.48&&u<3.5&&height>.035){
       planted=true;
       sched.pressStart??={t:d.time,x,y,z};
       sched.plantedImpulse+=u*weight*dt;sched.brace[i]+=dt;
       if(!sched.plant[i]){
          sched.plantX[i]=x;sched.plantZ[i]=z;
          if(detail)sched.presses.push({side:i,geom:mj.mj_id2name(m,5,surfaces[i]),start:d.time-dt,x,y,z,verticalNs:0,peakN:0,slipM:0,footNs:0,kneeNs:0,peakHeight:0,maxDz:0,maxDx:0});
       }
       sched.plant[i]+=dt;
       sched.span[i]=Math.max(sched.span[i],sched.plant[i]);
       sched.riseOnHand=Math.max(sched.riseOnHand,z-sched.plantZ[i]);
       sched.goOnHand=Math.max(sched.goOnHand,x-sched.plantX[i]);
       if(detail){
          sched.handNow[i]=u;
          sched.peakAltitude=Math.max(sched.peakAltitude,height);
          if(sched.plant[i]===5*dt)sched.plants++;
          const b=sched.presses.findLast(p=>p.side===i);
          b.end=d.time;b.dx=x-b.x;b.dz=z-b.z;b.verticalNs+=u*dt*weight;
          b.maxDx=Math.max(b.maxDx,b.dx);b.maxDz=Math.max(b.maxDz,b.dz);
          b.footNs+=feet*dt*weight;b.kneeNs+=limb[6]*dt*weight;
          b.peakN=Math.max(b.peakN,u*weight);b.slipM+=dt*slip;b.peakHeight=Math.max(b.peakHeight,height);
       }
     }else sched.plant[i]=0;
     if(contact&&firm&&height>state.lastGround-.08){
       sched.hand[i]+=dt;
       sched.slip+=slip*dt;
       if(slip<.48&&u<3.5){
         good=true;
         sched.stable+=Math.min(u,.56)*dt;
         if(detail){
            let bout;
            if(!sched.run[i]){
              bout={side:i,geom:mj.mj_id2name(m,5,surfaces[i]),start:d.time-dt,x,y,z,verticalNs:0,peakN:0,slipM:0,footNs:0,peakHeight:0};
              sched.bouts.push(bout);
            }else bout=sched.bouts.findLast(b=>b.side===i);
            bout.end=d.time;bout.dx=x-bout.x;bout.dz=z-bout.z;bout.verticalNs+=u*dt*weight;
            bout.footNs+=feet*dt*weight;bout.peakN=Math.max(bout.peakN,u*weight);bout.slipM+=dt*slip;
            bout.peakHeight=Math.max(bout.peakHeight,height);
         }
         sched.run[i]+=dt;
         sched.held[i]=Math.max(sched.held[i],sched.run[i]);
         sched.highest=Math.max(sched.highest,height);
         sched.palmImpulse+=u*weight*dt;
         sched.firstGood??={t:d.time,x,y,z,side:i,height,vx:vel[v],vz:vel[v+2]};
       }else sched.run[i]=0;
     }else sched.run[i]=0;
   }
   if(active)sched.active+=dt;
   if(motor){
      sched.motor+=dt;
      sched.motorTravel+=vel[v]*dt;sched.motorLift+=vel[v+2]*dt;
   }
   if(s.out>0)sched.stunTime+=dt;
   if(planted){
      sched.braced+=dt;
      if(sched.plant[0]&&sched.plant[1])sched.duo+=dt;
      sched.pressDX+=dt*vel[v];sched.pressDZ+=dt*vel[v+2];
   }
   if(sched.pressStart&&braced&&standing){
      sched.after=Math.max(sched.after,x-sched.pressStart.x);
      sched.above=Math.max(sched.above,z-sched.pressStart.z);
   }
   if(good){
      sched.loaded+=dt;
      sched.loadedX+=dt*vel[v];sched.loadedZ+=dt*vel[v+2];
      sched.loadedLift=Math.max(sched.loadedLift,z-sched.firstGood.z);
      sched.loadedTravel=Math.max(sched.loadedTravel,x-sched.firstGood.x);
      if(sched.run[0]&&sched.run[1])sched.paired+=dt;
      sched.palmWork+=dt*Math.min(.6,hands)*Math.max(-1,Math.min(1,vel[v+2]));
      sched.move+=dt*unit(vel[v]*1.6)*unit(.3+vel[v+2]*1.8);
   }
   if(firm&&x>bank.origin-1.10){
      for(const j of handSites)if(j>=0){
        const gap=site[j+2]-bank.probe(site[j],site[j+1]);
        sched.minGap=Math.min(sched.minGap,gap);
        if(site[j]>bank.origin&&site[j]<.15){
          sched.minHandGap=Math.min(sched.minHandGap,gap);
          sched.near+=dt*unit(1-gap/.52);
        }
      }
   }
   if(detail){
     state.maxTorso=Math.max(state.maxTorso,limb[4]);
     for(let i=0;i<s.nAct;i++){
       const j=s.firstMotor+i;
       sched.excess=Math.max(sched.excess,d.actuator_force[j]-m.actuator_forcerange[2*j+1],m.actuator_forcerange[2*j]-d.actuator_force[j]);
     }
     for(const force of d.qfrc_applied)sched.external=Math.max(sched.external,Math.abs(force));
     for(const force of d.xfrc_applied)sched.external=Math.max(sched.external,Math.abs(force));
   }
 }
 h.tick=()=>{
   if(cfg.route&&state.pick===undefined&&flank.sense(bank.probe)){
      const h=approach(s,palm,bank.probe,load);
      state.pick=selectRoute(cfg.route,h);
      flank.reset(cfg.route.layers[state.pick]);
   }
   const action=h.engines[0].act(s.observe(baseSpeed));
   const before=cfg.omitArms?action.slice():null;
   const gait=brain.modulate(action,bank.probe,load);
   const control=cfg.response?react.modulate(gait,bank.probe,load):gait;
   if(cfg.push)push.modulate(control,bank.probe,load,cfg.elevated);
   if(cfg.flank||cfg.route)flank.modulate(control,bank.probe,load);
   if(before)for(const side of palm.sides)for(let k=6;k<side.map.length;k++){
      const j=side.map[k];if(j>=0)control[j]=before[j];
   }
   s.setAction(s.stir(control,h.random));
   let effort=0;
   load.foot.fill(0);load.palm.fill(0);
   for(let k=0;k<h.spec.substeps;k++){
     pack.step(0,0,h.spec.player.walk_force_cap);
     trial.watchTouch(h.f6);
     if(!q.byteLength){q=d.qpos;vel=d.qvel}
     const force=d.actuator_force,rate=d.actuator_velocity;
     for(let j=0;j<s.nAct;j++){
       const a=s.firstMotor+j;effort+=Math.max(0,force[a]*rate[a]);
     }
     measure();
   }
   ground+=.55*(state.lastGround-ground);s.groundZ=ground;
   const watt=effort/(mass*h.spec.substeps);
   const standingHead=(d.site_xpos[head+2]-ground)/s.restHead;
   state.minHead=Math.min(state.minHead,standingHead);
   if(!state.stunTime){
     state.healthyX=Math.max(state.healthyX,q[r]);
     if(state.pressStart){
       state.forwardZ=Math.max(state.forwardZ,q[r+2]+.3*q[r]);
       state.bestHead=Math.max(state.bestHead,standingHead+.44*q[r]);
     }
     state.healthTime+=h.spec.control_dt;
     if(state.pressStart)state.healthyRise=Math.max(state.healthyRise,q[r+2]-state.pressStart.z);
   }
   state.peak=Math.max(state.peak,watt);state.energy+=watt*h.spec.control_dt;
   h.ticks++;h.sense();
   if(cfg.reference==='soles'){
     s.groundZ=ground;
     h.actors[0].up=s.posture().up;
   }
   h.contactsNow();
   if(detail){state.outTime+=+(s.out>0)*h.spec.control_dt;state.stirTime+=+s.stirring*h.spec.control_dt}
   if(record)trace.push([d.time,q[r],q[r+1],q[r+2],ground,...load.foot,...load.palm,s.pelvisR()[8],+s.posture().up,watt,state.deck,state.loaded,state.stable,state.carry,state.braced,state.riseOnHand,s.out,+s.stirring]);
 };
 // Offline branch at the first relevant sensor reading. A candidate cannot
 // act before that reading. No saved state is ever deployed.
 function branch(o,seconds){
   const edge=o.branch==='flank';
   if(o.elevated||o.trace||o.audit||o.policy||edge&&o.route)throw Error('Incompatible fork');
   reset(edge?{...o,flank:undefined}:{...o,push:undefined});
   while(h.ticks<Math.round(seconds*50)&&!(edge?flank.sense(bank.probe):load.palm[0]+load.palm[1]>0))h.tick();
   if(o.cue)state.cue=approach(s,palm,bank.probe,load);
   const restore=snapshot(h),report=structuredClone(state),savedGround=ground;
   const foot=load.foot.slice(),hands=load.palm.slice(),ctx=s.ctx.slice(),config={...cfg};
   const layers=[palm,react.reflex,push.reflex,flank],quiet=flank.quiet,responses=layers.map(l=>l.sides.map(x=>x.out.slice()));
   const pressure=react.trace,strong=push.trace,flankWeights=flank.weights;
   return (candidate,quick=false)=>{
      if(!edge&&candidate&&!(candidate[candidate.length-1]>=0))throw Error('Invalid pressure threshold');
      restore();s.ctx.set(ctx);cfg=edge?{...config,flank:candidate}:{...config,push:candidate};
      q=d.qpos;vel=d.qvel;
      ground=savedGround;load.foot.set(foot);load.palm.set(hands);
      state=h.report=structuredClone(report);
      for(const [j,l] of layers.entries())for(let i=0;i<2;i++)l.sides[i].out.set(responses[j][i]);
      react.trace=pressure;
      if(edge){push.trace=strong;flank.reset(candidate??[])}
      else{push.reset(candidate??[]);flank.weights=flankWeights;flank.quiet=quiet}
      return finish(seconds,quick);
   };
 }
 function run(o={},seconds=6.2,quick=false){
   reset(o);
   return finish(seconds,quick);
 }
 function finish(seconds,quick){
   let lost=0;
   for(let i=h.ticks;i<Math.round(seconds*50);i++){
      h.tick();
      const z=q[r+2]-bank.probe(q[r],q[r+1]);
      lost=z<.21*s.restPelvis||s.pelvisR()[8]<.10?lost+1:0;
      if(quick&&(lost>16||state.deck>.75&&trial.strike))break;
   }
   q=d.qpos;
   if(s.warningCount()||!q.every(Number.isFinite))throw Error('Unstable simulation');
   if(state.external>0||state.excess>1e-6)throw Error('Actuator or external force violation');
   const {x,y,yaw,speed,seed,playerX,playerY}=cfg;
   const out={start:{x,y,yaw,speed,seed,playerX,playerY},height:bank.h,origin:bank.origin,...state,
     end:[q[r],q[r+1],q[r+2]],upright:s.posture().up,hit:trial.strike,time:d.time};
   if(record)out.trace=trace;
   return out;
 }
 return {h,bank,reset,run,branch,binding,dispose:()=>h.dispose()};
}
export async function palmsScene(cfg){
 const {binding,reset}=await palmsLab(cfg);
 return {binding,world:reset(cfg)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const arg=process.argv[2]??'{}',options=arg.startsWith('{')?JSON.parse(arg):JSON.parse(await readFile(arg,'utf8'));
 const {run,dispose}=await palmsLab(options);
 try{console.log(JSON.stringify(run(options,options.seconds),(_,v)=>typeof v==='number'?+v.toFixed(6):v))}finally{dispose()}
}
