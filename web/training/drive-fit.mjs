import {initialize,workerOptions} from './startup.mjs';
// Improve the live runner before adding traffic. No root velocity target
// reaches the simulator. The loss uses progress, true unsupported steps,
// lateral drift, stability, gait transitions and actuator work.
import assert from 'node:assert/strict';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {laboratory,encode} from './siege.mjs';

const home=new URL('../../evidence/surge/',import.meta.url);
const original=JSON.parse(await readFile(new URL('../public/teen-surge.json',import.meta.url)));
const strip=v=>[...v.boost.base,...v.reflex.base,v.boost.threshold,v.target,v.on,v.scale,v.gain];
const sat=x=>Math.max(0,Math.min(1,x));
const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
const restore=(a,w)=>{
  a.boost.base=w.slice(0,191);a.reflex.base=w.slice(191,382);
  a.boost.threshold=limit(w[382],1.5,3.2);a.target=limit(w[383],1.95,3.4);
  a.on=limit(w[384],.04,1.18);a.scale=limit(w[385],.18,1.24);a.gain=limit(w[386],.55,1.7);
  return a;
};
const avg=l=>l.reduce((a,b)=>a+b,0)/l.length;
export async function straight(attack=false){
  const h=await(await laboratory())({assembly:[5],dense:true,surge:'run',mode:'direct'});
  const {surge,pack}=h,s=pack.sims[0],d=pack.data,m=pack.model;
  const feet=[0,1].map(l=>{
    const body=pack.mj.mj_name2id(m,1,(l?'r':'l')+'_foot'+s.suffix);
    const geoms=Array.from({length:m.ngeom},(_,i)=>i).filter(i=>s.geomBody[i]===body);
    assert(geoms.length===2&&geoms.every(i=>m.geom_type[i]===3));
    return geoms.map(i=>({pos:3*i+2,r:m.geom_size[3*i],half:m.geom_size[3*i+1],axis:9*i+8}));
  });
  const floor=(l,G,R)=>{
    const [a,b]=feet[l];
    return Math.min(G[a.pos]-a.r-a.half*Math.abs(R[a.axis]),G[b.pos]-b.r-b.half*Math.abs(R[b.axis]));
  };
  const tick=(seed,ticks,w)=>{
    restore(surge.net,w);h.reset(seed);
    let start=h.actors[0].y,high=0,step=0,steps=0,span=0,launch=0,last=-1,upright=0,low=0,drift=0,power=0,startup=0;
    const x0=h.actors[0].x,run=h.burst.progress;
    let max=0,actual=0,sum=0,pace=0,distance=0,k=0,fast=0;
    for(k=1;k<=ticks;k++){
      h.tick();
      const a=h.actors[0],b=s.posture();
      if(b.low||s.out>0||s.pelvisR()[8]<.28){low++;break}
      upright+=+b.up;
      if(k%4===0)power+=s.effort().power;
      const dx=a.x-x0;
      if(k===66)startup=dx;
      drift=Math.max(drift,Math.abs(a.y-start));
      if(k>55){
        const p=d.geom_xpos,R=d.geom_xmat,y=floor(0,p,R),z=floor(1,p,R),clear=Math.min(y,z);
        const side=y<z?0:1;
        if(h.burst.flight>0&&clear>.002){
          high=Math.max(high,clear);span+=.02;max=Math.max(max,span);step=Math.max(step,clear);
        }else if(clear<.004){
          if(side!==last){
            steps++;
            if(last>=0&&step>.006){
              launch+=sat(step*50)*sat(span*25);actual++;
            }
            step=0;span=0;last=side;
          }
        }
        if(run.v>=2)pace+=.02;
        fast+=sat((run.v-2.05)/.83)*.02;
        sum+=Math.max(-.8,Math.min(3.4,run.v));
      }
      distance=dx;
    }
    const speed=sum/(ticks-55),valid=1-low,energy=power*4/k,progress=k/ticks;
    const score=attack?
      3.55*distance+4.6*speed+5.1*fast+1.22*pace+1.65*startup+5.5*Math.min(3.55,run.peak)+.03*upright-3.9*drift
      +(.35+.65*valid)*(2.01*Math.min(2.5,launch)+2.6*sat(high*23)+.9*Math.min(3,actual)+1.9*sat(run.air*4.5))
      -.09*energy-.16*Math.max(0,energy-12)-14*low-6*(1-progress):2.33*distance+2.8*speed+2.9*pace+1.84*startup+1.88*Math.min(3.5,run.peak)+.024*upright-3.48*drift
      +(.5+.5*valid)*(2.62*Math.min(3,launch)+1.7*sat(high*31)+.65*Math.min(3,actual)+1.5*sat(run.air*7))
      -.12*energy-.14*Math.max(0,energy-11)-8*low-3*(1-progress);
    return {score,distance,speed,peak:run.peak,steps,flights:actual,air:run.air,clear:high,standing:valid,up:upright/ticks,drift,energy};
  };
  return {tick,dispose:()=>h.dispose()};
}
if(workerData?.fast){
  const lab=await initialize(()=>straight(workerData.attack));
  parentPort.on('message',req=>{
    if(!req){lab.dispose();parentPort.close();return}
    parentPort.postMessage(lab.tick(req.seed,req.ticks,req.w));
  });
  parentPort.postMessage(null);
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,json]=process.argv.slice(2),opts=JSON.parse(json);
  assert(/^[a-zA-Z0-9-]+$/.test(name));
  const {threads=4,pop=20,reps=3,ticks=150,gens=88,parents=5,sigma=.13,rng=1858,source}=opts;
  let seed=rng;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const gaussian=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  const crew=[],queue=[],avail=[];let trials=0;
  const pump=()=>{while(avail.length&&queue.length){const w=avail.pop(),[a,ok]=queue.shift();w.ok=ok;w.postMessage(a)}};
  const test=async (w,panel,n=ticks)=>{
    const metrics=await Promise.all(panel.map(seed=>new Promise(ok=>{queue.push([{w,seed,ticks:n},ok]);pump()})));
    const result=Object.fromEntries(Object.keys(metrics[0]).map(k=>[k,avg(metrics.map(r=>r[k]))]));
    result.quality=.78*result.score+.22*Math.min(...metrics.map(r=>r.score));
    return result;
  };
  for(let i=0;i<threads;i++){
    const w=new Worker(new URL(import.meta.url),workerOptions({fast:true,attack:opts.attack}));
    w.on('message',r=>{if(r){trials++;w.ok(r)}avail.push(w);pump()});
    w.on('error',e=>{throw e});crew.push({w,done:new Promise(ok=>w.on('exit',ok))});
  }
  const initial=source?(JSON.parse(await readFile(new URL(source+'.json',home))).w):strip(original);
  const validation=ticks+(opts.extra??25);
  const panel=Array.from({length:opts.checks??12},(_,i)=>1957+10939*i);
  let center=initial,elite=[center],record=await test(initial,panel,validation);
  console.log(encode({name,opts,baseline:record}));const started=Date.now();
  let champ=initial;
  for(let g=1;g<=gens;g++){
    const samples=Array.from({length:reps},()=>Math.floor(random()*3901001)+1);
    const candidates=[center,elite[0],champ];
    while(candidates.length<pop){
      const parent=random()<.34?center:elite[Math.floor(random()*elite.length)];
      const j=Math.floor(10*random()),scheme=Math.floor(7*random());
      const step=sigma*(.139+random()**2*1.36)*Math.max(.31,1-.69*g/gens),rate=.09+.66*random();
      candidates.push(parent.map((v,i)=>{
        const row=Math.floor((i%191)/19);
        if(scheme===0&&i<382||scheme===1&&i<191||scheme===2&&i>=191&&i<382||scheme===3&&row!==j||scheme===4&&row>2)return v;
        if(random()>rate)return v;
        return v+step*gaussian()*(i>=382?.79:row>=6?.52:1);
      }));
    }
    const tested=await Promise.all(candidates.map(async w=>({w,r:await test(w,samples)})));
    const best=tested.sort((a,b)=>b.r.quality-a.r.quality)[0];
    elite=tested.slice(0,parents).map(v=>v.w);
    center=center.map((v,i)=>.41*v+.59*avg(elite.map(w=>w[i])));
    if(g%5===0||g===1||g===gens){
      for(const w of [best.w,center,elite[1]]){
        const r=await test(w,panel,validation);
        if(r.quality<=record.quality)continue;
        record=r;champ=w;const v=restore(structuredClone(original),w);
        await writeFile(new URL(name+'.json',home),JSON.stringify({name,g,opts,r,w,boost:v.boost,reflex:v.reflex,target:v.target,on:v.on,gain:v.gain,scale:v.scale})+'\n');
      }
      console.log(encode({g,trials,elapsed:(Date.now()-started)*.001,best:best.r,record}));
    }
  }
  for(const {w} of crew)w.postMessage(null);await Promise.all(crew.map(w=>w.done));
}
