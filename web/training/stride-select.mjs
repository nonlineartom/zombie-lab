// Calibrate a learned stride for the exported pursuit gait. Evaluate a
// family of throttle gains on identical 16 s yard runs. Spacing stays at
// full gain. An unscaled stride and two comparison controllers are included.
import {readFile,writeFile} from 'node:fs/promises';
import {Worker,workerData,parentPort,isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {laboratory,summarize} from './hunt-yard.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {attackWeights as attack} from '../src/attackWeights.ts';

const rounded=(_,x)=>typeof x==='number'?+x.toFixed(7):x;
export function calibrate(weights,throttle,press=0,temper=0){
  return weights.map((v,j)=>j>=18?v:
    throttle*v + (j===1?press:0)+(j>=14?temper*[.16,.22,-.12,.04][j-14]:0));
}
const variants=[
  ['raw',null],['baseline',null],['space',0],['light',.22],['half',.48],['full',1],
  ['press',.48,.48,1],['brake',.78,.68,1],
];
export function rank(r){
  const speed=r.roles.map(q=>q.advance);
  const margin=speed[1]-(speed[0]+speed[2]+speed[3])/3;
  return 2*r.threat + r.pincer + .6*r.nearby + 1.45*r.hit + .04*r.damage
    +.48*r.attackers + .28*r.reached + 10*Math.min(.90,r.upright)
    -.065*r.falls + 1.65*Math.min(.16,margin);
}
if(workerData?.type==='stride-select'){
  const {options,jobs,entries}=workerData;
  const lab=await laboratory(options);
  try{
    for(const job of jobs){
      let start;
      const rows=entries.map(([name,weights])=>{
        const {initial,row}=lab.run({...job,mode:weights?'hunt':name,weights});
        if(start)assert.deepEqual(initial,start,'unmatched yard');
        start=initial;
        return {...row,mode:name};
      });
      parentPort.postMessage(rows);
    }
  }finally{lab.close()}
}
if(import.meta.main&&isMainThread){
  const [checkpoint,out,number='48',first='530001']=process.argv.slice(2);
  const load=async p=>JSON.parse(await readFile(p,'utf8'));
  const model=await load(checkpoint),entries=variants.map(([name,g,...rest])=>
    [name,g===null?null:calibrate(model.weights,g,...rest)]);
  const options={rush:await load('public/hunt-rush.json'),attack,stride:model.weights,
    strike:process.env.STRIKE?await load(process.env.STRIKE):undefined};
  const release=!!process.env.RELEASE;
  if(release){
    const live=liveHunt({mix:'mixed',shuffle:0,quiet:false});
    options.strike=live.strike;options.lunges=live.lunges;options.trail=live.trail;
  }
  const n=+number,count=Math.min(n,+(process.env.JOBS||3));
  const jobs=Array.from({length:n},(_,i)=>({seed:+first+37*i,guard:i%2===0,scatter:i%4>=2,seconds:16}));
  const rows=[];
  const tasks=Array.from({length:count},async (_,i)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{type:'stride-select',options,entries,
      jobs:jobs.filter((_,k)=>k%count===i)}});
    w.on('message',r=>{rows.push(...r);console.log(rows.length,'/',n*entries.length,r[0].seed)});
    assert.equal((await once(w,'exit'))[0],0);
  });
  await Promise.all(tasks);
  assert.equal(rows.length,n*entries.length);
  rows.sort((a,b)=>a.seed-b.seed);
  const results=summarize(rows);
  for(const [name,r] of Object.entries(results)){
    r.score=rank(r);
    console.log(name,...['hit','damage','reached','falls','upright','threat','pincer','score'].map(k=>+r[k].toFixed(3)));
  }
  const eligible=entries.filter(([name,w])=>w&&results[name].upright>=results.baseline.upright)
    .sort(([a],[b])=>results[b].score-results[a].score);
  const [selected,weights]=eligible[0]??['raw',null];
  console.log('Selected',selected);
  await writeFile(out,JSON.stringify({n,first:+first,step:model.step,release,router:!!options.strike,
    variants,results,selected,weights},rounded,2)+'\n');
}
