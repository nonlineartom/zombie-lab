// Pairs share the same spawn and disturbance stream. The only change
// within each pair is the initial set of traits passed to the controller.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Sim} from '../src/sim.ts';
import {Pack} from '../src/pack.ts';
import {Traits} from '../src/traits.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {varyIndividual} from '../src/individual.ts';
const [task='walk',num='12',offset='4200']=process.argv.slice(2);
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const {cast,spec,manifest}=assets;
const dt=spec.control_dt,step=dt/spec.substeps;
const rand=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const print=o=>console.log(JSON.stringify(o,(k,v)=>typeof v==='number'?+v.toFixed(6):v));
const context=(i,s)=>{
  const {id,policy}=cast[i],t=new Traits(policy.bundle,new URLSearchParams(),manifest.characters);
  t.fit(s,id);
  return t;
};
function sanity(s){
  assert.equal(s.warningCount(),0);
  for(const a of [s.data.qpos,s.data.qvel])assert.ok(a.every(Number.isFinite));
  for(const a of [s.data.qfrc_applied,s.data.xfrc_applied])assert.ok(a.every(x=>x===0));
}
const seeds=Array.from({length:+num},(_,i)=>+offset+i);
if(task==='walk'||task==='rise'){
  for(const [i,{id,xml,policy}] of cast.entries()){
    if(task==='rise'&&id==='legless')continue;
    const s=new Sim(mj,xml,spec,policy.simOptions),t=context(i,s),engine=createFastPolicy(policy);
    const fresh=Object.fromEntries(['actuator_forcerange','actuator_gainprm','actuator_biasprm'].map(k=>[k,s.model[k].slice()]));
    for(const seed of seeds)for(const vary of [false,true]){
      const random=rand(Math.imul(seed^0xf0d132,0x9e3779b1));
      for(const [k,v] of Object.entries(fresh))s.model[k].set(v);
      if(task==='rise'){
        const real=Math.random;
        try{Math.random=random;s.layDown(8,0)}finally{Math.random=real}
      }else s.reset(9,(random()-.5)*2);
      if(vary)varyIndividual(t,seed,i);else t.preset('Its own');
      t.apply(s);
      let power=0,peak=0,seconds=0,up=0,steady=0,achieved=false;
      for(let k=0;k<(task==='walk'?5:14)/dt;k++){
        s.setAction(s.stir(engine.act(s.observe(t.values.speed)),random));
        // Match train/zlab/metrics.py. Sample positive actuator work at 200 Hz
        // and average over the control interval. Do not count braking.
        let w=0;
        for(let j=0;j<spec.substeps;j++){
          s.step(0,0,spec.player.walk_force_cap);
          const {actuator_force:f,actuator_velocity:v}=s.data;
          for(let m=0;m<s.nAct;m++)w+=Math.max(0,f[m]*v[m]);
        }
        w/=spec.substeps*s.totalMass;
        power+=w*dt;peak=Math.max(peak,w);seconds+=dt;
        if(s.posture().up){up+=dt;steady+=dt}else steady=0;
        if(steady>=.5)achieved=true;
        if(achieved&&task==='rise')break;
      }
      print({task,id,seed,vary,command:t.values.speed,arm:Math.max(t.values.l_arm,t.values.r_arm),leg:Math.max(t.values.l_leg,t.values.r_leg),
        speed:s.pelvisPos()[0]/seconds,up:up/seconds,standing:s.posture().up,seconds,power:power/seconds,peak,achieved});
      sanity(s);
    }
    s.dispose();
  }
}
if(task==='yard'||task==='contact'){
  const horde=[false,true].map(vary=>new Horde(mj,assets,42,undefined,task==='contact',0,false,undefined,false,vary));
  for(const seed of seeds)for(const vary of [false,true]){
    const h=horde[+vary];
    assert.equal(h.variety,vary);
    h.reset(seed);
    let up=0,power=0;
    const ticks=16/dt;
    for(let k=0;k<ticks;k++){
      h.tick();
      for(const [i,s] of h.pack.sims.entries()){
        up+=+h.actors[i].up;power+=s.effort().power;
      }
    }
    const n=ticks*cast.length,f=h.fight?.stats();
    print({task,seed,vary,up:up/n,power:power/n,pairs:h.pairs.size,reached:h.reached.size,contacts:h.contacts,
      damage:f?.damage,hands:f?.hands,mouths:f?.mouths,latches:f?.latches});
    sanity(h.pack.sims[0]);
  }
  for(const h of horde)h.dispose();
}
// Equal-mass counterflow test. Opposing navigation targets and identical
// commands on both sides. Swap the stronger and weaker context at reset,
// without altering placements. Only the two bodies can contact each other.
if(task==='push'){
  const rigs=(process.argv[5]??'0,1,2,3,5,6,7,8,9,10').split(',').map(Number);
  for(const i of rigs){
    const {id,xml,policy}=cast[i],entry={xml,opts:policy.simOptions};
    const p=new Pack(mj,spec,[entry,entry]),{sims,model,data:d}=p,engine=createFastPolicy(policy);
    const t=sims.map(s=>context(i,s)),f6=new mj.DoubleBuffer(6);
    const nominal=t[0].values.speed;
    // Draw profiles before trial outcomes. Compare the extremes of the allowed
    // spread, holding command speed, vigour and morphology fixed.
    const profiles=Array.from({length:128},(_,n)=>{
      varyIndividual(t[0],n,i);
      return {n,sum:t[0].values.l_arm+t[0].values.r_arm+t[0].values.l_leg+t[0].values.r_leg};
    }).sort((a,b)=>a.sum-b.sum);
    const weak=profiles[0],strong=profiles.at(-1);
    const root=g=>sims[0].bodyRoot[sims[0].geomBody[g]];
    const com=j=>d.subtree_com[3*sims[j].pelvis];
    for(const seed of seeds)for(const highLeft of [true,false]){
      const random=rand(Math.imul(seed,3812015801)>>>0),x=(id==='bloated_giant'?.92:.54)+.75*random(),y=(random()-.5)*.59;
      p.reset(7,6,[{x:-x,y,yaw:(random()-.5)*.28},{x,y:-y,yaw:Math.PI+(random()-.5)*.28}]);
      const init=d.contact;
      for(let k=0;k<d.ncon;k++){
        const c=init.get(k),a=root(c.geom1),b=root(c.geom2);
        if(a&&b&&a!==b)assert.ok(c.dist>=0);
        c.delete();
      }
      init.delete();
      const side=[0,1].map(j=>{
        varyIndividual(t[j],(j===0?highLeft:!highLeft)?strong.n:weak.n,i);
        t[j].set({speed:nominal});t[j].apply(sims[j]);
        return t[j].values;
      });
      let start=null,mid=0,impulse=0,firstImpulse=0,peak=0,steps=0,left=0,right=0;
      const sign=highLeft?1:-1;
      for(let k=0;k<7/dt;k++){
        for(const [j,s] of sims.entries()){
          s.setAction(s.stir(engine.act(s.observe(nominal,j===0?8:-8,0)),random));
        }
        for(let j=0;j<spec.substeps;j++){
          p.step(0,0,spec.player.walk_force_cap);
          const cs=d.contact;
          let total=0;
          for(let n=0;n<d.ncon;n++){
            const c=cs.get(n);
            try{
              if(c.dist>0)continue;
              const a=root(c.geom1),b=root(c.geom2);
              if(a===b||!a||!b||a===sims[0].playerBody||b===sims[0].playerBody)continue;
              mj.mj_contactForce(model,d,n,f6);
              const f=f6.GetView(),m=c.frame;
              total+=(b===sims[1].pelvis?1:-1)*(m[0]*f[0]+m[3]*f[1]+m[6]*f[2]);
            }finally{c.delete()}
          }
          cs.delete();
          if(Math.abs(total)>1){
            if(start===null){start=d.time;left=com(0);right=com(1);mid=(left+right)*.5}
            peak=Math.max(peak,total);
            steps++;
          }
          impulse+=total*step;
          if(start!==null&&d.time-start<.3)firstImpulse+=total*step;
        }
        if(start!==null&&d.time-start>=.8)break;
      }
      const advance=sign*((com(0)+com(1))*.5-mid);
      print({task,id,seed,highLeft,arm:side[highLeft?0:1].r_arm,weakArm:side[highLeft?1:0].r_arm,nominal,start,advance:start===null?null:advance,impulse,firstImpulse,peak,
        strongDistance:start===null?null:highLeft?com(0)-left:right-com(1),weakDistance:start===null?null:highLeft?right-com(1):com(0)-left,
        contactDuration:steps*step,strongUp:sims[highLeft?0:1].posture().up,weakUp:sims[highLeft?1:0].posture().up});
      sanity(sims[0]);
    }
    f6.delete();p.dispose();
  }
}
