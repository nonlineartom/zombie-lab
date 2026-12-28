// Paired, uneven ramps. A second fixed kerb may lie beyond the first.
// Selection favours an actively loaded continuous plant combined with
// uphill and forward displacement and a clean finish under body control.
import {pool,rand,read,save,root} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {mkdir} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {
  seed=762116,count=100,reps=16,workers=4,seconds=7.4,models=['raw','paving-teen'],reference='soles',
  profiles=['bridle','slot','drift','ravel'],side=1,paired=.4,scale=1,tilt=0,dtilt=0,
  high=.705,dhigh=.16,dx=.53,x=-.88,edge=-.055,dedge=.23,span=.61,dspan=.23,lip=.09,dlip=.15,
  back=1.58,dback=.41,dy=.19,y=.01,speed=1.1,ds=.14,yaw=-.048,angle=.09,playerX=1.13,dpy=.11
}=JSON.parse(opts);
const refs=await Promise.all(models.map(async s=>s==='raw'?{}:await read(s)));
const rng=rand(seed),half=()=>rng()-.5,sat=x=>Math.min(1,Math.max(0,x));
const p=pool(workers),summary=[];
await mkdir(new URL(name+'/',root),{recursive:true});
let film=-1,carry=-1,best=-1;
try{
 for(let i=0;i<count;i++){
   const grade=profiles[i%profiles.length],bank=terrain({grade,scale});
   const start=x+dx*half(),inner=edge+dedge*half(),z=high+dhigh*half(),len=span+dspan*half();
   const two=rng()<paired,run=two?len*(.42+.27*rng()):len;
   const rocks=[[start+run/2,side,inner,run,.64,z/scale]];
   if(tilt>0)rocks[0].push(Math.max(0,tilt+dtilt*half())/scale);
   if(two)rocks.push([start+(len+run)/2,side,inner+.075*half(),len-run,.64,(z+lip+dlip*half())/scale]);
   const jobs=Array.from({length:reps},(_,j)=>{
     const {weights=[],response,push,elevated,flank}=refs[j%refs.length];
     return {id:5,grade,reference,scale,rocks,x:bank.origin-back+dback*half(),y:y+dy*half(),yaw:yaw+angle*half(),
     speed:speed+ds*half(),playerX,playerY:dpy*half(),seed:Math.floor(1e9*rng()),seconds,weights,response,push,elevated,flank};
   });
   const runs=await p.run(jobs.map(j=>({...j,quick:true})));
   const active=t=>t.motorPlant>=.05&&t.motorImpulse>8;
   const clear=t=>t.stunTime===0&&t.bodyTime<.055;
   const deck=t=>t.deck>.25&&t.upright;
   const won=t=>deck(t)&&active(t)&&clear(t);
   const moved=t=>won(t)&&t.motorStride>.023;
   const cnt=f=>runs.filter(f).length;
   const row={grade,rocks,n:reps,counts:models.map((model,j)=>{
     const r=runs.filter((_,k)=>k%models.length===j);
     return {model,n:r.length,deck:r.filter(deck).length,powered:r.filter(active).length,clean:r.filter(won).length,moving:r.filter(moved).length};
   }),active:cnt(active),deck:cnt(deck),clean:cnt(won),press:cnt(moved),stride:Math.max(0,...runs.filter(won).map(t=>t.motorStride))};
   for(const [j,t] of runs.entries()){
      const performance=3.5*sat(t.active/.16)+2.3*sat(t.motorImpulse/40)+4.1*sat(t.motorStride/.11)+
        2*sat(t.motorRise/.085)+1.3*sat(t.maxActiveX/.13)+1.6*sat(t.maxPlant/.17)+
        1.8*sat((t.pressDX+.04)/.15)+1.1*sat((t.pressDZ+.015)/.085)+2.2*sat(t.above/.24)+
        .45*sat(t.after/.55)+1.8*Number(!!t.hit?.part?.endsWith('_hand'))-.25*Math.max(0,t.peak-22);
      const score=performance+2*Number(deck(t))+5*Number(clear(t))+4*Number(won(t))+5*Number(moved(t));
      if(score>film){film=score;await save(name+'/film',{...jobs[j],run:t,score,i,j})}
      if(won(t)&&t.stride>carry){carry=t.stride;await save(name+'/stride',{...jobs[j],run:t,score,i,j})}
      if(won(t)&&(!row.score||score>row.score)){
         row.score=score;
         row.source=models[j%models.length];
         if(score>best||score>25)await save(name+'/case'+i,{...jobs[j],run:t,score,i,j});
         best=Math.max(best,score);
      }
   }
   summary.push(row);
   await save(name+'/summary',summary);
   console.log(i,grade,row.active,row.deck,row.clean,row.press,row.stride.toFixed(3),film.toFixed(2));
 }
}finally{await p.close()}
