// Select initial poses for filming and for training. These scans are separate
// from unseen-start testing and include no controller or state changes in play.
import {writeFile,mkdir} from 'node:fs/promises';
import {pool,root,rand,read} from './scramble-lab.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {banks=[14,32,20,4,18],seed=30942,h=.48,id=8,seconds=7.8,count=85,modes=['raw','base/best.json','base/center.json'],
    x=-2.97,dx=1.18,y=.1,dy=.86,yaw=.38,speed=.71,ds=.65,playerX=1.06,dpx=.2,playerY=0,dpy=.5}=JSON.parse(opts);
const rng=rand(seed),folder=new URL(name+'/',root),save=(n,d)=>writeFile(new URL(n+'.json',folder),JSON.stringify(d));
await mkdir(folder,{recursive:true});
const menu=await Promise.all(modes.map(async m=>m.endsWith('.json')?(await read(m)).weights:undefined));
const work=pool();
let high=-100;
try{
 for(const n of banks){
   const bank=typeof n==='string'?n:'../scramble/grade-'+n;
   const world={bank,id,h};
   const jobs=Array.from({length:count},(_,k)=>{
     const index=k%menu.length;
     const cfg={x:x-dx*rng(),y:y+dy*(rng()-.5),speed:speed+ds*rng(),yaw:yaw*(rng()-.5),seed:Math.floor(rng()*1e9),
       playerX:playerX+dpx*(rng()-.5),playerY:playerY+dpy*(rng()-.5),policy:modes[index]==='pressure'?'pressure':'raw'};
     return {world,cfg,seconds,weights:menu[index],source:modes[index],quick:true};
   });
   let results=[];
   for(let i=0;i<count;i+=20){
     const subset=jobs.slice(i,i+20),runs=await work.run(subset);
     for(let k=0;k<subset.length;k++){
      const t=runs[k];
      const score=2.3*t.furthest+2*t.alt+4*t.highZ+1.35*Math.min(4,t.seen.length)+Math.min(1,t.steps/39)+
         (t.seen.length>=2?5*Math.min(1,t.deck/17)+3*Number(t.deck>0)+3*Number(t.deck>=5&&t.upright)+4*Number(t.deck>=5&&t.hit>0):0)-.025*Math.max(0,t.peak-20);
      const entry={...subset[k],run:t,score};
      results.push(entry);
      if(score>high){
         high=score;await save('film',entry);
         console.log(n,i+k,entry.source,score.toFixed(2),t.seen.length,t.highZ.toFixed(2),t.furthest.toFixed(2),t.deck,t.upright,t.hit);
      }
     }
   }
   results.sort((a,b)=>b.score-a.score);
   await save('top-'+String(n).replace(/[^a-zA-Z0-9]/g,''),results.slice(0,6));
 }
}finally{await work.close()}
