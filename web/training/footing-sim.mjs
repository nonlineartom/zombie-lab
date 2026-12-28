import {fork} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {Pack} from '../src/pack.ts';
import {Footing} from '../src/footing.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {Traits,SpeedRequest} from '../src/traits.ts';

export function random(seed){
  let v=seed>>>0;
  return ()=>{v=(v+0x6D2B79F5)|0;let a=Math.imul(v^(v>>>15),v|1);a^=a+Math.imul(a^(a>>>7),a|61);return ((a^(a>>>14))>>>0)/4294967296};
}
export async function lab(){
  const [mj,{cast,manifest,spec}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
  const cache=new Map();
  function world(who){
    if(cache.has(who))return cache.get(who);
    const members=[cast[who],cast[4]];
    const pack=new Pack(mj,spec,members.map(z=>({xml:z.xml,opts:z.policy.simOptions})));
    const ts=members.map(({id,policy},i)=>{const t=new Traits(policy.bundle,new URLSearchParams(),manifest.characters);t.fit(pack.sims[i],id);return t});
    const engines=members.map(z=>createFastPolicy(z.policy));
    const names=Array.from({length:pack.model.nbody},(_,b)=>mj.mj_id2name(pack.model,1,b)??'');
    const obj={pack,engines,ts,names,brain:new Footing(pack),f6:new mj.DoubleBuffer(6)};
    cache.set(who,obj);return obj;
  }
  function run({who,seed,weights,seconds=3.5,real=false,trace=false,record}){
    const {pack,engines,ts,brain,names,f6}=world(who);
    const [w,b]=pack.sims,d=pack.data,m=pack.model;
    const rnd=random(seed),r=()=>rnd()*2-1;
    const dist=1.12+.28*r(),offset=(real?.32:.145)*r(),ay=.35*r(),by=(real?1.48:.7)*r();
    pack.reset(4,ay,[{x:-dist,y:offset,yaw:.19*r()-offset*.4},{x:0,y:0,yaw:by}]);
    ts.forEach((t,i)=>t.apply(pack.sims[i]));
    const urges=ts.map(()=>new SpeedRequest(rnd));
    brain.reset(weights);
    let first=null,peak=0,impulse=0,samples=0,support=0,best=2,advance=0,across=false,touched=false;
    let load=0,power=0,meanPower=0,maxH=-1,minH=10,okay=0,finish=0,last=0,verified=0,steady=0,coast=0;
    let centered=0,carries=0,settled=0,rise=0,high=0,past=0;
    let lift=0,maxPelvis=0,safeTravel=0,crossImpulse=0,touching=0,post=-1,landing=0,fallen=false,after=0;
    const frames=[],h0=m.qpos0[w.rootQ+2],vy=r()*.28;
    const ticks=Math.round(seconds*50),run=real?1:.80+.32*r();
    for(let k=0;k<ticks;k++){
      pack.sims.forEach((s,i)=>{
        const t=ts[i].values;
        const speed=real?urges[i].next(t.speed,t.lurch,.02):i===0?run:t.speed;
        const raw=engines[i].act(s.observe(speed));
        s.setAction(s.stir(brain.modulate(i,raw),rnd));
      });
      for(let j=0;j<spec.substeps;j++)pack.step(0,vy,spec.player.walk_force_cap);
      const [x,y,z]=w.pelvisPos(),[bx,by,bz]=b.pelvisPos(),up=w.posture().up;
      const t=d.time,rate=w.effort().power;
      meanPower+=rate;power=Math.max(power,rate);maxH=Math.max(z,maxH);minH=Math.min(z,minH);
      if(verified&&!up)fallen=true;
      if(verified&&!fallen)after+=.02;
      if(verified&&up)steady+=.02;
      if(verified&&x>bx+.36&&up)coast+=.02;
      if(up){okay++;safeTravel=Math.max(safeTravel,x+dist)}
      const contacts=d.contact;let core=0,total=0,foothold=0,higher=0,flight=true,grounded=false;
      for(let j=0;j<d.ncon;j++){
        const c=contacts.get(j);
        const c1=w.geomBody[c.geom1],c2=w.geomBody[c.geom2],i1=w.bodyRoot[c1],i2=w.bodyRoot[c2];
        if(i1===w.pelvis&&i2===0||i2===w.pelvis&&i1===0){
          flight=false;
          if(verified&&!fallen&&/foot/.test(names[i1===w.pelvis?c1:c2])&&c.dist<=0){
            mj.mj_contactForce(m,d,j,f6);
            if(f6.GetView()[0]>.13*w.totalMass*9.81)grounded=true;
          }
        }
        if(i1===w.pelvis&&i2===b.pelvis||i2===w.pelvis&&i1===b.pelvis){
          touched=true;
          const f=c.frame,normal=f[2],sign=i1===w.pelvis?-1:1;
          const above=names[sign===1?c2:c1],below=names[sign===1?c1:c2];
          if(sign*normal>.42&&c.pos[2]>.13&&/foot|shin|thigh|pelvis|chest|hand|forearm/.test(above)&&/pelvis|chest|thigh|head|upper_arm/.test(below)){
            mj.mj_contactForce(m,d,j,f6);const v=f6.GetView();
            const share=sign*(f[2]*v[0]+f[5]*v[1]+f[8]*v[2])/(w.totalMass*9.81);
            total+=share;
            if(/foot|shin/.test(above)&&/pelvis|chest/.test(below)){
              core+=share;
              if(/foot/.test(above)){foothold+=share; higher=Math.max(higher,c.pos[2])}
            }
          }
        }
        c.delete();
      }
      contacts.delete();
      if(grounded)landing+=.02;
      best=Math.min(best,Math.hypot(x-bx,y-by));
      if(total>=.13){
        load+=.02;
        if(first===null){first=x;post=x-bx}
        last=t;
        if(core>=.13){peak=Math.max(peak,core);impulse+=core*.02;samples++;if(up)crossImpulse+=core*.02}
        if(foothold>.18&&up){lift=Math.max(lift,higher);maxPelvis=Math.max(maxPelvis,z-h0);support+=.02}
      }
      if(first!==null&&post<-.12&&t-last<.8){
        if(Math.abs(x-bx)<.08&&Math.abs(y-by)<.25)across=true;
        if(up&&samples>=1)advance=Math.max(advance,x-first);
        if(up&&across&&samples>=4&&peak>=.25&&impulse>=.03&&x-first>.43&&x-bx>.12&&x>d.subtree_com[3*b.pelvis]&&!verified)
          {verified=t;finish=x}
      }
      if(up&&samples>=2&&t-last<1.2){
        const v=d.qvel,posture=Math.max(0,Math.min(1,1+(z/h0-.994)*4));
        const poised=posture*Math.exp(-Math.max(0,Math.hypot(v[w.rootV+3],v[w.rootV+4])-1.7)*.4-Math.max(0,Math.abs(v[w.rootV+2])-.38));
        const close=Math.min(1,.52+Math.max(-.5,(x-bx)*1.6));
        if(core>.1){
          centered=Math.max(centered,poised*close);
          rise=Math.max(rise,z-h0+.12);
          high=Math.max(high,posture*foothold/(1+foothold));
        }
        if(samples>=3&&impulse>.024&&x-first>.24){
          carries=Math.max(carries,Math.min(1,x-first)*poised*close);
          if(x-bx>.14&&across)settled+=.02*poised;
          if(x-bx>.29&&across)past=Math.max(past,Math.min(.70,x-bx)*poised);
        }
      }
      if(up&&t>.2&&flight&&core<.13)touching+=.02;
      if(trace&&k%3===0)frames.push([t,x,y,z,bx,by,bz,core,total,higher,rate,up,verified,advance]);
      if(record)record({t,core,verified,grounded,up,pos:Array.from(d.xpos),rot:Array.from(d.xquat),vx:d.qvel[w.pxV],vy:d.qvel[w.pyV]});
    }
    assert.equal(w.warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    assert.ok(d.xfrc_applied.every(x=>x===0)&&d.qfrc_applied.every(x=>x===0));
    const [x]=w.pelvisPos(),[bx]=b.pelvisPos();
    const tail=verified?x-finish:0,win=Number(!!verified),up=w.posture().up;
    const kept=Number(win&&up&&!fallen&&after>=.6&&landing>=.08&&tail>.28);
    return {who,seed,real,win,t:verified,up:+up,upright:okay/ticks,delta:x+dist,relative:x-bx,remaining:seconds-verified,steady,coast,tail,landing,kept,after,
      centered,carries,settled,rise,high,past,stayed:Number(!!win&&up&&steady>.4&&tail>.17),power,meanPower:meanPower/ticks,advance,load,support,lift,maxPelvis,across:+across,
      touched:+touched,peak,impulse,crossImpulse,samples,minH,maxH,safeTravel,best,flight:touching,...(trace?{frames}:{})};
  }
  return {run,close:()=>{for(const {f6,pack} of cache.values()){f6.delete();pack.dispose()}}};
}
if(process.send){
  const harness=await lab();
  process.on('message',tasks=>{
    if(!tasks){harness.close();process.disconnect();return}
    process.send(tasks.map(harness.run));
  });
}
export function pool(n=3){
  const workers=Array.from({length:n},()=>fork(new URL(import.meta.url),[],{serialization:'advanced'}));
  return {
    run:async tasks=>{
      const out=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        const exited=(code,signal)=>reject(Error('Simulation worker exited '+code+' '+signal));
        const fail=error=>reject(error);
        w.once('exit',exited);w.once('error',fail);
        w.once('message',r=>{w.off('exit',exited);w.off('error',fail);resolve(r)});
        w.send(tasks.filter((_,j)=>j%n===i));
      })));
      return tasks.map((t,i)=>out[i%n][Math.floor(i/n)]);
    },
    close:async()=>Promise.all(workers.filter(w=>w.connected).map(w=>new Promise(resolve=>{w.once('exit',resolve);w.send(null)})))
  };
}
