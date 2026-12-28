// Additional layouts kept out of the novelty archive and the final test.
// Evaluate all cells with identical motion, goals and placements. A single
// lucky chain in an archive bin should not select an in-game controller.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {wildWeights} from '../src/wildWeights.ts';
import {surge} from './shock-arena.mjs';
import assert from 'node:assert/strict';

if(!isMainThread){
  parentPort.on('message',({spec,weights})=>parentPort.postMessage(surge(spec,weights)));
}else{
  const [archive='results/riot.json',num='8',size='12']=process.argv.slice(2);
  const dataset=JSON.parse(await readFile(archive,'utf8'));
  const group=[...wildWeights.map((weights,k)=>({key:'expert'+k,weights})),...dataset.archive];
  const panel=Array.from({length:+size},(_,i)=>({
    wild:'stampede',seed:9916171+9893*i,layout:i%3,style:[1,5,3,4,5,0][i%6],hz:30,
    count:[421,786,1217,910,624,1875][i%6],seconds:34
  }));
  const threads=Number(num);assert.ok(threads>0&&threads<=12);
  const pool=Array.from({length:threads},()=>new Worker(new URL(import.meta.url)));
  const jobs=group.flatMap(({key,weights})=>panel.map(spec=>({key,spec,weights})));
  let index=0;
  try{
    await Promise.all(pool.map(async worker=>{
      while(index<jobs.length){
        const j=jobs[index++];
        const row=await new Promise((ok,fail)=>{
          const done=r=>{worker.off('error',fail);ok(r)};
          worker.once('message',done);worker.once('error',fail);worker.postMessage(j);
        });
        assert.ok(Object.values(row).every(Number.isFinite));
        console.log(JSON.stringify({key:j.key,spec:j.spec,row}));
      }
    }));
  }finally{await Promise.all(pool.map(w=>w.terminate()))}
}
