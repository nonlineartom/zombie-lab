// Rank-based search on *motor residuals*, never action clips or trajectories.
// An independent random batch per generation is replayed against all candidates.
// Keep the contact archive small and favour uncommon supported states.
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import {pool,rand,root,read} from './scramble-lab.mjs';
import {scrambleSize,features} from './scramble.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {seed=31901,pop=11,reps=5,gens=66,sigma=.12,seconds=5.9,
  bank='bank1',id=8,h=.96,x=-4.46,dx=.70,y=.18,dy=.58,yaw=.22,speed=1.13,ds=.30,
  playerX=.9,playerY=0,source,workers=2,carry=.44,focus=.38,elite=.20}=JSON.parse(opts);
const world={bank,id,h},path=new URL(name+'/',root),save=(name,x)=>writeFile(new URL(name+'.json',path),JSON.stringify(x));
const rng=rand(seed),bell=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.sin(2*Math.PI*rng()),mean=a=>a.reduce((v,x)=>v+x,0)/a.length;
const clip=v=>Math.min(1,Math.max(0,v));
await mkdir(path,{recursive:true});
const make=()=>({x:x-dx*rng(),y:y+dy*(rng()-.5),speed:speed+ds*(rng()-.5),yaw:yaw*(rng()-.5),seed:Math.floor(rng()*1e9),playerX,playerY});
const init=source?(await read(source)).weights:new Array(scrambleSize).fill(0);
if(init.length!==scrambleSize)throw Error('Incompatible weights');
let center=init.slice(),best=-100,film=-100,top=0,maxSeen=0,goal=0;
const banked=new Map(),p=pool(workers);
const cell=t=>[t.seen.length,Math.floor(t.alt*5),Math.floor(t.highZ*5),Math.floor(t.furthest*1.5)].join('/');
function merit(t){
 const spread=t.seen.length;
 const bonus=spread?.40/Math.sqrt(1+(banked.get(cell(t))?.count??0)):0;
 const rise=spread?Math.max(-1,Math.min(4,t.rise-x-1.1)):0;
 const dex=1.7*t.alt+3.35*t.highZ+.72*spread+1.18*clip(t.steps/26)+.85*clip(t.steps/73);
 const reach=.94*(t.furthest-x)+.90*rise;
 const reward=spread>1?(t.deck>3?6:0)+(t.hit&&t.deck>5?8:0):0;
 return reward+bonus+dex+reach+.74*Number(t.upright)+.48*t.stand-.03*Math.max(0,t.peak-22);
}
try{
 await save('init',{name,seed,pop,reps,gens,sigma,seconds,world,x,dx,y,dy,yaw,speed,ds,playerX,playerY,source,workers,carry,focus,elite,init});
 for(let g=1;g<=gens;g++){
   const cfgs=Array.from({length:reps},make),params=[center];
   const archive=[...banked.values()].sort((a,b)=>b.score-a.score).slice(0,10);
   const width=sigma*(.22+.78*((gens-g)/gens)**.86);
   while(params.length<pop){
     const base=archive.length&&rng()<.13?archive[Math.floor(rng()*archive.length)].weights:center;
     const size=width*(.50+1.18*rng()),fraction=.25+.75*rng();
     const block=rng()<focus?Math.floor(rng()*5):-1;
     const noise=base.map((_,i)=>(block<0||Math.floor(i/features)===block)&&rng()<fraction?bell()*size:0);
     params.push(base.map((v,i)=>v+noise[i]));
     if(params.length<pop)params.push(base.map((v,i)=>v-noise[i]));
   }
   const rows=await p.run(params.flatMap(weights=>cfgs.map(cfg=>({cfg,world,seconds,weights,quick:true}))));
   const ranked=params.map((weights,k)=>{
     const results=rows.slice(k*reps,(k+1)*reps);
     const score=mean(results.map(merit))-.60*mean(weights.map(v=>v*v));
     return {score,weights,results};
   });
   const base=ranked[0].score;
   ranked.sort((a,b)=>b.score-a.score);
   for(const {weights,score,results} of ranked)for(const [i,t] of results.entries())if(t.seen.length){
     const key=cell(t),old=banked.get(key);
     if(!old||old.score<score)banked.set(key,{score,count:(old?.count??0)+1,weights});else old.count++;
     const value=merit(t)+.5*score;
     top=Math.max(top,t.alt);maxSeen=Math.max(maxSeen,t.seen.length);goal+=+(t.deck>6&&t.hit>0);
     if(value>film){
       film=value;
       const entry={g,world,cfg:cfgs[i],seconds,score,weights,run:t};
       await save('film',entry);
       await appendFile(new URL('archive.jsonl',path),JSON.stringify(entry)+'\n');
     }
   }
   if(ranked[0].score>best){best=ranked[0].score;await save('best',{g,world,cfgs,seconds,...ranked[0]})}
   const n=Math.ceil(pop*elite),leaders=ranked.slice(0,n);
   center=center.map((v,i)=>carry*v+(1-carry)*leaders.reduce((s,e,k)=>s+e.weights[i]*(n-k),0)*2/(n*(n+1)));
   await save('center',{g,weights:center});
   if(g%8===0)await save('step-'+g,{g,weights:center});
   const summary={g,base,win:ranked[0].score,loaded:mean(rows.map(t=>+!!t.steps)),two:mean(rows.map(t=>+(t.seen.length>=2))),four:mean(rows.map(t=>+(t.seen.length>=4))),
     deck:mean(rows.map(t=>+(t.deck>4))),average:mean(rows.map(t=>t.alt)),standing:mean(rows.map(t=>+t.upright)),best,top,maxSeen,goal};
   await appendFile(new URL('scores.jsonl',path),JSON.stringify(summary)+'\n');
   console.log(JSON.stringify(summary,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
 }
}finally{await p.close()}
