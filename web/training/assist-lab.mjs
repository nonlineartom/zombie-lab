// Contact-based training and evaluation, using the regular 200 Hz solver.
// Custom curriculum placement only changes disjoint initial floor positions.
import {readFile} from 'node:fs/promises';
import {fork} from 'node:child_process';
import {strict as assert} from 'node:assert';
import {resources,makeTrial} from './evaluate.mjs';
import {Footing,footingWeights} from '../src/footing.ts';
import {AssistPolicy,assistSize,reactionSize,braceSize} from '../src/assistPolicy.ts';
export function rng(seed){
  let v=seed|0;
  return ()=>{v=v+0x6D2B79F5|0;let k=Math.imul(v^(v>>>15),v|1);k^=k+Math.imul(k^(k>>>7),k|61);return((k^(k>>>14))>>>0)/4294967296};
}
const cap=x=>Math.max(0,Math.min(x,1));
const checkpoint=async path=>JSON.parse(await readFile(path,'utf8')).weights;
export async function lab(){
  const [mj,assets]=await resources();
  const seeds={raw:[],launch:await checkpoint('../evidence/assists/launch.json')};
  // The first residual contains the controller that won the initial lift.
  seeds.lower=seeds.launch.slice(0,117);
  const worlds=new Map();
  function get(ids,stage){
    const key=[ids.join(','),stage].join('-');
    if(!worlds.has(key))worlds.set(key,makeTrial(mj,assets,ids,undefined,stage==='dense'));
    return worlds.get(key);
  }
  async function setup({ids=[8,4],stage='line',seed,weights=footingWeights,base='raw'}){
    const h=await get(ids,stage),{pack,trial}=h,{sims,data:d,model:m}=pack;
    if(base==='grasp'&&!seeds.grasp)seeds.grasp=await checkpoint('../evidence/platform/grasp/centre.json');
    if(typeof base==='string'&&/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(base)&&!seeds[base])
      seeds[base]=await checkpoint('../evidence/assists/'+base+'.json');
    const w=seeds[base]??base;
    assert.ok(Array.isArray(w),'Invalid base policy '+base);
    if([assistSize,reactionSize,braceSize].includes(weights.length)){
      if(!(h.footing instanceof AssistPolicy))h.footing=new AssistPolicy(pack,weights,h.f6);
    }else if(!(h.footing instanceof Footing))h.footing=new Footing(pack);
    h.footing.reset(weights);
    h.reset(seed,false,w);
    const rand=rng(seed);
    if(['line','wide','three'].includes(stage)){
      const y=(rand()-.5)*.3,wide=stage!=='line',dx=wide?.74:1.08;
      const x=-dx-rand()*(wide?.96:.40);
      const dy=(rand()-.5)*(wide?.44:.20)+y;
      const yaw=(rand()-.5)*(wide?2.6:1);
      const front={x:Math.min(x,-.96),y:dy,yaw};
      const bx=front.x-.84-rand()*(wide?1:.53),by=dy+(rand()-.5)*(wide?.81:.29);
      const poses=[{x:bx,y:by,yaw:Math.atan2(y-by,.30-bx)+(rand()-.5)*(wide?.51:.23)},front];
      if(ids.length===3)poses.push({x:bx-1.05-rand()*.61,y:by+(rand()-.5)*.69,yaw:(rand()-.5)*.39});
      pack.reset(.30,y,poses,trial.h,true);
      h.traits.forEach((t,j)=>t.apply(sims[j]));h.sense();
    }
    const check=d.contact;
    const floor=mj.mj_name2id(m,5,'floor');
    for(let k=0;k<d.ncon;k++){
      const c=check.get(k),s=sims[0];
      const r1=s.bodyRoot[s.geomBody[c.geom1]],r2=s.bodyRoot[s.geomBody[c.geom2]];
      if(r1!==r2&&c.geom1!==floor&&c.geom2!==floor&&c.dist<-.0001){
        const detail={seed,stage,ids,geom1:mj.mj_id2name(m,5,c.geom1),geom2:mj.mj_id2name(m,5,c.geom2),overlap:c.dist};
        c.delete();check.delete();throw Error('Invalid spawn '+JSON.stringify(detail));
      }
      c.delete();
    }
    check.delete();
    return h;
  }
  async function run(scene){
    const {ids=[8,4],stage='line',seed,seconds=3,base='raw',trace=false}=scene;
    const h=await setup(scene),{pack,trial}=h,{sims,data:d,model:m}=pack;
    const n=ids.length,steps=seconds*50|0,root=sims[0];
    const initial=h.actors.map(a=>[a.x,a.y]);
    let peakLoad=0,pressure=0,standing=0,peak=0,load=0,quality=0,aggregate=0,maximum=-9,lifted=0;
    let bearing=0,bestPeriod=0,distance=9,energy=0,maxProgress=0;
    let best={i:-1},feet=0,viable=0,above=0,after=0,longest=null;
    const previous=new Int32Array(n*n).fill(-2),run=new Uint32Array(n*n);
    const rows=[],leg=sims.map((s,i)=>['l_foot','r_foot'].map(part=>mj.mj_name2id(m,1,part+s.suffix)));
    for(let step=0;step<steps;step++){
      h.tick();
      let live=false,strict=false;
      for(let i=0;i<n;i++){
        const s=sims[i],a=h.actors[i];
        standing+=+a.up;
        if(s.crawler)continue;
        const power=s.effort().power;peak=Math.max(peak,power);energy+=power;
        const gain=d.qpos[s.rootQ+2]-trial.rest[i],t=h.time;
        const gap=Math.hypot(a.x-h.player.x,a.y-h.player.y);
        if(a.up)distance=Math.min(distance,gap);
        for(let j=0;j<n;j++)if(i!==j){
          const idx=i*n+j,weight=trial.core[idx],height=trial.heights[idx];
          if(weight<=.08||height<.12||!a.up)continue;
          const linked=trial.history.reduce((u,row)=>u+row[idx],0)*.02;
          peakLoad=Math.max(peakLoad,weight);
          if(weight>=.1&&a.up){
            const hp=(gain+.19)*3.8;
            const merit=(.07+.93*cap(hp))*(.25+.75*cap(weight/.55))*(.30+.70*cap(linked/.078))*(.72+.28*cap((height-.12)*3))*(.45+.55*cap((2-gap)*1.25));
            if(merit>quality){quality=merit;best={i,j,t,gain,weight,height,linked,gap}}
            pressure+=Math.min(weight,1)*.02;
            aggregate+=merit*.02;
            maximum=Math.max(maximum,gain);
            above=Math.max(above,height);
            live=true;
          }
          if(linked>=.034&&weight>.10){
            maxProgress=Math.max(maxProgress,gain+.19);
            if(gain>.085){
              strict=true;lifted=Math.max(lifted,gain);feet=Math.max(feet,height);
              run[idx]=previous[idx]===step-1?run[idx]+1:1;previous[idx]=step;
              if(run[idx]*.02>bestPeriod){
                bestPeriod=run[idx]*.02;
                longest={i,j,start:t+.02-bestPeriod,end:t,samples:run[idx]};
              }
              if(gap<2)viable++;
            }
          }
        }
        if(trace&&i===0&&step%2===1)rows.push([t,a.x,a.y,gain,+a.up,trial.core[1],trial.heights[1],trial.progress,...leg[i].flatMap(j=>[d.xpos[j*3],d.xpos[j*3+1],d.xpos[j*3+2]]),h.actors[1].x,h.actors[1].y,trial.peaks[i]]);
      }
      if(live)load+=.02;
      if(strict)bearing+=.02;
      if(lifted&&h.actors[trial.bestLift.i]?.up)after+=.02;
    }
    assert.equal(root.warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    assert.ok(!d.xfrc_applied.some(x=>x)&&!d.qfrc_applied.some(x=>x));
    const hit=trial.strike?.part?.includes('hand')&&trial.strike.force>.001?trial.strike:null;
    assert.ok(Math.abs(lifted-trial.bestLift.lift)<1e-8,'Lift disagrees with real platform trial');
    return {ids,seed,stage,seconds,base:typeof base==='string'?base:'weights',init:initial,quality,aggregate,pressure,peakLoad,load,maximum,above,bearing,bestPeriod,longest,lifted,feet,maxProgress,viable,best,
      standing:standing/(n*steps),up:+h.actors[0].up,energy:energy/(Math.max(1,n-sims.filter(s=>s.crawler).length)*steps),peak,distance,after,
      gap:trial.best.gap,height:trial.maxZ,reached:!!hit,
      assisted:!!hit&&trial.assisted?.i===hit.i&&Math.abs(trial.assisted.t-hit.t)<=.020001,
      launch:!!hit&&trial.pushOff?.i===hit.i,hit,progress:trial.progress,novelty:trial.novelty,
      support:trial.bestAssisted,top:trial.bestLift,near:trial.best,...(trace?{rows}:{})};
  }
  // A camera may need bind-pose metadata before the very first reset.
  return {run,setup,world:get,close:async()=>{for(const w of worlds.values())(await w).dispose()}};
}
if(process.send&&process.argv[1]?.endsWith('assist-lab.mjs')){
  const env=await lab();
  process.on('message',async tasks=>{
    if(!tasks){await env.close();process.disconnect();return}
    const out=[];
    for(const t of tasks)out.push(await env.run(t));
    process.send(out);
  });
}
export function pool(n=Number(process.env.JOBS??4)){
  if(n>4)throw Error('Worker cap');
  const workers=Array.from({length:n},()=>fork(new URL(import.meta.url),[],{serialization:'advanced'}));
  return {
    run:async scenes=>{
      const out=await Promise.all(workers.map((worker,i)=>new Promise((resolve,reject)=>{
        const exit=(code,signal)=>reject(Error('Worker ended '+code+' '+signal));
        const fail=e=>reject(e);
        worker.once('exit',exit);worker.once('error',fail);
        worker.once('message',r=>{worker.off('exit',exit);worker.off('error',fail);resolve(r)});
        worker.send(scenes.filter((_,j)=>j%n===i));
      })));
      return scenes.map((_,i)=>out[i%n][Math.floor(i/n)]);
    },
    close:async()=>Promise.all(workers.filter(w=>w.connected).map(w=>new Promise(resolve=>{w.once('exit',resolve);w.send(null)})))
  };
}
