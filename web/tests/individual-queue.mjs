// Two pursuers, one common target. Only the trailer's limb-strength profile
// changes between paired runs. No trajectory, pose or push is imposed.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {Pack} from '../src/pack.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {varyIndividual} from '../src/individual.ts';
const [n='20',first='7701']=process.argv.slice(2);
const [mj,{cast,spec,manifest}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const dt=spec.control_dt,step=dt/spec.substeps;
const rand=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(const rear of [1,5,6])for(const front of [0,2,3]){
  const pair=[cast[rear],cast[front]];
  const p=new Pack(mj,spec,pair.map(a=>({xml:a.xml,opts:a.policy.simOptions})));
  const {sims,model,data}=p,engines=pair.map(a=>createFastPolicy(a.policy)),f6=new mj.DoubleBuffer(6);
  const root=g=>sims[0].bodyRoot[sims[0].geomBody[g]];
  const com=(j,k=0)=>data.subtree_com[3*sims[j].pelvis+k];
  const traits=pair.map((a,i)=>{
    const t=new Traits(a.policy.bundle,new URLSearchParams(),manifest.characters);
    t.fit(sims[i],a.id);
    return t;
  });
  const nominal=traits[0].values.speed;
  const profiles=Array.from({length:128},(_,k)=>{
    const t=traits[0];
    varyIndividual(t,k,rear);
    return {k,sum:t.values.l_arm+t.values.r_arm+t.values.l_leg+t.values.r_leg};
  }).sort((a,b)=>a.sum-b.sum);
  for(let seed=+first;seed<+first+(+n);seed++)for(const strong of [false,true]){
    const random=rand(Math.imul(seed,3812015801)>>>0);
    p.reset(7,0,[{x:-.94-.43*random(),y:.36*(random()-.5),yaw:.24*(random()-.5)},{x:0,y:0,yaw:.24*(random()-.5)}]);
    const initial=data.contact;
    for(let k=0;k<data.ncon;k++){
      const c=initial.get(k),a=root(c.geom1),b=root(c.geom2);
      if(a&&b&&a!==b)assert.ok(c.dist>=0);
      c.delete();
    }
    initial.delete();
    varyIndividual(traits[0],(strong?profiles.at(-1):profiles[0]).k,rear);
    traits[0].set({speed:nominal});traits.forEach((t,i)=>t.apply(sims[i]));
    let impact=null,left=0,right=0,leaderY=0,impulse=0,lateral=0,pass=false,steps=0,peak=0;
    for(let k=0;k<7/dt;k++){
      for(const [i,s] of sims.entries())s.setAction(s.stir(engines[i].act(s.observe(traits[i].values.speed)),random));
      for(let j=0;j<spec.substeps;j++){
        p.step(0,0,spec.player.walk_force_cap);
        const cs=data.contact;let fx=0,fy=0;
        for(let l=0;l<data.ncon;l++){
          const c=cs.get(l);
          try{
            if(c.dist>0)continue;
            const a=root(c.geom1),b=root(c.geom2);
            if(!a||!b||a===b||a===sims[0].playerBody||b===sims[0].playerBody)continue;
            mj.mj_contactForce(model,data,l,f6);
            const f=f6.GetView(),m=c.frame,sign=b===sims[1].pelvis?1:-1;
            fx+=sign*(m[0]*f[0]+m[3]*f[1]+m[6]*f[2]);
            fy+=sign*(m[1]*f[0]+m[4]*f[1]+m[7]*f[2]);
          }finally{c.delete()}
        }
        cs.delete();
        if(Math.hypot(fx,fy)>1){
          if(impact===null){impact=data.time;left=com(0);right=com(1);leaderY=com(1,1)}
          steps++;peak=Math.max(peak,fx);
        }
        impulse+=fx*step;lateral+=fy*step;
      }
      if(impact!==null&&com(0)>com(1)+.15&&sims[0].posture().up)pass=true;
      if(impact!==null&&data.time-impact>=1.2)break;
    }
    assert.equal(sims[0].warningCount(),0);
    assert.ok(data.xfrc_applied.every(x=>x===0)&&data.qfrc_applied.every(x=>x===0));
    assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
    console.log(JSON.stringify({seed,strong,rear:pair[0].id,front:pair[1].id,nominal,impact,peak,impulse,lateral,pass,contactTime:steps*step,
      rearTravel:impact===null?null:com(0)-left,frontTravel:impact===null?null:com(1)-right,frontSide:impact===null?null:com(1,1)-leaderY,
      frontUp:sims[1].posture().up,rearUp:sims[0].posture().up},(k,v)=>typeof v==='number'?+v.toFixed(6):v));
  }
  f6.delete();p.dispose();
}
