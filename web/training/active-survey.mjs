// Paired transfer test. Generate held-out layouts before sampling the policy,
// then give each training stage the exact same initial state. Report the
// selected approach stratum separately from completely shuffled groups.
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {readFile,writeFile} from 'node:fs/promises';
import {resources} from './evaluate.mjs';
import {closeStarts} from '../src/platform.ts';
import {ActiveClimb} from '../src/activeClimb.ts';
import assert from 'node:assert/strict';
const [file='active-survey',cfgString='{}']=process.argv.slice(2);
const {n=96,front=64,first=290239400,threads=5,seconds=8,extra=[]}=JSON.parse(cfgString);
const root=new URL('../../evidence/reach/',import.meta.url);
const load=async(file,path=new URL('../public/',import.meta.url))=>JSON.parse(await readFile(new URL(file+'.json',path)));
const asset=await load('active-climb');
const [mj,assets]=await resources();
const ids=assets.cast.map(m=>m.id);
const stream=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
assert.equal(ids.indexOf('hoodie_teen'),5);
assert.equal(ids.indexOf('legless'),4);
const accepted=(v)=>{
  const {spawns,player}=closeStarts(ids,stream(v));
  const a=spawns[5],b=spawns[4];
  return Math.abs(a.y-player.y)<=.35&&a.x>=-3.1&&b.x>a.x&&Math.abs(b.y-a.y)<.45;
};
const trials={original:asset,live:asset};
for(const x of extra){
  const {cfg,weights}=await load(x,root);
  assert.equal(cfg.base,asset.base);assert.equal(cfg.height,asset.height);
  const {gate,range,sensor}=cfg;
  trials[x]={...asset,layers:[...cfg.pre,{weights,gate,range,sensor}]};
}
if(workerData){
  const a=(await load('platform')).weights,b=(await load(asset.base)).weights;
  const worlds=Object.entries(trials).map(([key,t])=>[key,new ActiveClimb(mj,assets,t,key==='original',a,b)]);
  function sample(w,seed){
    w.reset(seed);
    const {pack,trial}=w,i=5,s=pack.sims[i],N=pack.sims.length;
    const {spawns,player}=closeStarts(ids,stream(seed));
    assert.equal(w.player.y,player.y);
    for(let j=0;j<11;j++){
      assert.equal(w.actors[j].x,spawns[j].x);
      assert.equal(w.actors[j].y,spawns[j].y);
    }
    let strict=0,foot=0,both=0,standing=0,high=0;
    const active=new Set();
    for(let t=0;t<Math.round(50*seconds);t++){
      w.tick();
      const p=w.reading;
      if(!w.actors[i].up)continue;
      standing+=.02;
      if(p.load>.1){
        foot+=.02;
        if(p.supports.filter(q=>q.load>.10).length>=2)both+=.02;
        if(p.lift>.085)high+=.02;
        for(const q of p.supports)if(q.load>.10)active.add(q.on);
      }
      let largest=.1,link=0;
      for(let j=0;j<N;j++){
        const k=i*N+j;
        if(j===i||trial.core[k]<=largest)continue;
        largest=trial.core[k];link=.02*trial.history.reduce((n,r)=>n+r[k],0);
      }
      if(p.lift>.085&&link>=.034&&s.out===0&&s.pelvisR()[8]>=.34)strict+=.02;
    }
    assert.ok(pack.sims.every(sim=>sim.warningCount()===0)&&pack.data.qpos.every(Number.isFinite));
    return {foot,both,standing,strict,high,peak:w.reading.best,span:w.reading.peak,on:[...active],
      upright:s.posture().up,teen:trial.strike?.i===i,hit:trial.strike?.i??null};
  }
  try{
    for(const {seed,group} of workerData){
      const row={seed,group};
      for(const [name,world] of worlds)row[name]=sample(world,seed);
      parentPort.postMessage(row);
    }
  }finally{worlds.forEach(([,h])=>h.dispose())}
}else{
  assert.ok(threads>=1&&threads<=10);
  const tasks=Array.from({length:n},(_,i)=>({seed:first+i,group:'shuffled'}));
  for(let seed=first+n;tasks.length<n+front;seed++)if(accepted(seed))tasks.push({seed,group:'front'});
  assert.ok(tasks.every(x=>x.seed!==asset.seed));
  const rows=[];
  await Promise.all(Array.from({length:threads},(_,i)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{argv:[file,cfgString],workerData:tasks.filter((_,k)=>k%threads===i)});
    worker.on('error',reject);worker.on('message',r=>{
      rows.push(r);
      if(rows.length%20===0)console.log('paired',rows.length);
    });
    worker.on('exit',s=>s===0?resolve():reject(Error('worker '+s)));
  })));
  rows.sort((a,b)=>a.seed-b.seed);
  assert.deepEqual(rows.map(r=>r.seed),tasks.map(r=>r.seed));
  const totals=[];
  for(const group of ['shuffled','front'])for(const stage of Object.keys(trials)){
    const set=rows.filter(r=>r.group===group).map(r=>r[stage]);
    if(!set.length)continue;
    const count=(k,cut=0)=>set.filter(m=>m[k]>cut).length;
    const r={group,stage,n:set.length,strict:count('strict'),highFoot:count('high'),any:count('foot'),
      over200ms:count('span',.1999),over1s:count('span',.9999),two:count('both'),upright:count('upright'),teen:count('teen'),
      best:Math.max(...set.map(x=>x.peak)),longest:Math.max(...set.map(x=>x.span))};
    totals.push(r);console.log(JSON.stringify(r));
  }
  await writeFile(new URL(file+'.json',root),JSON.stringify({first,n,front,seconds,extra,totals,rows}));
}
