// Evolution of a small bilateral feedback layer over the deployed walk.
// The policy sees joint state, contacts and velocity. No gait phase, body
// edits, force overrides, motion targets or selected touchdown times.
import {sprintLab,read,save} from './sprint-lab.mjs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const sat=x=>Math.max(0,Math.min(1,x)),clip=x=>Math.min(1,Math.max(-1,x));
export const N=19,joints=[16,17,18,14,15,19,1,2,6,9],amp=[.73,.66,1.1,.38,.28,.42,.42,.25,.55,.44];
export const zero=()=>Array(joints.length*N+1).fill(0);
// A radial basis layer for refining the learned high-speed control. Its
// centres are clustered observations. It sees neither time nor target poses.
export function sense(env){
  const {s,d,v,r}=env,R=s.pelvisR(),V=d.qvel,q=d.qpos,p=d.xpos;
  const x=[V[v],V[v+1],V[v+2]*.6,R[6]*2,R[7]*2,(q[r+2]-s.restPelvis)*6];
  for(const i of [11,14]){
    const j=(s.pelvis+i)*3;
    x.push((p[j]-q[r])*2.5,(p[j+1]-q[r+1])*2,(p[j+2]-q[r+2])*3);
  }
  for(const i of [16,17,22,23])x.push(q[s.jq[i]]*.75,V[s.jv[i]]*.075);
  return x;
}
export function delta2(x,y){
  let d=0;
  for(let k=0;k<x.length;k++)d+=(x[k]-y[k])**2;
  return d;
}
export async function runner({rig,target=2.22,gain=1,on=.53,scale=.52,direction=0,boost,reflex,lean,runout}){
  const env=await sprintLab(rig,lean,runout),{mj,s,d,m,engine,r,v,height,spec}=env;
  const feet=['l','r'].map(side=>3*mj.mj_name2id(m,1,side+'_foot'));
  const x=new Float64Array(N),bw=s.totalMass*9.81;
  let weights,residual,amount=0,request=target,fast=0;
  function reset(w){
    env.reset();weights=reflex?.base??w;residual=w;amount=fast=0;
    request=target+clip((boost?.base??weights).at(-1))*.55;
  }
  function action(){
    const q=d.qpos,V=d.qvel,R=s.pelvisR(),p=d.xpos,sensor=d.sensordata;
    const a=engine.act(s.observe(request,25,direction));
    const forward=V[v]*R[0]+V[v+1]*R[3];
    amount=Math.max(sat((forward-on)/scale),amount*.974);
    if(boost)fast=Math.max(sat((forward-boost.threshold)/.24),fast*.985);
    if(!amount)return a;
    x[0]=1;x[1]=clip(forward-1.4);x[2]=clip(V[v+2]);x[3]=clip(4*R[6]);
    x[4]=clip((q[r+2]-s.restPelvis+.045)*7);x[5]=clip(.5*V[v+4]);
    for(let j=0;j<2;j++){
      const f=feet[j],o=feet[j^1],h=16+j*6,t=2+j*3,other=j?2:5,sign=j?-1:1;
      x[6]=clip(sign*R[7]*4);x[7]=clip(sign*V[v+3]*.5);x[8]=clip(sign*(R[1]*V[v]+R[4]*V[v+1])*1.7);
      x[9]=sat(sensor[t]*1.6/bw);x[10]=sat(sensor[t+1]*1.6/bw);
      x[11]=sat((sensor[other]+sensor[other+1])*1.6/bw);
      x[12]=clip(((p[f]-q[r])*R[0]+(p[f+1]-q[r+1])*R[3])*2.3);
      x[13]=clip((p[f+2]-p[o+2])*5);x[14]=clip(q[s.jq[h+1]]-.4);
      x[15]=clip(q[s.jq[h+2]]*1.7);x[16]=clip(V[s.jv[h]]*.2);
      x[17]=clip(V[s.jv[h+1]]*.14);x[18]=sign;
      for(let k=0;k<joints.length;k++){
        let z=0,extra=0;
        const base=boost?.base??weights;
        for(let l=0;l<N;l++)z+=x[l]*base[k*N+l];
        if(fast)for(let l=0;l<N;l++)extra+=x[l]*weights[k*N+l];
        const trunk=k===6||k===7;
        const motor=joints[k]+(trunk?0:j*(k>=8?4:6));
        const signed=k===7?sign:1;
        const drive=Math.tanh(z)+fast*Math.tanh(extra);
        a[motor]=clip(a[motor])+signed*gain*amount*amp[k]*drive*(trunk?.5:1);
      }
    }
    if(reflex&&fast>0){
      const observation=sense(env);
      for(let i=0;i<reflex.units.length;i++){
        const t=1-delta2(observation,reflex.units[i])/reflex.width;
        if(t<=0)continue;
        const activation=t*t*fast;
        for(let j=0;j<26;j++)a[j]+=activation*residual[i*26+j];
      }
    }
    return a;
  }
  function roll(w,ticks=170,collect){
    reset(w);
    let n=0,side=-1,last=0,best=0,max=0,flight=0,load=0,steps=0,vx=0,peak=0,power=0,score=0,best2=0,best3=0,q1=0,q2=0,drift=0,run=0,high=0,total=0,stepHeight=0,motion=0,finish=0;
    let startX=0,startY=0;
    const contacts=[];
    for(let k=0;k<ticks;k++){
      s.setAction(action());
      for(let j=0;j<s.substeps;j++)s.step(0,0,spec.player.walk_force_cap);
      const q=d.qpos,rot=s.pelvisR(),lift=q[r+2]-s.restPelvis;
      if(s.out>0||rot[8]<.56||lift<-.255||lift>.28)break;
      const L=height(0),R=height(1),air=Math.min(L,R),leg=L<R?0:1;
      const p=s.effort().power;
      n++;power+=p;peak=Math.max(peak,p);
      if(collect)collect({k,L,R,air,lift,p});
      if(k<30){startX=q[r];startY=q[r+1];continue}
      vx=q[r]-startX;drift=Math.abs(q[r+1]-startY);
      motion=Math.max(motion,(vx-.6*drift)/Math.max(1.2,(k-29)*.02));
      high=Math.max(high,air);
      if(air>.0015){total++;run++;max=Math.max(run,max)}else run=0;
      if(air<.0005&&Math.max(L,R)>.012&&leg!==side&&k-last>5){
        if(side>=0&&k-last>8){
          const dist=q[r]-load,duration=(k-last)*.02;
          const pace=dist/duration;
          const points=sat((best+.001)/.035)+.6*sat(flight/5)+.18*sat((pace-1.05)*1.2);
          const smooth=sat((duration-.1)*5)*sat((.72-duration)*5);
          const earned=points*smooth;
          score+=earned;
          best2=Math.max(best2,Math.min(q1,earned));
          best3=Math.max(best3,Math.min(q1,earned,q2));
          q2=q1;q1=earned;
          stepHeight=Math.max(stepHeight,best);steps++;
          contacts.push([k,leg,best,flight,dist,pace]);
        }
        side=leg;last=k;load=q[r];best=0;flight=0;
      }
      best=Math.max(best,air);if(air>.0025)flight++;
      finish=q[r];
    }
    const seconds=Math.max(.4,(n-30)*.02);
    return {n,finish,vx,pace:vx/seconds,drift,steps,clearance:stepHeight,best2,best3,high,motion,
      peak,power:power/Math.max(n,1),score,airtime:total*.02,flight:max*.02,contacts};
  }
  // The two decaying activation levels are part of a training checkpoint.
  function activity(values){
    if(values)[amount,fast]=values;
    return [amount,fast];
  }
  return {...env,reset,roll,action,activity};
}
export function rng(seed){
 let state=seed;const u=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 const z=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
 return {u,z};
}
export function mutate(u,z,origin,mate,sigma,span=10){
 const key=u()<.46?Math.floor(u()*span):-1;
 return origin.map((a,i)=>{
   if(i===origin.length-1)return u()<.5?clip(a+sigma*3*z()):a;
   if(i/N>=span||key>=0&&Math.floor(i/N)!==key||u()<.24)return a;
   const v=mate?.[i]===undefined?a:.5*(mate[i]+a);
   return Math.max(-2.8,Math.min(2.8,v+z()*sigma*(i%N===0?1.3:1)));
 });
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const [name,raw]=process.argv.slice(2),opts=JSON.parse(raw);
 const {seed=5821,rig=5,target=2.23,on=.53,gain=1,scale=.52,kind='both',ticks=165,count=2500,source,amp=.11}=opts;
 const cfg={rig,target,on,gain,scale},lab=await runner(cfg),{u,z}=rng(seed),start=performance.now();
 const rank=a=>{
   const end=sat(a.n/ticks),cover=a.vx-.7*a.drift;
   const flight=a.best2*2.1+a.best3*.75+Math.min(a.score,6)*.52+.41*sat(a.clearance/.05);
   const pace=1.44*cover+.56*a.motion+.8*end+2.3*sat((a.pace-1.15)/.9);
   const effort=.052*Math.max(0,a.peak-32)+.22*Math.max(0,a.power-10);
   return pace+(kind==='speed'?.38:kind==='air'?1.44:1)*flight-effort-
      2.4*Math.max(0,.95-end)-.24*Math.max(0,a.steps-7);
 };
 const init=source?(await read(source)).weights:zero(),top=[],archive=new Map();
 let max=0;
 for(let j=0;j<count;j++){
    const pick=()=>top[Math.floor(u()**2*Math.min(15,top.length))]?.weights??init;
    const a=j<32||u()<.04?init:u()<.18?[...archive.values()][Math.floor(u()*archive.size)].weights:pick();
    const scale=amp*(.20+u()**2*1.6)*(1-j/count*.73);
    const weights=j?mutate(u,z,a,u()<.13?pick():null,scale,u()<.68?3:u()<.8?7:10):init;
    const result=lab.roll(weights,ticks);
    const score=rank(result),row={j,score,result,weights},key=[result.steps,Math.floor(result.pace*5),Math.floor(result.best2*4)].join('_');
    if(!archive.has(key)||score>archive.get(key).score)archive.set(key,row);
    if(!top.length||score>max){
       max=score;
       await save(name,{...row,opts,cfg});
       const b=result;
       console.log(j,...[score,b.n,b.pace,b.clearance*1000,b.best2,b.airtime,b.power,b.peak,b.steps,(performance.now()-start)/1e3].map(n=>+n.toFixed(3)));
    }
    top.push(row);top.sort((x,y)=>y.score-x.score);top.length=Math.min(top.length,22);
 }
 assert.deepEqual(lab.roll(top[0].weights,ticks),top[0].result);
 console.log('exact',count,archive.size,'outcomes',((performance.now()-start)/1e3).toFixed(1));
}
