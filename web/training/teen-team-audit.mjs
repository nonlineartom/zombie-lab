// An independent 200 Hz replay of the selected active horde. Resolve load
// on each sole and on each supporting actor, including time on both feet.
import {resources} from './evaluate.mjs';
import {ActiveClimb} from '../src/activeClimb.ts';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const [name='traverse-5']=process.argv.slice(2);
const from=async f=>JSON.parse(await readFile(new URL(f+'.json',import.meta.url)));
const root=new URL('../../evidence/reach/',import.meta.url);
const {cfg,weights}=await from(new URL(name,root));
const {gate,range,sensor}=cfg,fixture={...cfg,layers:[...(cfg.pre??[]),{gate,range,sensor,weights}]};
const [mj,assets]=await resources(),walk=(await from('../public/platform')).weights,pressure=(await from('../public/'+cfg.base)).weights;
const dt=.005,rows=[];
for(const original of [false,true]){
  const h=new ActiveClimb(mj,assets,fixture,original,walk,pressure);
  const {pack}=h,{model:m,data:d,sims}=pack,actor=5,s=sims[actor];
  const weight=s.totalMass*9.81;
  const owner=Array.from({length:m.ngeom},(_,g)=>sims.findIndex(t=>t.pelvis===s.bodyRoot[s.geomBody[g]]));
  const names=owner.map((_,i)=>mj.mj_id2name(m,1,s.geomBody[i]).replace(s.suffix,''));
  const info={name,original,seed:cfg.seed,id:h.cast[actor].id,bodyWeight:weight,loads:{},forceSamples:0,
    seconds:0,continuous:0,both:0,shared:0,split:0,parts:{},peak:-1,hit:0,impulse:0,handLift:null,active:new Set(),warning:0,excess:0,external:0};
  assert.equal(info.id,'hoodie_teen');assert.equal(sims.length,11);
  let current=0,peak=-1,prev=0,total=0;
  const prior=pack.step.bind(pack),intervals=[];
  const marks=Array.from({length:11},()=>({time:0,left:0,right:0,both:0,impulse:0,longest:0,together:0,run:0,dual:0,highest:0,relative:0}));
  try{
    h.reset(cfg.seed);
    pack.step=(...args)=>{
      prior(...args);
      total++;
      const contacts=d.contact,bw=s.totalMass*9.81;
      const force=Array.from({length:11},()=>[0,0]);
      let hand=0,part=null,floor=0;
      for(let k=0;k<d.ncon;k++){
        const c=contacts.get(k);
        try{
          if(c.dist>0)continue;
          const a=owner[c.geom1]===actor?c.geom1:owner[c.geom2]===actor?c.geom2:-1;
          if(a<0)continue;
          const b=c.geom1===a?c.geom2:c.geom1,sign=c.geom1===a?-1:1,j=owner[b];
          if(j===actor)continue;
          const limb=names[a];
          if(!limb.endsWith('_foot')&&!limb.endsWith('_hand'))continue;
          mj.mj_contactForce(m,d,k,h.f6);
          const F=h.f6.GetView(),R=c.frame;
          if(s.geomBody[b]===s.playerBody&&limb.endsWith('_hand')){
            if(F[0]>.001){hand+=F[0];part=limb}
            continue;
          }
          if(!limb.endsWith('_foot')||R[2]*sign<.32)continue;
          const rise=(F[0]*R[2]+F[1]*R[5]+F[2]*R[8])*sign/bw;
          if(rise<=.005)continue;
          if(j<0){floor+=rise;continue}
          if(c.pos[2]>=.07){
            force[j][limb.startsWith('l')?0:1]+=rise;
            const key=limb+' / '+names[b];
            const stats=info.parts[key]??={impulse:0,first:d.time};
            stats.impulse+=rise*dt*weight;stats.last=d.time;
          }
        }finally{c.delete()}
      }
      contacts.delete();
      assert.ok(d.xfrc_applied.every(x=>x===0)&&d.qfrc_applied.every(x=>x===0));
      const caps=m.actuator_forcerange,tau=d.actuator_force;
      for(let k=0;k<m.nu-2;k++)info.excess=Math.max(info.excess,tau[k]-caps[2*k+1],caps[2*k]-tau[k]);
      for(let j=0;j<sims.length;j++)if(Math.abs(tau[sims[j].firstMotor])>.001)info.active.add(j);
      const hips=d.qpos[s.rootQ+2]-s.restPelvis;
      if(s.out>0||hips<-.45||s.pelvisR()[8]<.28){current=0;for(const b of marks)b.dual=b.run=0;return}
      let load=0;
      for(let j=0;j<sims.length;j++){
        const [left,right]=force[j],v=left+right,b=marks[j];load+=v;
        if(v<=.1){b.dual=b.run=0;continue}
        b.time+=dt;b.run+=dt;b.longest=Math.max(b.longest,b.run);
        b.impulse+=v*dt*weight;b.highest=Math.max(hips,b.highest);
        if(left>.05)b.left+=dt;
        if(right>.05)b.right+=dt;
        if(left>.05&&right>.05){
          b.both+=dt;b.dual+=dt;b.together=Math.max(b.together,b.dual);
        }else b.dual=0;
        if(!b.start)b.start={x:d.qpos[s.rootQ],y:d.qpos[s.rootQ+1],otherX:d.qpos[sims[j].rootQ],otherY:d.qpos[sims[j].rootQ+1],t:d.time};
        b.relative=Math.max(b.relative,d.qpos[s.rootQ]-b.start.x-d.qpos[sims[j].rootQ]+b.start.otherX);
        if(!current||hips>peak){
          peak=Math.max(peak,hips);
          if(hips>=peak)info.top={t:d.time,j,left,right,floor,hips};
        }
      }
      if(load>.1){
        if(current===0){intervals.push({t:d.time,steps:0,impulse:0,maxLift:-1,shared:0,split:0,other:{}});prev=intervals.at(-1)}
        const loaded=force.map(([l,r],i)=>({l,r,i})).filter(c=>c.l+c.r>.10);
        if(loaded.length>1){
          info.shared+=dt;prev.shared+=dt;
          if(loaded.some(a=>a.l>.05&&loaded.some(b=>a.i!==b.i&&b.r>.05))){
            info.split+=dt;prev.split+=dt;
          }
        }
        for(const {i,l,r} of loaded){
          const j=sims[i].rootQ,id=h.cast[i].id,x=d.qpos[j],y=d.qpos[j+1];
          const b=prev.other[id]??={t:d.time,x,y,maxDrift:0,impulse:0,seconds:0};
          b.maxDrift=Math.max(b.maxDrift,Math.hypot(x-b.x,y-b.y));
          b.impulse+=(l+r)*dt*weight;b.seconds+=dt;b.last=d.time;
        }
        current+=dt;info.seconds+=dt;info.continuous=Math.max(info.continuous,current);
        prev.steps++;prev.impulse+=load*weight*dt;prev.maxLift=Math.max(prev.maxLift,hips);
        info.peak=Math.max(info.peak,hips);info.forceSamples++;
        if(force.some(([l,r])=>l>.05&&r>.05))info.both+=dt;
      }else current=0;
      if(hand&&load>.13&&hips>.075&&s.pelvisR()[8]>.60&&d.xpos[s.playerBody*3+2]+.15>=cfg.height+.12){
        info.hit+=dt;info.impulse+=dt*hand;
        info.handLift??={t:d.time,load,hand,part,hips,floor};
      }
    };
    for(let t=0;t<400;t++)h.tick();
    for(const s of sims)info.warning+=s.warningCount();
    assert.ok(total===1600&&info.warning===0&&info.excess<1e-6&&info.active.size===11);
    info.active=[...info.active];info.total=total;
    for(let j=0;j<11;j++)if(marks[j].time>0){delete marks[j].run;delete marks[j].dual;info.loads[h.cast[j].id]=marks[j]}
    info.intervals=intervals;info.strike=h.trial.strike;
    assert.equal(info.continuous,h.frame().ascent.peak);
    assert.equal(Math.max(0,info.peak),h.frame().ascent.best);
    rows.push(info);
    const p=info.loads.legless;
    console.log(original?'before':'trained',info.continuous,info.hit,info.top,'crawler load left right both',p?.left,p?.right,p?.both,'longest',p?.longest);
  }finally{h.dispose()}
}
await writeFile(new URL(name+'-soles.json',root),JSON.stringify(rows));
