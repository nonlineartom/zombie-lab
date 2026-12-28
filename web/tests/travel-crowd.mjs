// Compare the two integrated steering paths. No rendering or near-tier solver.
// From web/: node tests/travel-crowd.mjs
import {strict as assert} from 'node:assert';
import {cpus} from 'node:os';
import {writeFile} from 'node:fs/promises';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {WithoutPressure} from './travel-ablation.mjs';
import {district} from '../src/district.ts';
const dt=1/30,steps=900,warmup=60;
const targets=[{seed:42,moving:false},{seed:17,moving:true},{seed:81,moving:true}];
const out=new URL('../../evidence/travel/crowd.json',import.meta.url);
const round=x=>Number(x.toFixed(4));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const percentile=(sorted,f)=>sorted[Math.ceil(f*sorted.length)-1];
const radial=f=>f.x.reduce((sum,x,i)=>sum+Math.hypot(x,f.y[i]),0)/f.count;
const near=Array.from({length:11},(_,i)=>({
  x:1.95*Math.cos(i*2*Math.PI/11),y:1.95*Math.sin(i*2*Math.PI/11),
  radius:(i===10||i===4) ? .65 : .4
}));
const offsets=[0,1,-1,104,-104,105,-105,103,-103];
const grid=new Int32Array(104*104);
function trial(total,seed,learned,Flow=CrowdFlow){
  const n=total-near.length,f=new Flow(n,seed,district,learned);
  assert.equal(f.learned,learned);
  return {f,start:radial(f),times:[],next:new Int32Array(n),seen3:new Uint8Array(n),seen6:new Uint8Array(n),
    samples:0,count3:0,count6:0,peak3:0,peak6:0,maxOverlap:0,severe:0,pairs:0,nearIntrusions:0,
    maxNearOverlap:0,minPlayerGap:Infinity,maxWallOverlap:0};
}
// Use an independent one-metre grid to measure residual pair penetration.
// Only samples every 0.5 seconds. Outside timed regions.
function inspect(run,px,py){
  const {f,next}=run,{count,x,y,radius,phase,yaw}=f;
  grid.fill(-1);
  run.samples++;
  let count3=0,count6=0;
  for(let i=0;i<count;i++){
    const a=x[i],b=y[i],r=radius[i];
    assert.ok(Number.isFinite(yaw[i])&&Math.abs(yaw[i])<=Math.PI+1e-6&&phase[i]>=0&&phase[i]<1);
    assert.ok(Math.max(Math.abs(a),Math.abs(b))+r<=50.0001);
    for(const block of district){
      const dx=block.w*.5+r-Math.abs(block.x-a),dy=block.d*.5+r-Math.abs(block.y-b);
      run.maxWallOverlap=Math.max(run.maxWallOverlap,Math.min(dx,dy));
    }
    const range=Math.hypot(a-px,b-py);
    run.minPlayerGap=Math.min(run.minPlayerGap,range-r-.22);
    if(range<3)count3++;
    if(range<6)count6++;
    if(Math.abs(a)<3.5&&Math.abs(b)<3.5)for(const body of near){
      const overlap=body.radius+r-Math.hypot(body.x-a,body.y-b);
      run.maxNearOverlap=Math.max(run.maxNearOverlap,overlap);
      if(overlap>.01)run.nearIntrusions++;
    }
    const cell=52+Math.floor(a)+104*(52+Math.floor(b));
    for(const off of offsets)for(let j=grid[cell+off];j>=0;j=next[j]){
      const dx=x[j]-a,dy=y[j]-b,R=radius[j]+r,d2=dx*dx+dy*dy;
      if(d2<R*R){
        const overlap=R-Math.sqrt(d2);
        run.maxOverlap=Math.max(run.maxOverlap,overlap);
        if(overlap>.001)run.pairs++;
        if(overlap>.01)run.severe++;
      }
    }
    next[i]=grid[cell];grid[cell]=i;
  }
  run.peak3=Math.max(run.peak3,count3);run.peak6=Math.max(run.peak6,count6);
  run.count3+=count3;run.count6+=count6;
}
function step(run,k,px,py){
  const {f,times,seen3,seen6}=run;
  const start=performance.now();
  f.step(dt,px,py,near);
  const ms=performance.now()-start;
  if(k>=warmup) times.push(ms);
  for(let i=0;i<f.count;i++){
    const dx=f.x[i]-px,dy=f.y[i]-py,d2=dx*dx+dy*dy;
    if(d2<9)seen3[i]=1;
    if(d2<36)seen6[i]=1;
  }
  if(k%15===14)inspect(run,px,py);
}
function summarize(run){
  const {f,times,seen3,seen6,samples}=run;
  const count=x=>x.reduce((s,q)=>s+q,0);
  const denom=f.count*samples;
  times.sort((a,b)=>a-b);
  const row={
    meanMs:mean(times),p50Ms:percentile(times,.5),p95Ms:percentile(times,.95),
    gainM:run.start-radial(f),arrived3:count(seen3),arrived6:count(seen6),
    mean3:run.count3/samples,mean6:run.count6/samples,peak3:run.peak3,peak6:run.peak6,
    overlapPairsPer1000:run.pairs/denom*1000,cmPairsPer1000:run.severe/denom*1000,
    maxOverlapCm:run.maxOverlap*100,nearCmPer1000:run.nearIntrusions/denom*1000,
    maxNearOverlapCm:run.maxNearOverlap*100,minPlayerGapCm:100*run.minPlayerGap,maxWallOverlapCm:100*run.maxWallOverlap
  };
  assert.ok(row.minPlayerGapCm>-.01&&row.maxWallOverlapCm<.01&&row.gainM>0);
  return Object.fromEntries(Object.entries(row).map(([k,v])=>[k,round(v)]));
}
const results={cpu:cpus()[0].model,node:process.version,hz:1/dt,steps,warmup,near:near.length,blocks:district.length,results:[]};
for(const total of [1000,6000])for(const target of targets){
  const {seed,moving}=target;
  const legacy=trial(total,seed,false),ablation=trial(total,seed,true,WithoutPressure),fitted=trial(total,seed,true);
  const group=[legacy,ablation,fitted];
  for(let k=0;k<steps;k++){
    // A fixed bottleneck and a moving goal past eleven stationary exclusion
    // disks. Rotate run order each tick to spread any scheduling stalls.
    const t=k*dt,px=moving?5*Math.sin(t*.47):0,py=moving?4.1*Math.sin(t*.28):0;
    for(let j=0;j<group.length;j++)step(group[(k+j)%group.length],k,px,py);
  }
  const row={total,...target,reference:summarize(legacy),before:summarize(ablation),travel:summarize(fitted)};
  console.log(row);results.results.push(row);
}
await writeFile(out,JSON.stringify(results,null,2)+'\n');
