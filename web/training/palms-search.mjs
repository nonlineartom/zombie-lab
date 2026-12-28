// Find naturally reached states for a pressure-feedback curriculum. These
// candidates are never mixed into held-out evaluations. Trial settings are
// sampled once per reset and never changed during the trial.
import {pool,rand,read,root,save} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {mkdir} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {seed=46057,count=160,workers=4,models=['raw'],grades=['cut','edge','talus','slab','spill'],
  id=5,seconds=7.5,scale=1,back=1.54,dx=.72,y=.07,dy=.38,yaw=0,angle=.26,speed=1.19,ds=.32,playerX=1.18,dpy=.24,reference}=JSON.parse(opts);
await mkdir(new URL(name+'/',root),{recursive:true});
const rng=rand(seed),half=()=>rng()-.5,refs=await Promise.all(models.map(async n=>n==='raw'?{}:await read(n)));
const p=pool(workers);
let best=-100,top=0,cloud=0;
const metric=t=>2*Math.min(1,t.riseOnHand/.1)+.9*Math.min(1,t.goOnHand/.13)+1.4*Math.min(1,t.braced/.32)+1.2*t.progress+1.75*t.highRoot+.30*t.highestFoot+1.3*t.upright+Math.min(1.5,t.loaded*6)+2*t.carry+
   1.8*t.vertical+.8*Math.min(1,t.move*6)+.7*Math.min(1,t.loadedX*8)+4*Math.min(.8,t.deck)+6*Math.min(1,t.goodDeck/.37)*Math.min(1,t.loaded/.13)+
   3*Number(t.deck>.25&&t.loaded>.1&&t.upright&&t.hit?.force>0)-.04*Math.max(0,t.peak-20);
try{
 for(const grade of grades){
   const bank=terrain({grade,scale}),good=[];
   let any=0,hand=0,carry=0,deck=0,win=0;
   for(let i=0;i<count;i+=32){
     const jobs=Array.from({length:Math.min(32,count-i)},(_,k)=>{
       const j=(i+k)%models.length;
       return {id,reference,grade,scale,seed:Math.floor(rng()*1e9),x:bank.origin-back+dx*half(),y:y+dy*half(),
        yaw:yaw+angle*half(),speed:speed+ds*half(),playerX,playerY:dpy*half(),seconds,source:models[j],
        weights:refs[j].weights??[],response:refs[j].response,push:refs[j].push,elevated:refs[j].elevated};
     });
     const rows=await p.run(jobs.map(o=>({...o,quick:true})));
     for(const [k,t] of rows.entries()){
       const score=metric(t),entry={...jobs[k],score,run:t};
       if(t.loaded>.06)hand++;
       if(t.loaded>.075&&t.carry>.22)carry++;
       if(t.deck>.2)deck++;
       if(t.braced>.08&&t.deck>.16&&t.upright){
          win++;await save(name+'/winner'+(++top),entry);
       }
       if(t.loaded>.035||t.deck>.10)good.push(entry);
       if(score>best){best=score;await save(name+'/film',entry)}
       any++;
     }
   }
   good.sort((a,b)=>b.score-a.score);
   for(const e of good.filter(q=>q.run.loaded>.06).slice(0,4))await save(name+'/lead'+(++cloud),e);
   await save(name+'/'+grade,good.slice(0,7));
   console.log(grade,any,hand,carry,deck,win,good[0]?.score.toFixed(2),cloud);
 }
}finally{await p.close()}
