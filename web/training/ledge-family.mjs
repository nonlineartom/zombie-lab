// One set of motor weights evaluated on families of fresh gravity-settled
// starts. Fork only before the policy activates, and cross-check from tick 0.
// Each worker owns one physics heap. Starts are paired for all competitors.
import {parentPort,workerData,Worker} from 'node:worker_threads';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {handFeatures,handWeights} from '../src/handSupport.ts';
import {read,root,ledgeLab} from './ledge.mjs';

const cap=(x,max=1)=>Math.max(0,Math.min(max,x));
const mean=x=>x.reduce((s,a)=>s+a,0)/x.length;
function score(a,recovery){
  if(!a)return {q:-6};
  // Score sustained support and progress while the torso is clear. No
  // joint targets, phases or requirements on the order of contact.
  const pressed=Math.min(1,a.driveTime/.095,a.motorNs/9,a.armJ/1.5);
  const palm=pressed*(1+1.35*cap(a.driveRise*9)+.72*cap(a.driveTravel*5));
  const advance=2.4*cap(a.stableTop+1.25,2.65)+1.6*cap(a.mount+1.12,2.63)+
    1.65*cap(a.braced+.44,1.95)+1.12*cap(a.crest*2.5);
  const penalty=.12*cap(a.peak-20,25)+.28*cap(a.force-2.8,7)+.80*cap(a.stun*200);
  const crossed=cap(a.stableDeck*5)+cap(a.top*3)+2*cap(a.held/.4);
  const lifted=cap(a.upright+.63,2.9)+1.7*cap(a.clear+.55,2.9)+1.5*cap(a.maxZ*1.8);
  const resume=1.35*cap(a.maxX+.62,1.28)+4*cap(a.top*3)+8*cap(a.held/.42)+cap(a.feet*3);
  const q=(recovery?.27*advance+1.45*palm+lifted+resume:advance+palm+2.6*crossed)+.5*cap(a.loaded.length,3)-penalty+
    (a.hit&&a.held>.18?1.5:0)+1.1*cap(a.stableHeight*3);
  assert.ok(Number.isFinite(q));
  return {q,h:a.held,x:a.stableX,z:a.stableHeight,m:a.mount,c:a.braced,l:a.loaded.length,
    s:a.stun>0,p:a.driveTime,d:a.driveRise,j:a.armJ,deck:a.stableDeck,t:a.t};
}

if(parentPort){
  const {opts,seconds}=workerData,lab=await ledgeLab(opts);
  assert.equal(lab.h.cast[0].id,'hoodie_teen');
  const points=new Map();
  parentPort.on('message',({seed,rows,verify})=>{
    try{
      if(!points.has(seed))points.set(seed,lab.branch(true,seed));
      const p=points.get(seed);
      const results=rows.map((w,i)=>{
        const a=p?.roll(w,seconds,true);
        if(verify&&i===0&&a){
          lab.reset(w,seed);
          const b=lab.run(seconds,true);
          assert.deepEqual(a,b);
        }
        return score(a,!opts.uprightOnly);
      });
      parentPort.postMessage({results});
    }catch(e){parentPort.postMessage({error:String(e.stack).slice(0,950)})}
  });
}else{
  const [name,source='first-teen',config='{}']=process.argv.slice(2);
  const input=JSON.parse(config);
  const {threads=6,generations=18,width=16,range=2.61,gate=.046,height,
    seedsPerWorker=8,seconds=6.1,recovery=false,rng=792688,initial=['first-teen','balance1','grasp55','mount51']}=input;
  assert.ok(threads>=2&&threads<=16&&width>=8&&generations>0&&seedsPerWorker>=4);
  const base=await read(source),cfg={...base.cfg,height:height??base.cfg.height};
  assert.equal(cfg.active,5);
  const opts={cfg,gate,range,allowRecovery:recovery?5.4:1.2,uprightOnly:!recovery,forkLimit:seconds};
  let state=rng;
  const u=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const draw=n=>Math.floor(n*u());
  const normal=()=>Math.cos(2*Math.PI*u())*Math.sqrt(-2*Math.log(1-u()));
  const seeds=Array.from({length:threads*seedsPerWorker},()=>{u();return state});
  const workers=Array.from({length:threads},()=>new Worker(new URL(import.meta.url),{workerData:{opts,seconds}}));
  let done=0;
  const run=(worker,job)=>new Promise((resolve,reject)=>{
    const failed=e=>{worker.off('message',answer);reject(e)};
    const answer=({results,error})=>{
      worker.off('error',failed);
      if(error)return reject(Error(error));done+=results.length;resolve(results);
    };
    worker.once('message',answer);worker.once('error',failed);worker.postMessage(job);
  });
  const evaluate=async(rows,ids,verify=false)=>{
    const panel=await Promise.all(workers.map(async(w,j)=>{
      const part=[];
      for(const i of ids[j])part.push(await run(w,{seed:seeds[i*threads+j],rows,verify}));
      return part;
    }));
    const fields=panel.flat();
    return rows.map((weights,k)=>{
      const cases=fields.map(p=>p[k]);
      const q=cases.map(z=>z.q).sort((a,b)=>a-b);
      const held=cases.filter(a=>a.h>=.4).length;
      const fit=.73*mean(q)+.17*mean(q.slice(0,Math.ceil(q.length*.6)))+.10*mean(q.slice(-Math.ceil(q.length*.3)))+2.0*held/cases.length;
      const best=cases.reduce((a,b)=>b.q>a.q?b:a);
      return {weights,fit,held,best,cases};
    }).sort((a,b)=>b.fit-a.fit);
  };
  const mutate=(a,b)=>{
    const band=draw(10),mode=draw(5),step=10**(-2.15+1.74*u()),blend=u()<.2?u():0;
    return a.map((v,k)=>{
      const row=Math.floor(k/handFeatures);
      if(mode===0&&row!==band||mode===1&&row>=4||mode===2&&row<4||u()<.52)return v;
      return Math.max(-3.25,Math.min(3.25,(1-blend)*v+blend*b[k]+step*normal()));
    });
  };
  const log=a=>[+a.fit.toFixed(3),a.held,a.cases.length,a.cases.filter(x=>x.p>.07).length,
    a.cases.filter(x=>x.s===false).length,+a.best.q.toFixed(3)];
  const start=Date.now(),zero=Array(handWeights).fill(0);
  const fixed=workers.map(()=>[0,1,2]);
  const archive=new Map(),retain=a=>{
    const k=a.best;
    const cell=[Math.round(k.x*3),Math.round(k.z*6),Math.round(cap(k.p*4)*2),k.s].join('/');
    if(!archive.has(cell)||a.fit>archive.get(cell).fit)archive.set(cell,a);
  };
  const save=async(g,a)=>writeFile(new URL(name+'.json',root),JSON.stringify({
    ...opts,weights:a.weights,generation:g,fit:a.fit,held:a.held,input,source,rng,seeds,cases:a.cases}));
  try{
    const inits=await Promise.all(initial.map(async id=>(await read(id)).weights));
    const base=await evaluate([zero,...inits],fixed,true);
    console.log('start',base.map(log));
    let elite=base[0],pool=base.map(a=>a.weights);
    await save(-1,elite);
    for(let gen=0;gen<generations;gen++){
      const ids=workers.map(()=>[3+draw(seedsPerWorker-3)]);
      const rows=[...new Set([elite.weights,...pool])];
      if(archive.size)rows.push([...archive.values()][draw(archive.size)].weights);
      const pick=()=>pool[Math.floor(u()**1.45*pool.length)];
      while(rows.length<width)rows.push(mutate(pick(),pick()));
      const round=await evaluate(rows,ids);
      for(const a of round.slice(0,4))retain(a);
      pool=round.slice(0,5).map(a=>a.weights);
      const contenders=pool.filter((w,i)=>w!==elite.weights&&pool.indexOf(w)===i).slice(0,2);
      const qualified=await evaluate(contenders,fixed);
      if(qualified[0].fit>elite.fit){
        elite=qualified[0];await save(gen,elite);
      }
      if(!pool.includes(elite.weights))pool.push(elite.weights);
      console.log(gen,done,Math.round((Date.now()-start)/1000),archive.size,log(round[0]),log(elite));
    }
    await evaluate([elite.weights],fixed,true);
    await writeFile(new URL(name+'-finalists.json',root),JSON.stringify({pool,archive:[...archive.values()]}));
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
