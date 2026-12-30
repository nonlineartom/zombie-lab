// Compare the short forecast and the three-branch forecast on the same
// physical actor against fresh, clocked player input. No training route is
// reused. Every attempt counts, including a miss at the end of the window.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {Worker,workerData,isMainThread,parentPort} from 'node:worker_threads';
import {once} from 'node:events';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {random} from './interaction-rollout.mjs';
import {differences,mean,rounded} from './matched.mjs';
const paths=['cross','reverse','curve','stutter','double'];
const text=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const seconds=9;
function crossing(seed,path){
  const rng=random(seed^0x239bd1);
  const s=(rng()<.5?1:-1)*(.76+.62*rng());
  const period=1.25+.88*rng(),phase=.32*rng();
  return t=>{
    const f=t/period+phase;
    if(path==='cross')return {vx:.05,vy:f<1.34?s:0};
    if(path==='reverse')return {vx:0,vy:f<.95?s:f<2.3?-s:0};
    if(path==='curve')return {vx:.36*Math.sin(1.93*f),vy:s*Math.cos(1.93*f)};
    if(path==='stutter')return {vx:t<1.1?-.29:.04,vy:f<.77?s:f<1.43?0:f<2.80?-s:0};
    return {vx:.14*Math.cos(f*1.4),vy:f<.75?s:f<2.2?-s:f<3.25?s:0};
  };
}
async function run({tasks,models}){
  const [mj,assets,student]=await Promise.all([loadMujoco(),loadCast(f=>text('lab/'+f)),text('student.json').then(JSON.parse)]);
  for(const task of tasks){
    const cast=assets.cast.filter(r=>r.id===task.id);
    assert.equal(cast.length,1);
    const worlds=Object.entries(models).map(([name,hunt])=>({name,h:new Horde(mj,{...assets,cast},0,
      undefined,true,0,true,[student],true,true,{hunt,scheduledTouch:true})}));
    try{
      for(const {seed,path} of task.jobs){
        const rng=random(seed),input=crossing(seed,path);
        const px=-4.89+.29*rng(),py=(rng()-.5)*.6,yaw=(rng()-.5)*.28;
        const spawns=[{x:-9.05+.7*rng(),y:py+(rng()-.5)*.41,yaw}];
        const pair={seed,path,id:task.id};
        let initial,traits;
        for(const {name,h} of worlds){
          const a=h.actors[0],p=h.player,s=h.pack.sims[0];
          h.reset(seed);
          h.pack.reset(px,py,spawns);h.traits[0].apply(s);h.sense();
          initial??=h.pack.data.qpos.slice();traits??={...h.traits[0].values};
          assert.deepEqual(initial,h.pack.data.qpos);
          assert.deepEqual(h.traits[0].values,traits);
          assert.equal(h.hunt.roles[0],3);
          let arrival=seconds,gap=Infinity,down=0,pressure=0,hitAt=seconds,early=0;
          for(let k=0;k<seconds*50;k++){
            h.tick(input(k/50));
            const r=Math.hypot(a.x-p.x,a.y-p.y);
            if(a.up&&r<1.5)arrival=Math.min(arrival,h.time);
            if(h.fight.measure.damage)hitAt=Math.min(hitAt,h.time);
            if(a.up&&r<2.25)pressure++;
            if(k<200)early+=r;
            gap=Math.min(gap,r);down+=+!a.up;
          }
          const m=h.fight.measure;
          assert.equal(s.warningCount(),0);
          assert.ok(m.hands<=m.handContacts&&m.mouths<=m.mouthContacts&&m.maxForce<=650.001);
          assert.ok(h.pack.data.qpos.every(Number.isFinite)&&!h.student.stats().failed);
          pair[name]={arrival,reached:+(arrival<seconds),hit:+(m.damage>0),hitAt,damage:m.damage,
            meanGap4:early/200,gap,pressure:pressure/(seconds*50),upright:1-down/(seconds*50)};
        }
        parentPort.postMessage(pair);
      }
    }finally{worlds.forEach(w=>w.h.dispose())}
  }
}
if(workerData?.type==='intercept')await run(workerData);
if(isMainThread&&import.meta.main){
  const [output='results/intercept.json',repeats='50',start='16150003']=process.argv.slice(2);
  const n=+repeats;
  assert.equal(n%paths.length,0);
  const rush=JSON.parse(await text('hunt-rush.json'));
  // The memory test predates individual contact styles.
  const config={...liveHunt({mix:'clever',shuffle:0,quiet:false},rush),styles:undefined,pincer:undefined};
  const weights=async p=>(await import(pathToFileURL(resolve(p)).href)).trailWeights;
  if(process.env.STRIDE)config.stride=JSON.parse(await readFile(process.env.STRIDE)).weights;
  if(process.env.TRAIL)config.trail=await weights(process.env.TRAIL);
  if(!config.trail)throw Error('Train the escape predictor first');
  const models={short:{...config,trail:undefined},memory:config};
  if(process.env.COLD)models.instant={...config,trail:await weights(process.env.COLD)};
  const tasks=rush.bodies.map((id,j)=>({id,jobs:Array.from({length:n},(_,i)=>
    ({seed:+start+20011*j+103*i,path:paths[i%paths.length]}))}));
  const workers=Math.min(+(process.env.JOBS||3),tasks.length),rows=[];
  await Promise.all(Array.from({length:workers},async (_,i)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{models,type:'intercept',tasks:tasks.filter((_,j)=>j%workers===i)}});
    w.on('message',pair=>{rows.push(pair);if(rows.length%20===0)console.log(rows.length,'/',n*tasks.length)});
    assert.equal((await once(w,'exit'))[0],0);
  }));
  rows.sort((a,b)=>a.seed-b.seed);
  assert.equal(rows.length,n*tasks.length);
  const keys=Object.keys(rows[0].memory);
  const fields=f=>Object.fromEntries(keys.map(k=>[k,f(k)]));
  const summary=group=>Object.fromEntries(Object.keys(models).map(mode=>
    [mode,fields(k=>mean(group.map(r=>r[mode][k])))]));
  const report={first:+start,n:rows.length,seconds,means:summary(rows),
    byPath:Object.fromEntries(paths.map(p=>[p,summary(rows.filter(r=>r.path===p))]))};
  for(const mode of Object.keys(models))if(mode!=='memory')
    report['vs_'+mode]=differences(rows,fields(k=>r=>r.memory[k]-r[mode][k]));
  console.log(JSON.stringify(report.means,rounded));
  await writeFile(output,JSON.stringify({...report,rows},rounded)+'\n');
}
