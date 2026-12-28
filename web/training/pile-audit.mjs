// Check the real 200 Hz solved loads, separately from the 50 Hz controller.
// Neither samples nor this recorder enter the policy or the world state.
import {pileLab} from './pile.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

export async function audit(cfg,seconds=8,createLab=pileLab) {
 const lab=await createLab(cfg),{h}=lab;
 try {
  const {pack}=h,{sims,mj,model,data}=pack,s=sims[0],weight=9.81*s.totalMass,dt=h.spec.control_dt/h.spec.substeps;
  const step=pack.step.bind(pack),deck=mj.mj_name2id(model,5,'deck');
  assert.equal(model.nmocap,0);
  const loads=new Map(),chains=new Map(),id=g=>h.rootIndex[s.bodyRoot[s.geomBody[g]]];
  const maxAbs=x=>x.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
  let applied=0,over=0,maxTravel=0,clear=0,both=0,maxDeck=0,last=0,streak=0,clean=null;
  let initial;
  pack.step=(vx,vy,cap)=>{
    initial??=sims.map(z=>data.qpos.slice(z.rootQ,z.rootQ+3));
    step(vx,vy,cap);
    applied=Math.max(applied,maxAbs(data.xfrc_applied),maxAbs(data.qfrc_applied.subarray(s.rootV)));
    const torque=data.actuator_force,caps=model.actuator_forcerange;
    for(let j=0;j<s.nAct;j++)over=Math.max(over,torque[j]-caps[2*j+1],caps[2*j]-torque[j]);
    sims.forEach((z,i)=>{
      if(!i)return;
      const r=z.rootQ,q=data.qpos,a=initial[i];
      maxTravel=Math.max(maxTravel,Math.hypot(q[r]-a[0],q[r+1]-a[1],q[r+2]-a[2]));
    });
    const cs=data.contact,tracks=new Map(),links=new Map();
    for(let k=0;k<data.ncon;k++) {
      const c=cs.get(k);
      try {
        if(c.dist>0)continue;
        let [a,b]=[c.geom1,c.geom2],sign=1;
        if(id(a)>0&&id(b)>0&&id(a)!==id(b)){
          mj.mj_contactForce(model,data,k,h.f6);const f=h.f6.GetView(),r=c.frame;
          const up=(r[2]*f[0]+r[5]*f[1]+r[8]*f[2])/weight;
          const pair=id(a)<id(b)?id(a)+' '+id(b):id(b)+' '+id(a);
          links.set(pair,(links.get(pair)??0)+(id(a)<id(b)?up:-up));
          continue;
        }
        if(id(a)===0){[a,b]=[b,a];sign=-1}
        if(id(b)!==0||!h.joints[s.geomBody[b]].includes('foot'))continue;
        const z=c.pos[2],base=id(a);
        if((base<=0&&(a!==deck||z<cfg.height-.02))||Math.abs(c.frame[2])<.32)continue;
        mj.mj_contactForce(model,data,k,h.f6);const f=h.f6.GetView(),r=c.frame;
        const rise=sign*(r[2]*f[0]+r[5]*f[1]+r[8]*f[2])/weight;
        if(rise<=.01)continue;
        const label=a===deck?'deck':base+' '+h.cast[base].id;
        const v=tracks.get(label)??{sum:0,z:0,feet:new Set()};
        v.sum+=rise;v.z=Math.max(v.z,z);v.feet.add(h.joints[s.geomBody[b]].slice(0,1));tracks.set(label,v);
      }finally{c.delete()}
    }
    cs.delete();
    // Record simultaneous contacts between the foot, the passive directly
    // underneath it and a second passive supporting that one. Their own
    // weight contributes to the inter-body forces.
    for(const [pair,bw] of links){
      if(Math.abs(bw)<.1)continue;
      const [a,b]=pair.split(' ').map(Number),near=bw>0?b:a,far=bw>0?a:b;
      if((tracks.get(near+' '+h.cast[near].id)?.sum??0)<.1)continue;
      const key='foot > '+near+' > '+far;
      const chain=chains.get(key)??{first:data.time,last:0,dtOver10Pct:0};
      chain.last=data.time;chain.dtOver10Pct+=dt;chains.set(key,chain);
    }
    for(const [key,v] of tracks) {
      if(v.sum<.1)continue;
      const o=loads.get(key)??{first:data.time,last:0,maxZ:0,peakBW:0,impulseNs:0,dtOver10Pct:0};
      o.last=data.time;o.maxZ=Math.max(o.maxZ,v.z);o.peakBW=Math.max(o.peakBW,v.sum);
      o.impulseNs+=v.sum*weight*dt;o.dtOver10Pct+=dt;loads.set(key,o);
    }
    // Judge success only with the hips above the top surface, in the deck
    // footprint, and a real vertical load on a foot, never on a wall.
    const q=data.qpos,t=tracks.get('deck');
    if(t&&t.sum>=.1&&q[s.rootQ]>0&&q[s.rootQ]<3.6&&Math.abs(q[s.rootQ+1])<2.3&&q[s.rootQ+2]>cfg.height+.72*s.restPelvis&&s.pelvisR()[8]>.7&&data.site_xpos[3*s.headRef+2]>cfg.height+.72*s.restHead) {
      clean??=data.time;clear+=dt;if(t.feet.size>=2)both+=dt;
      if(data.time-last>.06)streak=0;
      last=data.time;streak+=dt;maxDeck=Math.max(maxDeck,streak);
    }
  };
  const {desc,peak,passiveMax,low,fall,loaded,deckSteps,maxUpX}=lab.run(cfg,seconds);
  const warnings=s.warningCount();
  assert.equal(warnings,0);assert.equal(applied,0);assert.ok(over<1e-6);assert.equal(passiveMax,0);
  const q=data.qpos;
  return {cfg:desc,seconds,initialGap:lab.initial.worst,weightN:weight,loads:Object.fromEntries(loads),chains:Object.fromEntries(chains),
    firstUprightOverDeck:clean,loadedOnTopSeconds:clear,doubleSupportSeconds:both,longestLoadedSeconds:maxDeck,
    firstPostureDip:fall||null,firstLow:low||null,firstStrike:h.trial.strike,finalPelvis:[...q.slice(s.rootQ,s.rootQ+3)],standing:s.posture().up,
    maxUprightX:maxUpX,deckSamples50Hz:deckSteps,bodyIndices50Hz:loaded,peakWPerKg:peak,maxPassiveMotorNm:passiveMax,maxExcessNm:over,
    externalForce:applied,maxPassivePelvisTravel:maxTravel,warnings};
 }finally{h.dispose()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const cfg=JSON.parse(readFileSync(process.argv[2],'utf8')),duration=Number(process.argv[3]||8);
 for(const layout of [cfg.layout,'empty']){
  const result=await audit({...cfg,layout},duration);
  console.log(JSON.stringify(result));
 }
}
