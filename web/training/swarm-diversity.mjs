// MAP-Elites search for different ways of moving through a crowd. The two
// archive axes describe measured behaviour. None of these scores, bins,
// rollout lengths or population IDs are visible to a controller in the lab.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {wildWeights} from '../src/wildWeights.ts';
import {rngFor} from './swarm-arena.mjs';
import {surge} from './shock-arena.mjs';
import assert from 'node:assert/strict';
const mean=(a,k)=>a.reduce((s,b)=>s+b[k],0)/a.length;
const clamp=x=>Math.min(1,Math.max(0,x));
const scale=(v,k)=>v/(k+v);
function play(c,w){
  // In pressure drills, vary the initial scatter radius. Keep the same
  // collision-free placement routine and the same full-size yard. This is
  // a starting distribution only. No one is assigned a path or a speed.
  return surge({...c,wild:'stampede'},w,null,(p,f)=>{
    if(!c.close)return;
    const q=Object.create(f);q.half=c.close;
    f.waves.reset(q,f.blocks,c.seed);f.swarm.reset(c.seed,f);p.reset(f,c.seed);
  });
}
function grade(a){
  const keys=['arrival','travel','stalled','hard','fallen','novel','restart','knots','pulse','shear',
    'coast','meet','dynamic','relief','hit','shove','chain','energy','idle','links','cascades','peak','saved'];
  const m=Object.fromEntries(keys.map(k=>[k,mean(a,k)]));
  const turn=scale(m.coast+.45*m.shear,.017);
  const pulse=scale(m.restart+.7*m.pulse,.024);
  const close=scale(m.meet+.4*m.knots,.083);
  const score=a.map(x=>{
    const norm=1000/x.count*23/x.seconds;
    return 5*scale(x.shove,.005)+3*scale(x.saved,.002)+1.9*Math.log1p(x.links*norm)+
      3.5*Math.log1p(x.cascades*norm)+1.3*scale(x.chain,.00003)+
      1.1*x.novel+1.7*x.travel+2.7*x.arrival+3*scale(x.relief,.012)+
      2*x.dynamic-1.8*x.stalled-125*x.hard-29*Math.max(0,x.fallen-.016)-2.7*x.idle;
  });
  const quality=.73*score.reduce((x,y)=>x+y,0)/a.length+.27*Math.min(...score);
  const bucket=[turn,pulse,close].map(x=>Math.min(4,Math.floor(clamp(x)*5))).join('');
  return {quality,bucket,...m};
}
if(!isMainThread){
  parentPort.on('message',({spec,w})=>{
    const a=spec.map(c=>({...play(c,w),count:c.count,seconds:c.seconds}));
    parentPort.postMessage(grade(a));
  });
}else{
  const [id='riot',config='{}']=process.argv.slice(2);
  assert.match(id,/^[a-z0-9-]+$/);
  const args={seed:840312,threads:8,iters:96,size:24,...JSON.parse(config)};
  const {seed,threads,iters,size}=args;
  assert.ok(threads>0&&threads<=12&&size>=8&&iters>=1);
  const rand=rngFor(seed),pick=a=>a[Math.floor(rand()*a.length)];
  const normal=()=>Math.sqrt(-2*Math.log(1-rand()))*Math.cos(2*Math.PI*rand());
  const initial=wildWeights.map(w=>Float32Array.from(w));
  const archive=new Map(),start=Date.now(),file='results/'+id;
  await mkdir('results',{recursive:true});
  const pool=Array.from({length:threads},()=>new Worker(new URL(import.meta.url)));
  let episodes=0,best=initial[3],serial=0;
  const batch=async (ws,spec)=>{
    let i=0;
    const out=[];
    await Promise.all(pool.map(async worker=>{
      while(i<ws.length){
        const j=i++,w=ws[j];
        const row=await new Promise((ok,fail)=>{
          const done=x=>{worker.off('error',fail);ok(x)};
          worker.once('message',done);worker.once('error',fail);worker.postMessage({spec,w});
        });
        assert.ok(Number.isFinite(row.quality));
        out[j]={...row,w};episodes+=spec.length;
      }
    }));
    return out;
  };
  const order=(a,b)=>b.quality-a.quality;
  // Always compare replacements on the same panel. A changing second
  // panel decides which children graduate and re-evaluates their parents.
  const fixed=[
    {seed:583122,count:394,style:5,close:17,layout:1,hz:20,seconds:23},
    {seed:392811,count:546,style:2,layout:0,hz:30,seconds:26}
  ];
  const save=async iter=>{
    const top=[...archive.values()].sort(order);
    const report=top.map(({w,...r})=>({...r,weights:[...w]}));
    const row={id,args,iter,episodes,elapsed:(Date.now()-start)*.001,entries:report.length,top:report[0].quality};
    console.log('archive',JSON.stringify({...row,best:top[0].bucket,peak:top[0].peak,links:top[0].links}));
    await writeFile(file+'.tmp',JSON.stringify({...row,fixed,archive:report}));await rename(file+'.tmp',file+'.json');
  };
  const keep=(r,iter)=>{
    const old=archive.get(r.bucket);
    if(!old||r.quality>old.quality)archive.set(r.bucket,{...r,iter,key:serial++});
  };
  try{
    console.log('start',JSON.stringify(args));
    for(const r of await batch(initial,fixed))keep(r,0);
    for(let j=0;j<iters;j++){
      const parents=[...archive.values()].sort(order);
      const ws=[best,parents[0].w,pick(parents).w,initial[j%4]];
      while(ws.length<size){
        const a=rand()<.25?best:rand()<.35?pick(parents.slice(0,5)).w:pick(parents).w;
        const b=rand()<.5?pick(initial):pick(parents).w;
        const sd=pick([.044,.103,.208,.35,.55]),move=normal()*.32;
        const w=a.map((v,k)=>Math.max(-3,Math.min(3,v+(v-b[k])*move+normal()*sd)));
        ws.push(w);
      }
      const vary=()=>Math.floor(rand()*2e9)+1300000;
      const spec=[{seed:vary(),count:pick([245,362,491]),style:pick([1,3,4,5,5]),layout:j%3,
        seconds:20+j%5,close:pick([17,19,22]),hz:j%4===0?30:20},
        {seed:vary(),count:pick([240,398,544,782]),style:(j+2)%6,layout:(j+1)%3,hz:20,seconds:23+j%6}];
      const scores=(await batch(ws,spec)).sort(order);best=scores[0].w;
      // Save a few high scorers and the strongest representatives of
      // different behaviours, not twenty copies of the fastest crowd.
      const subset=new Set(scores.slice(0,4).map(e=>e.w)),cells=new Set();
      for(const e of scores)if(subset.size<8&&!cells.has(e.bucket)){
        cells.add(e.bucket);subset.add(e.w);
      }
      for(const r of await batch([...subset],fixed))keep(r,j+1);
      if(j===0||(j+1)%4===0||j+1===iters)await save(j+1);
    }
    console.log('complete',id,episodes);
  }finally{await Promise.all(pool.map(w=>w.terminate()))}
}
