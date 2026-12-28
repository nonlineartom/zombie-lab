// Evaluate selected policy in the unmodified production arena and trajectory.
// The optional production hook places this candidate after other residuals, before stir.
// Nothing is added to forces and no test-only state enters the feedback.
import {fork} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {footingWeights} from '../src/footing.ts';
const [file='live',list='1..16',duration='12']=process.argv.slice(2);
const precision=(k,x)=>typeof x==='number'?+x.toFixed(6):x;
if(!process.send){
  const workers=Number(process.env.JOBS||3);
  const seeds=list.includes('..')?Array.from({length:+list.split('..')[1]-Number(list.split('..')[0])+1},(_,i)=>i+Number(list.split('..')[0])):list.split(',').map(Number);
  const weights=file==='-'?[]:file==='live'?footingWeights:JSON.parse(await readFile(file,'utf8')).weights;
  const tasks=seeds.map(seed=>({seed,seconds:+duration,weights}));
  let done=0;
  await Promise.all(Array.from({length:Math.min(workers,tasks.length)},()=>new Promise((resolve,reject)=>{
    const w=fork(new URL(import.meta.url),[],{serialization:'advanced'});
    w.once('error',reject);w.once('exit',(code,signal)=>{if(!code&&!signal)resolve();else reject(Error('Solver exited '+code+' '+signal))});
    w.on('message',msg=>{if(msg.ready){}else{done++;console.log(JSON.stringify(msg,precision))}w.send(tasks.shift()??null)});
  })));
  assert.equal(seeds.length,done);
}else{
  const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
  // Optional curriculum uses an unmodified subset of the actual spawns and policies.
  if(process.env.GROUP)assets.cast=process.env.GROUP.split(',').map(i=>assets.cast[Number(i)]);
  const mode=process.env.MODE;
  const platform=mode==='platform'?JSON.parse(await readFile(process.env.CHECKPOINT??'public/platform.json','utf8')):undefined;
  if(platform&&process.env.DENSE)platform.dense=true;
  const h=new Horde(mj,assets,0,platform,mode==='fight',0,false,undefined,true);
  const pack=h.pack,{sims,data:d}=pack;
  const foot=h.footing;
  const run=({seed,seconds,weights,score=false})=>{
    h.reset(seed,!!process.env.SCATTER);foot.reset(weights);
    const peaks=Array(sims.length).fill(0),means=peaks.slice();
    const proxies=new Map();
    const on=h.actors.map(a=>a.up),climbs=[];let up=0,falls=0,cur=0,travel=0;
    for(let k=0;k<seconds*50;k++){
      const x=h.player.x,y=h.player.y;h.tick();
      travel+=Math.hypot(h.player.x-x,h.player.y-y);
      // Dense credit for genuine weight-bearing transitions before a full pass.
      // onTop is read only by the evaluator. The policy sees none of these labels.
      if(score)for(const [k,q] of h.onTop){
        if(q.initialLead>=-.12||q.coreSamples<1)continue;
        const top=Math.floor(k/sims.length),bottom=k%sims.length,a=h.actors[top],b=h.actors[bottom];
        if(!a.up||sims[top].crawler)continue;
        const v=d.qvel,r=sims[top].rootV;
        const settled=Math.exp(-Math.max(0,Math.hypot(v[r+3],v[r+4])-1.45)*.4-Math.max(0,Math.abs(v[r+2])-.45));
        const advance=(a.x-q.x)*q.dx+(a.y-q.y)*q.dy;
        const lead=(a.x-b.x)*q.dx+(a.y-b.y)*q.dy;
        const across=Math.abs((a.y-b.y)*q.dx-(a.x-b.x)*q.dy);
        const contact=Math.min(1,q.coreSamples/5)*Math.min(1,q.coreImpulse/.03);
        const centered=Math.min(1,Math.max(0,(.4-across)*6));
        const stride=Math.max(0,Math.min(1,advance/.58));
        const over=Math.max(0,Math.min(1,(lead+.38)*1.7));
        const proxy=contact*(.18+.42*stride+centered*(.2+over*(.35+stride+settled*stride))+.75*q.across*settled);
        proxies.set(k,Math.max(proxies.get(k)||0,proxy));
      }
      if(h.climbs.length>cur){
        for(const c of h.climbs.slice(cur)){
          const actor=h.actors[c.top];
          climbs.push({...c,name:actor.id,base:h.actors[c.bottom].id,x0:actor.x,y0:actor.y,
            x1:actor.x,y1:actor.y,stable:0,firstFall:null});
        }
        cur=h.climbs.length;
      }
      for(const c of climbs){
        const a=h.actors[c.top];
        if(!a.up&&c.firstFall===null)c.firstFall=h.time-c.time;
        if(c.firstFall===null&&h.time-c.time<=1.2){c.stable=h.time-c.time;c.x1=a.x;c.y1=a.y}
      }
      for(let i=0;i<sims.length;i++){
        const a=h.actors[i],power=sims[i].effort().power;
        peaks[i]=Math.max(peaks[i],power);means[i]+=power;
        if(a.up)up++;
        if(on[i]&&!a.up&&!sims[i].crawler)falls++;
        on[i]=a.up;
      }
    }
    assert.equal(sims[0].warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    assert.ok(d.xfrc_applied.every(x=>x===0)&&d.qfrc_applied.every(x=>x===0));
    const upright=up/(seconds*50*sims.length);
    return {seed,seconds,travel,contacts:h.contacts,reached:h.reached.size,pairs:h.pairs.size,loads:h.loads,falls,upright,peaks,
      ...(score?{progress:[...proxies.values()].reduce((a,b)=>a+b,0)}:{}),
      mean:means.reduce((a,b)=>a+b,0)/(seconds*50*sims.length),
      climbs:climbs.map(c=>({...c,coast:Math.hypot(c.x1-c.x0,c.y1-c.y0)})),trial:h.trial?.stats()};
  };
  process.on('message',task=>{
    if(task===null){h.dispose();process.disconnect();return}
    process.send(run(task));
  });
  process.send({ready:true});
}
