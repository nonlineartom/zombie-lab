// STRIDE=../evidence/hunt/stride-pilot.json JOBS=5 VALID=60 GENS=112 REPS=8 node training/pincer-learn.mjs results/pincer
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {search} from './pack-search.mjs';
import {packs,scenes,zeros} from './pincer-bouts.mjs';

if(workerData?.type==='pincer'){
  const lab=await packs(workerData.options);
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(lab.run));
  });
}
if(isMainThread&&import.meta.main){
  await search(import.meta.url,'pincer',{initial:zeros,
    bank:(held,step,n)=>scenes(n,held?6581293:0,step),
    defaults:{stride:process.env.STRIDE??null},
    options:async (cfg,load)=>({stride:cfg.stride?(await load(cfg.stride)).weights:undefined}),
  });
}
