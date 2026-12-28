// Parallel rollout pool. Each worker owns its entire solver, inference
// buffers and RNG. No contact, pose or reward is invented in the trainer.
import loadMujoco from '@mujoco/mujoco';
import {parentPort,workerData,Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {Horde, loadCast} from '../src/hordeWorld.ts';
import assert from 'node:assert/strict';
export async function makeTrial(mj,assets,who=-1,h,dense=!!process.env.DENSE){
  return new Horde(mj,{...assets,cast:Array.isArray(who)?who.map(i=>assets.cast[i]):who<0?assets.cast:[assets.cast[who]]},0,{h,dense});
}
export async function resources(){
  return Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
}
function rollout(w,{seed,seconds,weights,wide=false,series=false}){
  w.reset(seed,wide,weights);
  const s=w.trial,{data}=w.pack,n=w.actors.length,step=Math.round(seconds*50);
  const rows=[],bests=Array(n).fill(0),dist=w.actors.map(a=>a.x),init=[];
  const impulse=data.contact;
  for(let k=0;k<data.ncon;k++){
    const c=impulse.get(k),sim=w.pack.sims[0],i=sim.bodyRoot[sim.geomBody[c.geom1]],j=sim.bodyRoot[sim.geomBody[c.geom2]];
    if(i>1&&j>1&&i!==j&&c.dist<-.0001)init.push(c.dist);
    c.delete();
  }
  impulse.delete();
  let power=0,work=0;
  const workByBody=new Float64Array(n);let powerSamples=0;
  for(let k=0;k<step;k++){
    w.tick();
    if(k%3===0) {
      powerSamples++;
      for(let i=0;i<n;i++){
        const sim=w.pack.sims[i],p=sim.effort().power;
        dist[i]=Math.max(dist[i],w.actors[i].x);
        bests[i]=Math.max(bests[i],p);work+=p;workByBody[i]+=p;
        power=Math.max(power,p);
      }
    }
    if(series&&(k%10===9||w.actors.some(a=>a.touching))){
      rows.push({time:w.time,state:w.actors.map((a,i)=>[a.x,a.y,w.pack.sims[i].pelvisPos()[2],a.up,a.touching,a.supported]),...s.stats()});
    }
  }
  const warnings=w.pack.sims[0].warningCount();
  assert.equal(warnings,0);
  assert.ok(data.qpos.every(Number.isFinite) && data.qvel.every(Number.isFinite));
  assert.ok(data.xfrc_applied.every(x=>x===0) && data.qfrc_applied.every(x=>x===0));
  assert.ok(Math.abs(data.time-step/50)<1e-5);
  return {seed,seconds,...s.stats(),each:s.bestEach,peaks:s.peaks,dist,pairs:w.pairs.size,steady:w.actors.filter(a=>a.up).length,power,mean:work/(powerSamples*n),bests,meanEach:Array.from(workByBody,p=>p/powerSamples),init,warnings,...(series?{rows}:{})};
}
if(workerData?.role==='platform-evaluate'){
  const [mj,assets]=await resources();
  let w,mode;
  parentPort.on('message',async task=>{
    try{
      const combo=[task.who,task.h].join('/');
      if(combo!==mode){
        w?.dispose();w=await makeTrial(mj,assets,task.who,task.h);mode=combo;
      }
      parentPort.postMessage(rollout(w,task));
    }catch(err){throw err}
  });
}
export function pool(n=Number(process.env.JOBS??6)){
  const workers=Array.from({length:n},()=>new Worker(new URL(import.meta.url),{workerData:{role:'platform-evaluate'}}));
  const jobs=[];
  for(const worker of workers){
    worker.on('error',e=>{console.error(e);process.exit(1)});
    worker.on('message',r=>{worker.done(r);worker.done=null;fill(worker)});
  }
  function fill(w){
    if(w.done||jobs.length===0)return;
    const {task,resolve}=jobs.shift();
    w.done=resolve;w.postMessage(task);
  }
  return {map:tasks=>Promise.all(tasks.map(task=>new Promise(resolve=>{jobs.push({task,resolve});workers.forEach(fill)}))),
    close:()=>Promise.all(workers.map(w=>w.terminate()))};
}
