import {initialize,workerOptions} from './startup.mjs';
// Find loaded strides to start training. Only samples the normal random
// sampler. The initial formation filter is for this search, never for tests.
import assert from 'node:assert/strict';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {checkStart,checkEnd,laboratory,encode} from './siege.mjs';
import {resources} from './evaluate.mjs';
import {closeStarts,pressStarts} from '../src/platform.ts';

export async function sample({first=8158001,size=72,assembly,press,focus='trail'}){
  const [,{cast}]=await resources(),ids=(assembly??cast.map((_,i)=>i)).map(i=>cast[i].id);
  const seeds=[],i=ids.indexOf('hoodie_teen');
  assert.equal(i,5);
  for(let seed=first;seeds.length<size;seed++){
    let s=seed;
    const {spawns:b,player}=(press?pressStarts:closeStarts)(ids,()=>((s=Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
    if(focus==='trail'){
      const close=b.some((p,j)=>ids[j]==='legless'&&Math.abs(p.y-b[i].y)<.46&&p.x>b[i].x&&p.x-b[i].x<1.18);
      if(!close||Math.abs(b[i].y-player.y)>.62||b[i].x<-3.5)continue;
    }else if(focus==='press'){
      if(Math.abs(b[i].y-player.y)>.62||b[i].x<-4||b[i].x>-1.05)continue;
    }else if(focus==='front'){
      if(Math.abs(b[i].y-player.y)>.8||b[i].x<-2.6||b[i].x>-.6)continue;
    }else if(focus!=='any')throw Error(focus);
    seeds.push(seed);
  }
  return seeds;
}
export function prospect(h,seed,seconds=6){
  h.reset(seed);const start=checkStart(h),t=h.trial,k=5,s=h.pack.sims[k],a=h.actors[k];
  assert.equal(h.cast[k].id,'hoodie_teen');
  const p=[a.x,a.y],n=h.actors.length,q=h.pack.data.qpos,r=s.rootQ,c=t.stack;
  const steps=new Set();
  let peak=-1,real=-1,tallest=0,first=0,top=-1,foot=-1,tt=0,best=0,base=-1,gap=20,velocity=0,peakAt=0,long=0,loadCount=0,duration=0;
  for(let u=1;u<=seconds*50;u++){
    h.tick();
    const z=q[r+2]-s.restPelvis;
    const g=Math.hypot(a.x-h.player.x,a.y-h.player.y);
    const w=h.pack.data.qvel[s.rootV+2];
    if(a.up)peak=Math.max(peak,z);
    let any=false;
    for(let j=0;j<n;j++){
      const l=k*n+j;
      if(a.up&&t.core[l]>.12&&z>real){real=z;peakAt=h.time}
      if(!a.up||c.sole[l]<.13)continue;
      any=true;loadCount++;
      if(!first)first=h.time;
      if(z>foot)foot=z;
      steps.add(j);
      if(c.age[l]>2)top=Math.max(top,z);
      const grade=1.7+5*z+.42*Math.max(-.7,Math.min(1.13,w))+.84*(1.9-g)+.45*Math.min(1,c.sole[l])+.35*(c.age[l]===3)+.55*c.z[l];
      if(grade>best){
        best=grade;base=j;tt=h.time;gap=g;velocity=w;
      }
    }
    if(a.up&&a.supported)tallest=Math.max(tallest,z);
    duration=any?duration+.02:0;long=Math.max(long,duration);
    if(s.out>0&&h.time>2.8)break;
  }
  checkEnd(h);
  return {seed,start,draws:h.startDraws,p,first,top,real,peakAt,foot,tallest,peak,tt,best,base,velocity,gap,long,
    steps:[...steps],loadCount,closest:t.bestEach[k].gap,touch:t.strike};
}
if(workerData?.scout){
  let h,key;
  const lab=await initialize(laboratory);
  parentPort.on('message',async task=>{
    if(!task){h?.dispose();parentPort.close();return}
    const {mode,seed,seconds,policy,brace,assembly,press,senseFeet}=task;
    if(mode!==key){
      h?.dispose();h=await lab({mode,policy,brace,press,senseFeet,assembly,dense:true});key=mode;
    }
    parentPort.postMessage({mode,policy,brace,press,senseFeet,...prospect(h,seed,seconds)});
  });
  parentPort.postMessage(null);
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const cfg=JSON.parse(process.argv[2]??'{}');
  const {threads=4,models=['tangle','stampede','cell71'],policy='platform',brace=true,assembly,press,senseFeet,seconds=6}=cfg;
  const seeds=cfg.seeds??await sample(cfg);
  const tasks=models.flatMap(mode=>seeds.map(seed=>({mode,seed,policy,brace,assembly,press,senseFeet,seconds})));
  await Promise.all(Array.from({length:Math.min(threads,tasks.length)},()=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),workerOptions({scout:true}));
    w.on('message',r=>{if(r)console.log(encode(r));w.postMessage(tasks.shift()??null)});
    w.on('error',fail);w.on('exit',c=>c?fail(Error('Worker '+c)):ok());
  })));
}
