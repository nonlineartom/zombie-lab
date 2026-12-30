// Shared common-random-number search in the real solver. Workers return
// only scalar episode summaries. The main thread owns all search state.
import {mkdir,readFile,writeFile,appendFile,rename} from 'node:fs/promises';
import {Worker} from 'node:worker_threads';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {random} from './interaction-rollout.mjs';
import {evolve} from './evolve.mjs';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const clean=(_,n)=>typeof n==='number'?+n.toFixed(6):n;
const summarize=rows=>Object.fromEntries(Object.keys(rows[0]).map(k=>[k,mean(rows.map(r=>r[k]))]));
export function batch(url,type,n,options){
  assert.ok(Number.isInteger(n)&&n>0);
  let failed=false,closed=false;
  const workers=Array.from({length:n},()=>{
    const worker=new Worker(new URL(url),{workerData:{type,options}});
    let failure,pending,ended=false;
    // Keep the first solver error. Waiting for an exit after the worker
    // has already stopped can hang cleanup or hide the failing assertion.
    const exit=new Promise(resolve=>{
      worker.once('error',error=>{
        failure=error;pending?.reject(error);pending=undefined;
      });
      worker.once('exit',code=>{
        ended=true;
        if(!closed||code)failure??=new Error(type+' worker exited unexpectedly with code '+code);
        if(pending)pending.reject(failure??new Error(type+' exited during a batch'));
        pending=undefined;resolve();
      });
    });
    worker.on('message',data=>{pending?.resolve(data);pending=undefined});
    return {
      run(items){
        if(failure)throw failure;
        if(pending||ended||closed)throw Error('Unavailable '+type+' worker');
        return new Promise((resolve,reject)=>{
          pending={resolve,reject};
          worker.postMessage(items);
        });
      },
      async close(){
        if(!ended)worker.postMessage(null);
        await exit;return failure;
      },
    };
  });
  return {
    async run(tasks){
      try{
        const chunks=await Promise.all(workers.map((w,i)=>w.run(tasks.filter((_,k)=>k%n===i))));
        return tasks.map((_,k)=>chunks[k%n][Math.floor(k/n)]);
      }catch(error){failed=true;throw error}
    },
    async close(){
      if(closed)return;
      closed=true;
      const errors=await Promise.all(workers.map(w=>w.close()));
      if(!failed&&errors.some(Boolean))throw errors.find(Boolean);
    },
  };
}

export async function search(url,type,{initial,bank,options,defaults={}}){
  const [out='results/'+type,resume]=process.argv.slice(2);
  const load=async path=>JSON.parse(await readFile(path,'utf8'));
  await mkdir(out,{recursive:true});
  const save=async (name,obj)=>{
    const path=join(out,name+'.json');
    await writeFile(path+'.tmp',JSON.stringify(obj)+'\n');
    await rename(path+'.tmp',path);
  };
  const last=resume==='resume'?await load(join(out,'latest.json')):null;
  const cfg=last?.cfg??{pairs:+(process.env.PAIRS||10),reps:+(process.env.REPS||6),
    steps:+(process.env.GENS||80),val:+(process.env.VALID||36),every:+(process.env.EVERY||8),
    ...defaults};
  const {pairs,reps,steps,val,every}=cfg;
  for(const v of [pairs,reps,steps,val,every])assert.ok(Number.isInteger(v)&&v>0);
  const weights=last?.weights??(resume?(await load(resume)).weights:initial.slice());
  if(!last&&resume)cfg.initial=resume;
  if(weights.length!==initial.length||!weights.every(Number.isFinite))throw Error('Invalid '+type+' seed');
  const lab=batch(url,type,+(process.env.JOBS||5),await options(cfg,load));
  const validation=bank(true,0,val);
  const begin=Date.now();
  let best=last?.best??-Infinity,state=last?.state;
  if(!last)await writeFile(join(out,'history.jsonl'),'');
  try{
    for(let step=last?last.step+1:0;step<=steps;step++){
      const data={step};
      if(step>0){
        const rng=random((cfg.seed??503891)+step*941),t=(steps-step)/steps;
        const sigma=(cfg.sigma??1)*(.115+.21*t),rate=(cfg.rate??1)*(.023+.10*t);
        const es=evolve(weights,rng,state);
        const candidates=es.ask(pairs,sigma),scenes=bank(false,step,reps);
        const results=await lab.run(candidates.flatMap(weights=>scenes.map(r=>({...r,weights}))));
        const scores=candidates.map((_,i)=>mean(results.slice(i*reps,(i+1)*reps).map(r=>r.reward)));
        es.update(candidates,scores,sigma,rate);state=es.state();
        data.training=summarize(results);data.peak=Math.max(...scores);
      }
      if(!step||step===steps||step%every===0){
        data.validation=summarize(await lab.run(validation.map(r=>({...r,weights}))));
        const ck={step,weights,validation:data.validation};
        await save('step-'+step,ck);
        if(data.validation.reward>best){best=data.validation.reward;await save('best',ck)}
      }
      data.elapsed=(Date.now()-begin)/1000;
      await save('latest',{cfg,step,weights,best,state});
      const row=JSON.stringify(data,clean);
      await appendFile(join(out,'history.jsonl'),row+'\n');
      console.log(row);
    }
  }finally{await lab.close()}
}
