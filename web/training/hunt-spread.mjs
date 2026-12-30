// Causal district test. The distant walkers get identical starting
// positions and target paths in each condition. Disable one kind of
// sender at the receiving edge, with the original motion and sound
// observation systems intact. The articulated pool is excluded here.
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district,waveHalf} from '../src/district.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {rallyWeights as rally} from '../src/rallyWeights.ts';
import {personas} from '../src/persona.ts';
import {mean,differences,rounded} from './matched.mjs';
import {batch} from './pack-search.mjs';

const modes=['live','quiet','withoutCallers','shuffle'];
const paths=['cross','turn','reverse'];
const fields=(xs,f)=>Object.fromEntries(xs.map(k=>[k,f(k)]));
function route(t,pattern,way){
  // Stay in the clear central lane even when the target reverses.
  if(pattern==='turn')return [way*4.3*Math.sin(.43*t),3.5*(1-Math.cos(.43*t))];
  if(pattern==='reverse')return [way*(t<3?t*1.7:t<5.5?5.1:5.1-(t-5.5)*1.78),Math.sin(1.13*t)];
  return [way*(t-6)*1.25,2.6*Math.sin(.65*t)];
}
function run({seed,n,mix,pattern,way},mode){
  const config={steering,rally,mix,quiet:mode==='quiet',shuffle:mode==='shuffle'?1:0};
  const f=new CrowdFlow(n,seed,district,true,true,true,true,n>2000?waveHalf:50,undefined,config,23);
  const m=f.hunt,g=f.swarm.flock;
  if(mode==='withoutCallers'){
    const hear=m.peer.bind(m);
    m.peer=(i,j,weight)=>{if(m.roles[j]!==2)hear(i,j,weight)};
  }
  const start={x:f.x.slice(),y:f.y.slice(),rig:f.rig.slice()};
  const x=f.x.slice(),y=f.y.slice(),alerted=new Uint8Array(n),reached=new Uint8Array(n);
  const roles=personas.map(()=>({count:0,speed:0,advance:0,fast:0,pressure:0,
    lateral:0,heard:0,calling:0,signal:0,near:0}));
  for(let k=0;k<360;k++){
    const [px,py]=route(k/30,pattern,way);
    f.step(1/30,px,py);
    if(k%6!==5)continue;
    for(let i=0;i<n;i++){
      const dx=px-x[i],dy=py-y[i],d=Math.max(.01,Math.hypot(dx,dy));
      const vx=(f.x[i]-x[i])*5,vy=(f.y[i]-y[i])*5;
      x[i]=f.x[i];y[i]=f.y[i];
      if(k<30)continue;
      const a=roles[m.roles[i]],speed=Math.hypot(vx,vy);
      a.count++;a.speed+=speed;a.advance+=(dx*vx+dy*vy)/d;a.pressure+=g.pressure[i];
      a.fast+=+(speed>.87);a.lateral+=Math.abs(dx*vy-dy*vx)/d;
      a.heard+=+(m.heard[i]>.2);a.calling+=+(m.call[i]>.55);a.signal+=m.call[i];
      if(m.heard[i]>.2)alerted[i]=1;
      if(d<6){reached[i]=1;a.near++}
    }
  }
  assert.ok(x.every(Number.isFinite)&&y.every(Number.isFinite));
  if(config.quiet)assert.ok(alerted.every(v=>v===0));
  const keys=Object.keys(roles[0]).filter(k=>k!=='count');
  const count=roles.reduce((s,a)=>s+a.count,0);
  const summary=fields(keys,k=>roles.reduce((s,a)=>s+a[k],0)/count);
  summary.everHeard=mean(alerted);summary.withinSix=mean(reached);
  summary.callerShare=roles[2].calling/Math.max(1,roles.reduce((s,a)=>s+a.calling,0));
  for(const a of roles){
    assert.ok(a.count>0);
    for(const k of keys)a[k]/=a.count;
  }
  summary.fastMargin=roles[1].speed-mean([roles[0].speed,roles[2].speed,roles[3].speed]);
  return {summary,roles,x,y,start,ids:m.roles};
}
function trial(scene){
  const live=run(scene,'live');
  const {summary,roles}=live;
  const result={...scene,summary,roles};
  for(const mode of modes.slice(1)){
    const b=run(scene,mode);
    assert.deepEqual(live.start,b.start,'different initial crowd');
    if(mode!=='shuffle')assert.deepEqual(live.ids,b.ids);
    let distance=0,overHalf=0,changed=0;
    for(let i=0;i<scene.n;i++){
      const d=Math.hypot(b.x[i]-live.x[i],b.y[i]-live.y[i]);
      distance+=d;overHalf+=+(d>.5);changed+=+(live.ids[i]!==b.ids[i]);
    }
    const n=scene.n;
    result[mode]={comparison:b.summary,metres:distance/n,overHalf:overHalf/n,changed:changed/n};
  }
  return result;
}
if(workerData?.type==='hunt-spread'){
  parentPort.on('message',tasks=>{if(!tasks){parentPort.close();return}parentPort.postMessage(tasks.map(trial))});
}
function analyse(group){
  const keys=Object.keys(group[0].summary);
  const aggregate=read=>fields(keys,k=>mean(group.map(r=>read(r)[k])));
  const live=aggregate(r=>r.summary);
  const byRole=fields(personas,role=>{
    const i=personas.indexOf(role);
    return fields(Object.keys(group[0].roles[i]),k=>mean(group.map(r=>r.roles[i][k])));
  });
  const modesData=fields(modes.slice(1),mode=>({
    mean:aggregate(r=>r[mode].comparison),
    endpoint:fields(['metres','overHalf','changed'],k=>mean(group.map(r=>r[mode][k]))),
    liveMinus:differences(group,fields(keys,k=>r=>r.summary[k]-r[mode].comparison[k])),
  }));
  return {n:group.length,live,byRole,...modesData};
}
if(isMainThread&&import.meta.main){
  const [out='results/spread.json',count='12',sizes='977,5977',first='38161287']=process.argv.slice(2);
  const trials=+count;
  assert.ok(trials>1);
  const lab=batch(import.meta.url,'hunt-spread',+(process.env.JOBS||3),{});
  const results=[];
  try{
    for(const n of sizes.split(',').map(Number)){
      for(const mix of ['mixed','wild']){
        const tasks=Array.from({length:trials},(_,i)=>({n,mix,seed:+first+43*i,
          pattern:paths[i%paths.length],way:i%2?1:-1}));
        const rows=await lab.run(tasks),report=analyse(rows);
        assert.ok(report.live.everHeard>0&&report.quiet.endpoint.overHalf>0);
        console.log(n,mix,'m/s',report.live.advance,'quiet',report.quiet.mean.advance,
          'muted callers',report.withoutCallers.mean.advance,'caller share',report.live.callerShare);
        results.push({walkers:n,mix,report,rows});
        await writeFile(out,JSON.stringify({seconds:12,first:+first,results},rounded)+'\n');
      }
    }
  }finally{await lab.close()}
}
