// Full physics comparison of traffic-aware steering under the same input
// conditions. Use two workers at most. Run from web/ with Node 26.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {cpus} from 'node:os';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import * as T from 'three';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Promotion} from '../src/promotion.ts';
import {district} from '../src/district.ts';
import {Pursuit} from '../src/pursuit.ts';

const root=new URL('../public/',import.meta.url);
const out=new URL('../../evidence/pursuit-flow/',import.meta.url);
// Current measured gait exclusion in CrowdFlow. This is wider than the
// collision disk. Moving a player into this region makes the proxy give way.
const clearance=[.71,.75,.70,.68,1.04,.75,.70,.83,.98,.77,1.16];
const summary=values=>{
  const sorted=values.slice().sort((a,b)=>a-b);
  return {mean:values.reduce((v,x)=>v+x,0)/values.length,p50:sorted[Math.floor(.5*values.length)],p95:sorted[Math.floor(.95*values.length)]};
};
function trial(h,p,{seed,count,seconds,aware,preset}){
  h.reset(seed);p.reset(seed);
  const f=p.flow;
  assert.equal(h.navigator.flow,f,'Promotion reset must expose the current learned flow');
  if(!aware)h.navigator.flow=undefined;
  // Reproduce the wall pressure case observed before adding extra
  // shoulder room. Only the optional pilot clearance penalty is removed.
  if(process.env.WALL_REPRO)h.navigator.pilot.room=()=>2;
  const pilot=[],world=[],population=[];
  // Probe both pilots on exactly the same observations. Advance only their
  // internal course estimates. The real solver is untouched by these probes.
  const probes=[new Pursuit(seed,district,50),new Pursuit(seed,district,50)];
  probes[1].flow=f;
  const cpu=[[],[]];
  const flee=h.navigator.flee.bind(h.navigator);
  h.navigator.flee=(...args)=>{
    const t=performance.now();flee(...args);
    if(h.time>1)pilot.push(performance.now()-t);
  };
  // Fixed chase camera in THREE coordinates for the live promotion checks.
  const lens=new T.PerspectiveCamera(41,16/9,.035,350),matrix=new T.Matrix4();
  const dt=.02,n=Math.round(seconds/dt),stats={seed,count,seconds,aware,preset,flowFrames:0,moving:0,
    pressed:0,fastPressed:0,pressedM:0,plowM:0,travel:0,clearTravel:0,bodyClip:0,
    closeFrames:0,encounters:0,escapes:0,touchFrames:0,sprintFrames:0,nearest:0,peak:0};
  let px=h.player.x,py=h.player.y,start=null,clear=0;
  const trace=[];
  for(let k=0;k<n;k++){
    const a=h.player,x=a.x,y=a.y;
    if(k%3===0){
      lens.position.set(x+1.95,2.3,-y+4.27);lens.lookAt(x,.85,-y);lens.updateMatrixWorld();
      p.camera({clip:matrix.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse).toArray(),follow:-1});
    }
    const now=performance.now();
    h.tick();
    if(k>=50)world.push(performance.now()-now);
    const ds=Math.hypot(a.x-x,a.y-y),speed=ds/dt;
    stats.travel+=ds;stats.peak=Math.max(stats.peak,speed);
    if(speed>1.6)stats.sprintFrames++;
    const contact=h.actors.some(z=>z.touching);
    const nearest=Math.min(...h.actors.map(z=>Math.hypot(a.x-z.x,a.y-z.y)));
    stats.nearest+=nearest/n;
    if(nearest<2)stats.closeFrames++;
    if(contact){
      stats.touchFrames++;clear=0;
      if(start===null){stats.encounters++;start=h.time}
    }
    if(start!==null){
      // 13 consecutive measurements span 12 * 20 ms = 240 ms.
      clear=!contact&&nearest>1.35?clear+1:0;
      if(clear>=13){if(h.time-start<=4)stats.escapes++;start=null}
    }
    let pressed=false,depth=0;
    const due=p.last+1/30<=h.time+1e-6;
    if(due){
      stats.flowFrames++;
      const dx=a.x-px,dy=a.y-py,ds=Math.hypot(dx,dy);
      if(speed>.25)stats.moving++;
      // Compare the player's actual new position with the previous disks
      // before any projection. Charge only motion into the disk, and only
      // once per step even if a whole group yields.
      for(let i=0;i<f.count;i++){
        const u=f.x[i]-a.x,v=f.y[i]-a.y,d2=u*u+v*v;
        if(d2>1.5)continue;
        const d=Math.sqrt(d2),was=Math.hypot(u+dx,v+dy),space=clearance[f.rig[i]];
        const cut=Math.min(space,was)-d;
        if(speed>.25&&cut>.003){pressed=true;depth=Math.max(depth,cut)}
      }
      if(pressed){
        stats.pressed++;stats.plowM+=depth;stats.pressedM+=ds;
        if(speed>1)stats.fastPressed++;
      }else stats.clearTravel+=ds;
      px=a.x;py=a.y;
    }
    const t=performance.now();p.step();
    if(k>=50&&due)population.push(performance.now()-t);
    if(due)for(let i=0;i<f.count;i++){
      const u=f.x[i]-a.x,v=f.y[i]-a.y;
      if(u*u+v*v<(.22+f.radius[i]-.001)**2){
        if(process.env.WALL_REPRO)console.log('wall',seed,h.time,i,a.x,a.y,f.x[i],f.y[i],.22+f.radius[i]-Math.hypot(u,v));
        stats.bodyClip++;break;
      }
    }
    if(k%25===24){
      for(let u=0;u<2;u++){
        const j=(u+Math.floor(k/25))%2;
        const t=performance.now();
        for(let m=0;m<16;m++)probes[j].flee(.1,a,h.actors);
        if(k>=100)cpu[j].push((performance.now()-t)/16);
      }
    }
    if(k%25===24)trace.push([h.time,a.x,a.y,stats.travel,stats.pressed,stats.escapes,h.contacts,h.fight?.measure.damage??0]);
    assert.ok(Math.abs(a.x)<=49.85&&Math.abs(a.y)<=49.85);
    assert.ok(district.every(b=>Math.abs(a.x-b.x)>b.w/2+.12||Math.abs(a.y-b.y)>b.d/2+.12));
  }
  assert.equal(h.pack.sims[0].warningCount(),0);
  assert.equal(p.check.sims[0].warningCount(),0);
  assert.ok(h.pack.data.qpos.every(Number.isFinite));
  return {...stats,contacts:h.contacts,reached:h.reached.size,swaps:p.count,damage:h.fight?.measure.damage??0,
    parries:h.fight?.measure.parries??0,shoves:h.fight?.measure.shoves??0,
    pilotMs:summary(pilot),pairedCpuMs:cpu.map(summary),worldMs:summary(world),flowMs:summary(population),trace};
}
if(workerData){
  const [mj,assets,raw,student]=await Promise.all([loadMujoco(),
    loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),readFile(new URL('promotion.bin',root)),
    readFile(new URL('student.json',root),'utf8').then(JSON.parse)]);
  const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
  for(const total of new Set(workerData.map(t=>t.count))){
    const fight=workerData[0].preset==='contact';
    const h=new Horde(mj,assets,0,undefined,fight,total,fight,student,fight,false,{autoDefense:fight,travel:true});
    const p=new Promotion(h,bank);
    try{
      for(const task of workerData)if(task.count===total)parentPort.postMessage(trial(h,p,task));
    }finally{p.dispose();h.dispose()}
  }
}else{
  const [name='paired',seeds='21,42,51,58,61,90',sizes='1000,6000',seconds='22',mode='both',preset='contact']=process.argv.slice(2);
  assert.ok(['contact','crowd'].includes(preset));
  assert.ok(['both','aware','legacy'].includes(mode));
  assert.ok(Number.isFinite(+seconds)&&+seconds>2);
  const tasks=[];
  for(const count of sizes.split(',').map(Number)){
    for(const seed of seeds.split(',').map(Number)){
      for(const aware of [false,true])if(mode==='both'||aware===(mode==='aware'))tasks.push({count,seed,seconds:+seconds,aware,preset});
    }
  }
  await mkdir(out,{recursive:true});
  const rows=[];
  const workers=Math.min(2,tasks.length);
  await Promise.all(Array.from({length:workers},(_,j)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:tasks.filter((_,k)=>k%workers===j)});
    w.on('message',r=>{
      rows.push(r);
      console.log(r.count,r.seed,r.aware?'aware':'legacy',r.pressed,r.fastPressed,r.plowM.toFixed(2),r.travel.toFixed(2),r.clearTravel.toFixed(2),r.escapes,r.encounters,r.contacts,r.damage,r.pilotMs.mean.toFixed(3));
    });
    w.on('error',reject);w.on('exit',code=>code?reject(Error('Worker exit '+code)):resolve());
  })));
  rows.sort((a,b)=>a.count-b.count||a.seed-b.seed||Number(a.aware)-Number(b.aware));
  assert.equal(rows.length,tasks.length);
  await writeFile(new URL(name+'.json',out),JSON.stringify({node:process.version,cpu:cpus()[0].model,rows},(k,x)=>typeof x==='number'?+x.toFixed(6):x,2)+'\n');
}
