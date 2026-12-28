import {initialize,workerOptions} from './startup.mjs';
// Counterfactual. Same runner slot, rolling motor state, floor, neighbours,
// goals, measurement windows and seed. Only surge permission is toggled.
import {Worker,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {checkStart,checkEnd,laboratory,encode,modes} from './siege.mjs';
import {extraRigs,bigRigs,mixedRigs} from '../src/packIntent.ts';

export function paired(h,seed,seconds=8,detail=false,reference){
  const n=h.actors.length,dt=h.spec.control_dt,k=h.surge.index,len=Math.round(seconds/dt),s=h.pack.sims;
  function roll(enabled){
    h.surge.enabled=enabled;h.reset(seed);
    if(!enabled)h.measureWalk();
    const start=checkStart(h),q0=h.pack.data.qpos.slice(),traits=h.intents?.wild?.type.slice();
    const data=Array.from({length:len+1},()=>[]);
    const count=Array(n).fill(0),force=Array(n).fill(0);
    for(let t=0;t<=len;t++){
      if(t)h.tick();
      const row=data[t],q=h.pack.data.qpos;
      for(let i=0;i<n;i++){
        const p=s[i].posture();
        row.push([q[s[i].rootQ],q[s[i].rootQ+1],q[s[i].rootQ+2],p.low&&!s[i].crawler,p.up&&!s[i].crawler]);
        if(t)count[i]+=Number(p.up);
        if(t%10===1)force[i]=Math.max(force[i],s[i].effort().power);
      }
    }
    checkEnd(h);
    assert(force.every(f=>f>0));
    const r=h.burst.stats(),tower=h.trial.stack.stats(),lift=h.trial.bestLift;
    assert(Math.abs(r.moved-(data[len][k][0]-data[0][k][0]))<1e-6);
    return {r,start,q0,traits,data,power:force[k],result:{
      peak:r.peak,air:r.air,longest:r.longest,moved:r.moved,first:r.first,count:r.hits.length,
      endY:data[len][k][1],finish:data[len][k][4],passed:r.passed,scatter:r.scatter,falls:r.falls,down:r.down,downAt:r.downAt,up:Math.min(seconds,count[k]*dt),
      upright:r.hits.filter(v=>v.up).length,low:data[len].filter(v=>v[3]).length,
      hit:h.trial.strike,stack:tower.peak,climb:{peak:lift.lift,who:lift.i,on:lift.on,at:lift.t,foot:tower.teenPeak,bases:tower.teenBases,steps:tower.steps}}};
  }
  const on=roll(true),off=reference?.get(seed)??roll(false);
  // A training cache is local to one immutable crowd and horizon.
  if(reference&&!reference.has(seed)){
    if(reference.size>=16)reference.delete(reference.keys().next().value);
    reference.set(seed,off);
  }
  assert.equal(on.start,off.start);assert.deepEqual(on.q0,off.q0);assert.deepEqual(on.traits,off.traits);
  const impacts=[];
  // Compare the same walker over the same interval around the qualifying
  // impulse. The walk control need not arrive or touch anyone in that window.
  for(const {i,t,up,part,ix,iy,pushX,pushY,armY,arm,skull} of on.r.hits){
    const at=Math.max(0,Math.ceil(t/dt-1e-8)-1),end=at+43;
    if(!up||end>len)continue;
    const measure=(sample)=>{
      const pre=sample.data[at][i],y=pre[1];
      let lateral=0,low=false,forward=0;
      for(let u=at+1;u<=end;u++){
        const p=sample.data[u][i];
        if(Math.abs(p[1]-y)>Math.abs(lateral))lateral=p[1]-y;
        forward=Math.max(forward,p[0]-pre[0]);low||=p[3];
      }
      return {lateral,forward,low,up:pre[4]};
    };
    const active=measure(on),walker=measure(off);
    impacts.push({i,t,part,ix,iy,pushX,pushY,armY,arm,skull,active,walker});
  }
  const both=impacts.filter(hit=>hit.walker.up&&hit.active.up);
  const reduce=key=>({
    side:both.reduce((sum,r)=>sum+Math.abs(r[key].lateral),0),
    dispersed:both.filter(r=>Math.abs(r[key].lateral)>=.22).length,
    low:both.filter(r=>r[key].low).length,
    forward:both.reduce((sum,r)=>sum+r[key].forward,0)
  });
  // Fix a second cohort *before* moving. Turnover, missed tackles and
  // already-unstable targets must not disappear from this comparison.
  const q=on.data[0],dist=i=>Math.hypot(q[i][0]-q[k][0],q[i][1]-q[k][1]);
  const near=q.map((_,i)=>i).filter(i=>i!==k&&!s[i].crawler)
    .sort((a,b)=>dist(a)-dist(b)||a-b).slice(0,6);
  const group=run=>{
    const first=Math.min(75,len),end=Math.min(225,len);
    let drift=0,count=0,forward=0,low=0,peakSpeed=0;
    for(const i of near){
      const [x,y]=run.data[first][i];
      let side=0,down=false,speed=0;
      for(let j=first+1;j<=end;j++){
        const p=run.data[j][i];
        side=Math.max(side,Math.abs(p[1]-y));down||=p[3];
        if(j>=first+10)speed=Math.max(speed,Math.abs(p[1]-run.data[j-10][i][1])/(10*dt));
      }
      low+=+down;drift+=side;count+=+(side>=.22);peakSpeed+=speed;
      forward+=run.data[end][i][0]-x;
    }
    const direct=run.r.hits.filter(v=>v.up&&v.t<=seconds-.25);
    const sum=f=>direct.reduce((a,h)=>a+f(h),0);
    return {drift,count,low,forward,peakSpeed,passing:run.r.passed,
      push:sum(h=>Math.abs(h.pushY)),arm:sum(h=>Math.abs(h.armY)),strong:sum(h=>+(Math.abs(h.pushY)>=18)),
      forehead:sum(h=>h.skull),n:direct.length};
  };
  const deltaAt=(u)=>on.data[u][k][0]-off.data[u][k][0];
  const report={seed,n,seconds,start:on.start,on:on.result,off:off.result,dual:both.length,
    cohort:{near,on:group(on),off:group(off)},advance:deltaAt(Math.min(len,250)),active:reduce('active'),walker:reduce('walker'),
    ...detail?{impacts,power:[on.power,off.power]}:{}};
  return report;
}
if(workerData?.surgePair){
  const lab=await initialize(laboratory);
  let world,key;
  parentPort.on('message',async task=>{
    if(!task){world?.dispose();parentPort.close();return}
    const {n,mode,seed,seconds,detail,brace,dense=true,field,weights,pace,reserve=false,senseFeet=false,fit,mixed=false}=task;
    const focus=JSON.stringify([n,mode,brace,dense,field,weights,pace,reserve,senseFeet,fit,mixed]);
    if(key!==focus){
      world?.dispose();
      if(weights)assert(/^[a-zA-Z0-9-]+$/.test(weights));
      const reflex=weights?JSON.parse(await readFile(new URL('../../evidence/surge/'+weights+'.json',import.meta.url))).weights:undefined;
      world=await lab({mode,field,reflex,reserve,senseFeet,fit,assembly:n>11?[0,1,2,3,4,5,6,7,8,9,10,...(n===47?bigRigs:mixed?mixedRigs:extraRigs)]:undefined,
        dense,policy:brace?'platform':'lift',brace,surge:'run'});
      assert.equal(n,world.actors.length);
      if(pace){
        assert(/^[a-zA-Z0-9-]+$/.test(pace));
        const record=JSON.parse(await readFile(new URL('../../evidence/surge/'+pace+'.json',import.meta.url)));
        world.surge.net={...world.surge.net};
        for(const k of ['boost','reflex','target','gain','on','scale'])world.surge.net[k]=record[k];
      }
      key=focus;
    }
    parentPort.postMessage({mode,dense,field,pace,weights,reserve,fit,mixed,senseFeet,brace:!!brace,...paired(world,seed,seconds,detail)});
  });
  parentPort.postMessage(null);
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const {threads=5,seeds=[3708195,3453730],models=['cell66','tangle'],sizes=[11,23],...opts}=JSON.parse(process.argv[2]||'{}');
  const tasks=sizes.flatMap(n=>(models==='all'?modes:models).flatMap(mode=>seeds.map(seed=>({mode,n,seed,...opts}))));
  await Promise.all(Array.from({length:Math.min(threads,tasks.length)},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),workerOptions({surgePair:true}));
    w.on('message',msg=>{if(msg)console.log(encode(msg));w.postMessage(tasks.shift()??null)});
    w.on('error',reject);w.on('exit',code=>code===0?resolve():reject(Error(String(code))));
  })));
}
