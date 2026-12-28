import {Worker,parentPort,workerData} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {Pack} from '../src/pack.ts';
import {Traits,SpeedRequest} from '../src/traits.ts';
import {Attention} from '../src/attention.ts';
import {Interaction} from '../src/interaction.ts';

export function random(seed){
  let value=seed|0;
  return ()=>{
    value=(value+0x6d2b79f5)|0;
    let t=Math.imul(value^(value>>>15),1|value);
    t^=t+Math.imul(t^(t>>>7),61|t);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
export async function lab(){
  const [mj,{cast,spec,manifest}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
  const bodies=[];
  function get(who){
    if(bodies[who])return bodies[who];
    const {id,xml,policy}=cast[who];
    const pack=new Pack(mj,spec,[{xml,opts:policy.simOptions}]),s=pack.sims[0];
    const t=new Traits(policy.bundle,new URLSearchParams(),manifest.characters);
    t.fit(s,id);
    return bodies[who]={id,pack,s,t,brain:createFastPolicy(policy),attention:new Attention([s]),fight:new Interaction(pack)};
  }
  function run({seed,who,weights=[],seconds=4,fight=false,close=false,fall=false,trace=false}){
    const {id,pack,s,t,brain,attention,fight:combat}=get(who);
    const rnd=random(seed),symmetric=()=>rnd()*2-1;
    const x=s.crawler?1.27+rnd()*.44:close?1.3+rnd()*.85:3.1+rnd()*2.6;
    const y=symmetric()*(close?.58:.86);
    pack.reset(0,0,[{x:-x,y,yaw:Math.atan2(-y,x)+symmetric()*.64}]);
    t.apply(s);attention.reset(weights);combat.reset(seed);
    const d=pack.data,head=attention.heads[0];
    if(fall&&!s.crawler){
      const q=d.qpos,j=s.rootQ,dir=[Math.PI/2,-Math.PI/2,0,Math.PI][seed%4],ax=Math.cos(dir),ay=Math.sin(dir);
      const side=Math.SQRT1_2;
      q.set([side,ax*side,ay*side,0],j+3);
      q[j+2]=1.1;
      for(let i=0;i<s.nAct;i++){
        q[s.jq[i]]=Math.max(s.lo[i],Math.min(s.hi[i],.20+.24*symmetric()));
        s.prevAction[i]=q[s.jq[i]]/s.scale[i];
      }
      s.out=1.8;
      mj.mj_forward(pack.model,d);
      let low=Infinity;
      for(let i=0;i<pack.model.ngeom;i++){
        if(s.bodyRoot[s.geomBody[i]]!==s.pelvis)continue;
        const half=pack.model.geom_size[3*i+1];
        low=Math.min(low,d.geom_xpos[3*i+2]-Math.abs(d.geom_xmat[9*i+8])*half-pack.model.geom_size[3*i]);
      }
      q[j+2]+=.035-low;
      mj.mj_forward(pack.model,d);
    }
    const urge=new SpeedRequest(rnd);
    const vx=close?-.1*rnd():.11*rnd(),vy=symmetric()*(close?.35:.65);
    const ticks=Math.round(50*seconds),cap=spec.player.walk_force_cap;
    let visible=0,up=0,covered=0,fit=0,samples=0,angle=0,power=0,peak=0,effort=0;
    let tilt=0,tilt2=0,roll=0,roll2=0,nearest=99,start=Math.hypot(x,y),headPitch=0,yaw=0;
    let upright=0,rose=null,dropped=0,maxV=0;
    const frames=[];
    for(let k=0;k<ticks;k++){
      const scale=fight?combat.speed(0):1;
      const speed=urge.next(Math.min(t.ranges.speed[1],scale*t.values.speed),t.values.lurch,.02);
      const raw=brain.act(s.observe(speed));
      const action=fight?combat.modulate(0,raw):raw;
      s.setAction(s.stir(attention.modulate(0,action),rnd));
      for(let j=0;j<spec.substeps;j++){
        if(fight)combat.step(vx,vy,cap,null);
        else pack.step(vx,vy,cap);
      }
      const e=s.effort();power+=e.power;peak=Math.max(peak,e.power);
      const stance=s.posture(),p=s.playerXY(),z=s.pelvisPos(),dist=Math.hypot(p[0]-z[0],p[1]-z[1]);
      nearest=Math.min(nearest,dist);
      if(stance.up){up++;upright++}else{if(upright>=12)dropped++;upright=0}
      if(rose===null&&upright>=25)rose=(k+1)*.02;
      head.sense();
      const elev=Math.asin(head.up),side=Math.atan2(head.side,head.forward);
      const err=Math.acos(Math.min(1,Math.max(-1,head.forward)));
      const el=elev/(elev>0?.541:.575),az=side/.733;
      const available=id==='hoodie_premium'?Math.max(Math.abs(az),Math.abs(el)):Math.hypot(az,el);
      const vv=Math.hypot(...head.axes.map(a=>d.qvel[s.jv[a]]));
      if(k>=15){
        samples++;
        if(available<=1&&stance.up)visible++;
        if(stance.up){
          covered++;
          fit+=Math.exp(-.46*available*available);
          angle+=err;tilt+=head.pitch;tilt2+=head.pitch**2;roll+=head.roll;roll2+=head.roll**2;
          effort+=vv;maxV=Math.max(maxV,vv);headPitch+=d.qpos[s.jq[head.axes[1]]];yaw+=Math.abs(d.qpos[s.jq[head.axes[0]]]);
        }
      }
      if(trace&&k%6===0)frames.push({k,up:stance.up,dist,roll:head.roll,pitch:head.pitch,elev,side,err,available,
        request:head.axes.map(a=>s.prevAction[a]),joint:head.axes.map(a=>d.qpos[s.jq[a]]),torque:head.axes.map(a=>d.actuator_force[s.firstMotor+a])});
    }
    assert.equal(s.warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    const dd=Math.max(1,covered),sd=(a,b)=>Math.sqrt(Math.max(0,b/dd-(a/dd)**2));
    return {seed,who,id,up:up/ticks,visible:visible/samples,fit:fit/samples,angle:angle/dd*180/Math.PI,
      pitch:tilt/dd,roll:roll/dd,pitchSD:sd(tilt,tilt2),rollSD:sd(roll,roll2),velocity:effort/dd,maxV,
      yaw:yaw/dd,neck:headPitch/dd,peak,power:power/ticks,advance:(start-nearest)/seconds,near:nearest,
      fell:dropped,standing:upright>=25,rose,damage:combat.measure.damage,hands:combat.measure.hands,mouths:combat.measure.mouths,
      latches:combat.measure.latches,...(trace?{frames}:{})};
  }
  return {run,close:()=>bodies.forEach(({fight,pack})=>{fight.dispose();pack.dispose()})};
}
if(workerData?.role==='attention'){
  const sim=await lab();
  parentPort.on('message',tasks=>{
    if(!tasks){sim.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(sim.run));
  });
}
export function pool(size=2){
  const workers=Array.from({length:size},()=>new Worker(new URL(import.meta.url),{workerData:{role:'attention'}}));
  return {
    async run(tasks){
      const chunks=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        w.once('error',reject);
        w.once('message',r=>{w.off('error',reject);resolve(r)});
        w.postMessage(tasks.filter((task,j)=>j%size===i));
      })));
      return tasks.map((_,i)=>chunks[i%size][Math.floor(i/size)]);
    },
    close(){workers.forEach(w=>w.postMessage(null))}
  };
}
