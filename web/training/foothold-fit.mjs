// A shared weight set across different packs. Each seed starts independently
// with ordinary walking. Only the first measured force on a raised foot can
// switch on this sensory layer. Final checks always re-solve the approach.
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {initialize,workerOptions} from './startup.mjs';
import assert from 'node:assert/strict';
import {trainer} from './clutch.mjs';
import {encode} from './siege.mjs';
import {handWeights,handFeatures} from '../src/handSupport.ts';
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
const home=new URL('../../evidence/siege/',import.meta.url);
const sat=x=>Math.max(0,Math.min(1,x));
const mean=l=>l.reduce((v,j)=>v+j,0)/l.length;
const blank=()=>Array(handWeights).fill(0);
if(workerData?.foot){
  const sim=await initialize(()=>trainer(workerData.cfg));
  const reference=sim.roll(blank(),true);
  assert.deepEqual(reference,sim.roll(blank()));
  parentPort.on('message',job=>{
    if(!job){sim.done();parentPort.close();return}
    const r=sim.roll(job.w,job.full);
    parentPort.postMessage(r);
  });
  parentPort.postMessage({reference,from:sim.from});
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,args]=process.argv.slice(2),opts=JSON.parse(args);
  assert(/^[a-zA-Z0-9-]+$/.test(name));
  const {episodes,seconds=1.04,pop=16,gens=40,sigma=.36,gate=.09,range=4.3}=opts;
  const sensor='sole';
  const workers=episodes.map(([mode,seed])=>{
    const w=new Worker(new URL(import.meta.url),workerOptions({foot:true,cfg:{mode,seed,gate,range,seconds,sensor}}));
    const pending=[];
    w.on('error',e=>{throw e});
    const post=(weights,full=false)=>new Promise(ok=>{
      pending.push(ok);w.postMessage({w:weights,full});
    });
    const reference=new Promise(ok=>pending.push(ok));
    w.on('message',r=>pending.shift()(r));
    return {w,reference,post,exit:new Promise(ok=>w.on('exit',ok))};
  });
  const refs=await Promise.all(workers.map(w=>w.reference));
  console.log(encode(refs));
  let seed=opts.rng;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(random()*a.length)];
  const normal=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  const points=r=>4.8*sat((r.solid+.1)/.265)+2.45*sat(r.worked/.24)+2.12*sat(r.held/.65)
    +1.96*sat((r.high+.12)/.265)+1.65*sat((r.max+.04)/.24)+.86*sat(r.load/.83)+
      2.8*sat(r.up/seconds)+1.24*sat(r.front/1.8)+.8*sat((2.7-r.limbGap)/1.6)-.038*r.power/seconds;
  const report=async(w,full=false)=>{
    const rows=await Promise.all(workers.map(a=>a.post(w,full)));
    const values=rows.map((r,i)=>points(r)-points(refs[i].reference));
    const score=mean(values)+.24*Math.min(...values);
    return {w,score,rows};
  };
  const began=Date.now();
  let leader=await report(blank()),elite=[leader],center=leader.w;
  const bank=new Map();
  for(let gen=1;gen<=gens;gen++){
    const population=[leader.w,center];
    while(population.length<pop){
      const base=random()<.32?center:(bank.size&&random()<.23?pick([...bank.values()]):pick(elite)).w;
      const mode=Math.floor(random()*5),row=Math.floor(random()*10);
      const scale=(.08+random()**2)*sigma*(1-.72*gen/gens),density=.14+.63*random();
      population.push(base.map((x,j)=>{
        const i=Math.floor(j/handFeatures);
        if(mode===0&&i>4||mode===1&&i<4||mode===2&&i!==row||random()>density)return x;
        return x+normal()*scale;
      }));
    }
    const tested=await Promise.all(population.map(w=>report(w)));
    for(const r of tested){
      const cell=r.rows.map(x=>x.solid>=.085?2:x.held>.24?1:0).join('');
      if(!bank.has(cell)||bank.get(cell).score<r.score)bank.set(cell,r);
    }
    elite=tested.sort((a,b)=>b.score-a.score).slice(0,4);
    center=center.map((x,i)=>.36*x+.64*mean(elite.map(r=>r.w[i])));
    leader=elite[0];
    if(gen===1||gen%5===0||gen===gens)console.log(encode({gen,elapsed:(Date.now()-began)*.001,cells:bank.size,score:leader.score,
      cm:leader.rows.map(r=>r.solid*100),span:leader.rows.map(r=>r.held),time:leader.rows.map(r=>r.worked)}));
  }
  const repeat=await report(leader.w,true);
  assert.deepEqual(leader,repeat);
  const layers=[{gate,range,sensor,weights:leader.w}];
  await writeFile(new URL(name+'.json',home),JSON.stringify({name,opts,refs,layers,score:leader.score,rows:repeat.rows})+'\n');
  for(const {w} of workers)w.postMessage(null);await Promise.all(workers.map(w=>w.exit));
}
