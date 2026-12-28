// Multi-start evolutionary search for the teenager. Rejection on simulated
// short approaches keeps the expensive full scrambles for promising movers.
// Branching only saves the unmodified time before the first policy input.
import {parentPort,workerData,Worker} from 'node:worker_threads';
import {root,read,ledgeLab} from './ledge.mjs';
import {writeFile} from 'node:fs/promises';
import {handFeatures} from '../src/handSupport.ts';
import assert from 'node:assert/strict';

const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x));
const add=a=>a.reduce((s,x)=>x+s,0);
const mean=a=>add(a)/a.length;
const source=process.argv[2]??'first-teen',name=process.argv[3]??'stable',n=Number(process.argv[4]??12);
const initial=await read(source);
assert.equal(initial.cfg.active,5);

function rate(a){
  if(!a)return {score:-3,active:0,rise:0,held:0};
  const braced=Math.min(1,a.activeBest*10,a.activeNs/11);
  const approach=clamp(a.upright+.38,0,1.8)+1.6*clamp(a.clear+.31,0,2.3)+.5*clamp(a.maxX+.4,0,1.2);
  const mobility=2.1*clamp(a.maxZ,0,.56)+1.4*clamp(a.maxKnee*3)+1.2*clamp(a.feet*4)+1.7*clamp(a.alt*3.3);
  const success=4*clamp(a.held*4)+1.7*clamp(a.held)+(a.held>.25&&a.hit?1.6:0);
  const quality=1.7*braced+1.8*clamp(a.activeRise*12)+.9*clamp(a.activeTravel*5)+.5*clamp(a.work*12);
  const score=approach+mobility+quality+braced*clamp(a.maxX+.2)*1.5+success*(.72+.28*braced)
    -.18*Math.max(0,a.peak-22)-.16*Math.max(0,a.force-3)-.32*clamp(a.stun);
  return {score,active:a.active,rise:a.activeRise,held:a.held,x:a.maxX,z:a.maxZ,hit:a.hit?.t};
}
if(parentPort){
  const {starts,sources}=workerData;
  const o={...initial,allowRecovery:3.3};
  const {h,branch,reset,run}=await ledgeLab(o);
  const fresh=(i,weights,end)=>{
    Object.assign(h.fixture,starts[i]);
    reset(weights);return run(end,true);
  };
  const paths=new Map();
  const simulate=(i,w,end)=>{
    if(!paths.has(i)){
      Object.assign(h.fixture,starts[i]);
      paths.set(i,branch(true));
    }
    const checkpoint=paths.get(i);
    if(!checkpoint||checkpoint.t>=end)return null;
    return checkpoint.roll(w,end,true);
  };
  parentPort.on('message',({id,idx,w,end,check})=>{
    try{
      const a=simulate(idx,w,end);
      if(check&&a)assert.deepEqual(a,fresh(idx,w,end));
      parentPort.postMessage({id,a:rate(a)});
    }catch(e){parentPort.postMessage({id,error:String(e.stack).slice(0,1300)})}
  });
}else{
  const total=Number(process.env.THREADS??5);
  let state=Number(process.env.FIT_SEED??345631232);
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  const jitter=()=>2*random()-1,normal=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  const starts=[initial.cfg];
  for(const radius of [.001,.003,.012,.022,.04,.06])for(let j=0;j<5;j++){
     const z={...initial.cfg};
     z.x+=jitter()*radius;z.y+=jitter()*radius;z.yaw+=jitter()*radius*.37;starts.push(z);
  }
  await writeFile(new URL(name+'-starts.json',root),JSON.stringify(starts));
  let rid=0,finished=0,failed=false;
  const queue=[],workers=[];
  const work=w=>{
    if(w.task||!queue.length)return;
    const job=w.task=queue.shift();w.postMessage(job.payload);
  };
  const schedule=(idx,w,end,check=false)=>new Promise((resolve,reject)=>{
    queue.push({payload:{id:rid++,idx,w,end,check},resolve,reject});for(const worker of workers)work(worker);
  });
  for(let i=0;i<total;i++){
    const w=new Worker(new URL(import.meta.url),{workerData:{starts},argv:process.argv.slice(2)});
    workers.push(w);
    w.on('message',({id,a,error})=>{
      const job=w.task;assert.equal(id,job.payload.id);finished++;
      if(error)job.reject(new Error(error));else job.resolve(a);
      w.task=null;work(w);
    });
    w.on('error',error=>{if(!failed){failed=true;console.error(error);process.exitCode=1}w.task?.reject(error)});
  }
  const fitness=(results)=>{
    const scores=results.map(a=>a.score).sort((a,b)=>a-b);
    const wins=results.filter(a=>a.held>.35).length;
    return .65*mean(scores)+.35*mean(scores.slice(0,Math.ceil(.5*scores.length)))+3.5*wins/scores.length;
  };
  const evaluate=async(rows,ids,end,check=false)=>{
    await Promise.all(rows.map(async row=>{
      const arr=await Promise.all(ids.map(i=>schedule(i,row.weights,end,check)));
      row.score=fitness(arr);row.results=arr;row.wins=arr.filter(a=>a.held>.35).length;
    }));
    rows.sort((a,b)=>b.score-a.score);return rows;
  };
  const make=(w,rate=.055)=>{
    const part=random()<.45?Math.floor(random()*10):-1,arms=random()<.43;
    return w.map((v,k)=>{
      const g=Math.floor(k/handFeatures);
      return part>=0&&g!==part||arms&&g>3||random()<.48?v:clamp(v+normal()*rate,-3.5,3.5);
    });
  };
  try{
    const wall=Date.now();
    const candidates=[initial,await read('grasp2')].map(a=>({weights:a.weights}));
    const hold=[0,2,4,6,9,12,13,15,17,21,23,27];
    const describe=a=>[+a.score.toFixed(3),a.wins,a.results.length,+(a.results[0]?.held??0).toFixed(3)];
    await evaluate(candidates,hold,9,true);
    console.log('verified',finished,candidates.map(describe));
    let elite=candidates[0],pool=candidates.slice();
    for(let gen=0;gen<n;gen++){
      const draw=()=>pool[Math.floor(random()**1.48*pool.length)].weights;
      const arr=pool.map(a=>({weights:a.weights}));
      while(arr.length<22){
        const parent=draw(),b=draw();
        const w=random()<.26?parent.map((x,k)=>.5*(x+b[k])):parent;
        arr.push({weights:make(w,Math.pow(10,-3+random()*2.08))});
      }
      const choose=(begin,size)=>begin+Math.floor(random()*size);
      const ids=[0,choose(1,5),choose(6,5),choose(11,5),choose(16,10)];
      await evaluate(arr,ids,5.45);
      const batch=[elite,...arr.slice(0,7),arr[8+choose(0,10)]];
      const survivors=[...new Map(batch.map(z=>[z.weights,{weights:z.weights}])).values()];
      await evaluate(survivors,ids,8.88);
      pool=survivors.slice(0,5);
      const finalists=pool.slice(0,2).filter(a=>a.weights!==elite.weights);
      await evaluate(finalists,hold,9);
      for(const a of finalists)if(a.score>elite.score&&a.results[0].held>.35&&a.wins>=elite.wins){
        elite={...a,gen};
        await writeFile(new URL(name+'.json',root),JSON.stringify({...initial,...elite,source,hold,gen}));
      }
      if(!pool.some(a=>a.weights===elite.weights))pool.push(elite);
      console.log(gen,finished,Math.round((Date.now()-wall)/1000),describe(elite),finalists.map(describe));
    }
    await writeFile(new URL(name+'-pool.json',root),JSON.stringify(pool));
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
