import {initialize,workerOptions} from './startup.mjs';
// Fully articulated platform, no projection solver or shared gait samples.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {Horde} from '../src/hordeWorld.ts';
import {cells,strains,readStrain} from '../src/wildCrowd.ts';
import {resources} from './evaluate.mjs';
import {DECK} from '../src/platform.ts';

export const modes=['direct','packs','draw','fever','mix',...strains,...cells.map(c=>c.id)];
export const encode=r=>JSON.stringify(r,(_,v)=>typeof v==='number'?+v.toFixed(6):v);
export function checkStart(h){
  const d=h.pack.data,c=d.contact,s=h.pack.sims[0];
  let depth=0;
  for(let i=0;i<d.ncon;i++){
    const t=c.get(i),a=s.bodyRoot[s.geomBody[t.geom1]],b=s.bodyRoot[s.geomBody[t.geom2]];
    if(a>1&&b>1&&a!==b)depth=Math.max(depth,-t.dist);
    t.delete();
  }
  c.delete();
  assert.ok(depth<.0001,'Bodies interpenetrate at reset '+depth);
  let code=17;
  for(const x of new Uint8Array(d.qpos.buffer,d.qpos.byteOffset,d.qpos.byteLength))code=(Math.imul(code,31)+x)>>>0;
  return code;
}
export function checkEnd(h){
  const d=h.pack.data;
  assert.equal(h.pack.sims[0].warningCount(),0);
  assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
  assert.ok(d.xfrc_applied.every(x=>!x)&&d.qfrc_applied.every(x=>!x));
  assert.ok(Math.abs(d.time-h.time)<1e-5);
}
export async function laboratory(){
  const [mj,assets]=await resources(),files=new Map();
  return async ({mode,dense,field,press,assembly,brace,surge,reserve,reflex,climb,fit,senseFeet,aid=[],policy='lift',height=DECK.h})=>{
    assert(modes.includes(mode));
    assert(['raw','platform','lift'].includes(policy));
    if(!files.has(policy))files.set(policy,policy==='raw'?{}:JSON.parse(await readFile(new URL('../public/'+policy+'.json',import.meta.url))));
    if(surge&&!files.has('sprint'))files.set('sprint',JSON.parse(await readFile(new URL('../public/teen-surge.json',import.meta.url))));
    if(brace&&!files.has('brace'))files.set('brace',JSON.parse(await readFile(new URL('../public/brace.json',import.meta.url))));
    if(fit){
      assert(/^[a-zA-Z0-9-]+$/.test(fit));
      if(!files.has('fit-'+fit))files.set('fit-'+fit,JSON.parse(await readFile(new URL('../../evidence/siege/'+fit+'.json',import.meta.url))));
      ({layers:climb,aid=[]}=files.get('fit-'+fit));
    }
    const base=files.get(policy),extra=aid.flatMap(a=>[...a.weights,-a.gate]);
    if(extra.length)assert.equal(policy,'platform');
    const bodies=assembly?{...assets,cast:assembly.map(i=>assets.cast[i])}:assets;
    return new Horde(mj,bodies,0,{...base,weights:extra.length?[...base.weights,...extra]:base.weights,dense,field,press,monitor:true,h:height},false,0,false,undefined,false,false,
      {senseFeet,climb,reserve,reflex,sprint:surge?files.get('sprint'):undefined,pressure:brace?files.get('brace').weights:undefined,siege:mode!=='direct',strain:readStrain(mode),scheduledTouch:true});
  };
}
export function test(h,task){
  const {seed,seconds=12,mode,wide=false,gain=1}=task;
  if(h.surge)h.surge.enabled=task.surge!=='walk';
  h.reset(seed,wide);
  if(h.intents?.wild)h.intents.wild.gain=gain;
  const start=checkStart(h),p=h.trial,d=h.pack.data,s=h.pack.sims,n=s.length;
  let actors=0,loaded=0,both=0,falls=new Set(),closestTeen=50,stepped=0;
  const upTime=new Float64Array(n);
  for(let k=1;k<=Math.round(seconds*50);k++){
    h.tick();
    let up=0;
    for(let i=0;i<n;i++){
      const a=h.actors[i];
      if(!a.crawler&&s[i].posture().low)falls.add(i);
      if(a.up&&a.supported){
        up++;
        const lift=d.qpos[s[i].rootQ+2]-s[i].restPelvis;
        if(lift>.085){loaded++;upTime[i]+=.02}
      }
      if(s[i].groundZ===p.h&&a.up)stepped++;
    }
    if(up>1)both++;
    actors=Math.max(up,actors);
    if(s[5])closestTeen=Math.min(closestTeen,p.bestEach[5].gap);
  }
  checkEnd(h);
  const best=p.bestLift;
  const runner=h.burst?.stats();
  const {path,plants,...stack}=p.stack.stats();
  return {...task,seconds,n,start,draws:h.startDraws,runner,stack,h:p.h,actors,falls:falls.size,stackTime:both*.02,loaded:loaded*.02,
    peak:best.lift,at:best.t,who:best.i,base:best.on,top:best.feet,longest:p.longest,weightPairs:p.stats().weightPairs,
    supports:p.supports,bestSupported:p.bestAssisted.gap,closest:p.best.gap,nearest:p.best.i,when:p.best.t,
    height:p.maxZ,teen:closestTeen,teenTime:upTime[5],touch:p.strike,assisted:p.assisted,deckTime:stepped*.02,
    sense:h.intents?.report()};
}
export async function batch(tasks,count=6){
  const results=[];
  await Promise.all(Array.from({length:Math.min(count,tasks.length)},()=>new Promise((done,fail)=>{
    const child=new Worker(new URL(import.meta.url),workerOptions({siege:true}));
    child.on('error',fail);
    child.on('exit',code=>code?fail(Error('Solver worker '+code)):done());
    child.on('message',r=>{
      if(r){console.log(encode(r));results.push(r)}
      child.postMessage(tasks.shift()??null);
    });
  })));
  return results;
}
if(workerData?.siege){
  const lab=await initialize(laboratory);
  let h,key;
  parentPort.on('message',async task=>{
    if(!task){h?.dispose();parentPort.close();return}
    const scene=JSON.stringify([task.mode,task.dense,task.field,task.press,task.assembly,task.fit,task.senseFeet,task.policy,task.height,task.brace,task.reserve,!!task.surge]);
    if(key!==scene){h?.dispose();h=await lab(task);key=scene}
    parentPort.postMessage(test(h,task));
  });
  parentPort.postMessage(null);
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const {seeds=[22133],models=modes,threads=6,...opts}=JSON.parse(process.argv[2]||'{}');
  await batch(models.flatMap(mode=>seeds.map(seed=>({...opts,seed,mode}))),threads);
}
