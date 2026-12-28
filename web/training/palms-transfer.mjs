// Preselected variations, paired starts and fixed full-length simulation.
// Summary averages never include the selected checkpoint's own launch.
import {pool,rand,read,save} from './palms-pool.mjs';
import {inclineStart} from '../src/incline.ts';
import {terrain} from './palms-terrain.mjs';
const [source='teen-crawl',name='teen-transfer',o='{}']=process.argv.slice(2);
const {seed=483277,count=32,workers=4,tests=['launch','close','height','wider'],others=[],seconds}=JSON.parse(o);
const ref=await read(source);
if(ref.id!==5)throw Error('Expected teenager fixture');
const rng=rand(seed),r=()=>2*rng()-1;
const models={full:{},original:{weights:[],response:undefined,push:undefined,flank:undefined},bare:{omitArms:true}};
for(const path of others){
  const {weights,response,push,elevated,flank}=await read(path);
  models[path]={weights,response,push,elevated,flank};
}
const fields=['motor','motorPlant','motorImpulse','motorRise','motorStride','motorWork','maxPlant','active','braced','activeImpulse','stride','maxActiveRise','maxActiveX','goodDeck','stunTime','deck','upright','low','progress','fall','end','hit'];
const p=pool(workers),reports={};
try{
 for(const kind of tests){
  const entries=[];
  for(let i=0;i<count;i++){
    const seed=Math.floor(rng()*2147483647);
    if(seed===ref.seed)throw Error('Seed collision');
    const start=inclineStart(ref,seed);
    const v=kind==='launch'?1:kind==='close'?.2:kind==='tiny'?.02:kind==='height'?0:.55;
    const cfg={seed,x:ref.x+(start.x-ref.x)*v,y:ref.y+(start.y-ref.y)*v,yaw:ref.yaw+(start.yaw-ref.yaw)*v};
    if(kind==='height'||kind==='wider'){
      cfg.scale=ref.scale*(1+.04*r());
      if(kind==='wider'){
        cfg.speed=ref.speed+.055*r();cfg.playerY=ref.playerY+.08*r();
        cfg.rocks=ref.rocks?ref.rocks.map(([x,s,y,w,d,h,...tilt])=>[x+.025*r(),s,y+.028*r(),w,d,h+.032*r(),...tilt]):
          terrain(ref).banks.filter(b=>b.name.startsWith('bank_stone_')).map(b=>{
          const [x,y]=b.pos,[dx,dy,dz]=b.size;
          return [x+.025*r(),Math.sign(y),Math.abs(y)-dy+.028*r(),2*dx,2*dy,2*dz/ref.scale+.032*r()];
        });
      }
    }
    entries.push({cfg});
  }
  for(let first=0;first<count;first+=16){
    const chunk=entries.slice(first,first+16);
    const jobs=chunk.flatMap(({cfg})=>Object.values(models).map(m=>({...ref,...cfg,...m,seconds:seconds??ref.seconds,quick:false})));
    const rows=await p.run(jobs);
    for(const e of chunk)for(const key of Object.keys(models)){
      const row=rows.shift();
      e[key]=Object.fromEntries(fields.map(k=>[k,row[k]]));
    }
  }
  const summary={};
  for(const key of Object.keys(models)){
    const total=fn=>entries.reduce((n,e)=>n+Number(fn(e[key])),0);
    const done=t=>t.deck>=.4&&t.upright;
    const active=t=>t.maxPlant>=.05&&t.activeImpulse>=8;
    summary[key]={active:total(active),powered:total(t=>t.motorPlant>=.05&&t.motorImpulse>=8),poweredFinish:total(t=>done(t)&&t.motorPlant>=.05&&t.motorImpulse>=8),moving:total(t=>active(t)&&t.stride>.03),
      deck:total(done),assisted:total(t=>active(t)&&done(t)),unstunned:total(t=>active(t)&&done(t)&&!t.stunTime),
      reached:total(t=>active(t)&&done(t)&&t.hit!==null),meanProgress:total(t=>t.progress)/count,meanActive:total(t=>t.active)/count};
  }
  reports[kind]={summary,entries};
  await save(name,{source,seed,count,reports});
  console.log(kind,count,JSON.stringify(summary,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
 }
}finally{await p.close()}
