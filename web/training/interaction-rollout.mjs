// Independent one-against-one trials, changing the assigned character,
// angle, speed and velocity of an unarmed 75 kg physics player.
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {individual} from '../src/contactTrial.mjs';
import {loadCast} from '../src/hordeWorld.ts';
export {huntRandom as random} from '../src/huntRandom.ts';
export async function experiment(all=false){
  const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),all)]);
  return individual(mj,assets);
}
if(workerData?.type==='interaction'){
  const lab=await experiment(workerData.all);
  parentPort.on('message',task=>{
    if(!task){lab.close();parentPort.close();return}
    parentPort.postMessage(task.map(lab.run));
  });
}
export function pool(count=3,all=false){
  const workers=Array.from({length:count},()=>new Worker(new URL(import.meta.url),{workerData:{type:'interaction',all}}));
  return {
    async run(tasks){
      const results=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        const onerror=err=>reject(err);
        w.once('error',onerror);
        w.once('message',r=>{w.off('error',onerror);resolve(r)});
        w.postMessage(tasks.filter((_,j)=>j%workers.length===i));
      })));
      return tasks.map((_,i)=>results[i%count][Math.floor(i/count)]);
    },
    async close(){await Promise.all(workers.map(w=>new Promise(resolve=>{w.once('exit',resolve);w.postMessage(null)})))},
  };
}
