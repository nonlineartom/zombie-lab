// Find difficulty levels that permit a mix of approaches and stable natural
// locomotion. This search is used to design the training curriculum only.
import {pool,rand,save,read,root} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {mkdir} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {seed=246597,count=32,workers=4,models=['raw'],grades=['rise','ledge','paving'],scales=[.48,.63,.78,1],rocks,seconds=8,
  playerXs=[.76,1.16],y=.01,dy=.32,speed=1.07,ds=.24,yaw=0,angle=.13,back=1.62,dx=.63,dpy=.18,reference}=JSON.parse(opts);
await mkdir(new URL(name+'/',root),{recursive:true});
const rng=rand(seed),half=()=>rng()-.5,p=pool(workers),all=[];
const refs=await Promise.all(models.map(async k=>k==='raw'?{}:await read(k)));
const sat=x=>Math.min(1,Math.max(0,x));
let best=-100,bestAny=-100,clean=-100;
try{
for(const grade of grades)for(const scale of scales)for(const playerX of playerXs)for(const [z,source] of models.entries()){
 const {weights=[],response,push,elevated}=refs[z];
 const bank=terrain({grade,scale,rocks});
 const jobs=Array.from({length:count},()=>({id:5,reference,grade,scale,rocks,x:bank.origin-back+dx*half(),y:y+dy*half(),yaw:yaw+angle*half(),speed:speed+ds*half(),playerX,playerY:dpy*half(),seed:Math.floor(1e9*rng()),weights,response,push,elevated,seconds}));
 const runs=await p.run(jobs.map(j=>({...j,quick:true})));
 const cnt=fn=>runs.filter(fn).length;
 const finish=t=>t.deck>.22&&t.upright,active=t=>t.active>.055&&t.maxPlant>.035;
 const fields={grade,scale,playerX,source,n:count,hand:cnt(active),press:cnt(t=>t.stride>.024&&active(t)),deck:cnt(finish),
    lifted:cnt(t=>finish(t)&&active(t)),clean:cnt(t=>finish(t)&&active(t)&&!t.stunTime),fast:cnt(t=>finish(t)&&!t.stunTime),
    meanX:runs.reduce((n,t)=>n+t.progress,0)/count};
 for(const [i,t] of runs.entries()){
    const score=1.4*sat(t.active/.17)+.64*sat(t.maxPlant/.12)+2.3*sat(t.maxActiveRise/.11)+2.6*sat(t.stride/.075)+
      1.1*sat(t.activeImpulse/12)+2.5*sat(t.progress/-bank.origin)+2.5*sat(t.after/.76)+1.5*sat(t.above/.38)+1*t.upright+
      2.3*Number(!t.stunTime)+3*Number(finish(t))+2*Number(finish(t)&&t.hit?.force>0)+4*Number(finish(t)&&active(t));
    const entry={...jobs[i],run:t,source,score};
    if(active(t)&&score>best){best=score;await save(name+'/palm',entry)}
    if(!t.stunTime&&active(t)&&score>clean){clean=score;await save(name+'/clean',entry)}
    if(score>bestAny){bestAny=score;await save(name+'/film',entry)}
 }
 all.push(fields);await save(name+'/summary',all);console.log(JSON.stringify(fields,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
}
}finally{await p.close()}
