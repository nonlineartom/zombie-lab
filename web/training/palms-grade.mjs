// Broad obstacle sampling for the teen's early hill curriculum. The engine
// settles each combination independently. Nothing moves these blocks after reset.
import {pool,read,save,rand,root} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {mkdir} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {source='paving-teen',grade='paving',seed=80226,workers=4,count=30,reps=24,seconds=7.9,
 side=1,x=-.69,dx=.64,edge=.078,dedge=.38,high=.84,dhigh=.55,len=.52,dlen=.42,
 scale=1,jitter=.06,profiles=[grade],reference}=JSON.parse(opts);
const {weights,id,start,response,...prior}=await read(source);
if(id!==5)throw Error('Teen source required');
const rng=rand(seed),half=()=>rng()-.5,cap=x=>Math.max(0,Math.min(1,x));
const work=pool(workers),best=[];
await mkdir(new URL(name+'/',root),{recursive:true});
const raw=[];
try{
 for(let i=0;i<count;i++){
   const grade=profiles[i%profiles.length],bank=terrain({grade,scale});
   const rocks=[[x+dx*half(),side,edge+dedge*half(),len+dlen*half(),.65,high+dhigh*half()]];
   const cases=Array.from({length:reps},(_,k)=>{
     const f=k===0?0:jitter*(k%2?.2:1);
     return {id,reference,grade,scale,rocks,x:prior.x+bank.origin-terrain(prior).origin+f*half(),y:prior.y+f*half(),yaw:prior.yaw+.66*f*half(),
      speed:prior.speed+.65*f*half(),seed:Math.floor(1e9*rng()),playerX:prior.playerX,playerY:prior.playerY+f*half(),weights,response,seconds};
   });
   const runs=await work.run(cases.map(c=>({...c,quick:true})));
   const rows=runs.map((t,k)=>{
      const finish=t.upright&&t.deck>.2;
      const score=1.4*t.progress+2.6*t.highRoot+1.7*t.upright+2.5*cap(t.active/.13)+3*cap(t.maxActiveRise/.09)+
       2*cap(t.maxActiveX/.16)+1.1*cap(t.activeImpulse/9)+1.2*cap(t.maxPlant/.11)+2*cap(t.above/.4)+
       4*finish+4*(finish&&t.active>.055)+3*(finish&&t.active>.055&&!t.stunTime&&t.hit?.force>0)-.8*cap(t.stunTime);
      return {score,k,run:t};
   });
   const ranked=rows.sort((a,b)=>b.score-a.score);
   const q=ranked[0].run;
   const record={...cases[ranked[0].k],grade,i,score:ranked[0].score,run:q};
   raw.push({rocks,grade,score:record.score,any:runs.filter(t=>t.active>.045).length,deck:runs.filter(t=>t.deck>.2).length,success:runs.filter(t=>t.deck>.2&&t.active>.055&&t.upright).length});
   best.push(record);
   await save(name+'/case'+i,record);
   console.log(i,grade,raw[i].any,raw[i].deck,raw[i].success,record.score.toFixed(2),q.active.toFixed(2),q.maxActiveRise.toFixed(2),q.stunTime.toFixed(1));
 }
 best.sort((a,b)=>b.score-a.score);
 await save(name+'/film',best[0]);await save(name+'/summary',raw);
}finally{await work.close()}
