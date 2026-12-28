// Pick physically solved corpse piles with a broad, progressively rising path.
// The profile affects fixture selection only, never collision or motor signals.
import {shape} from './scramble-shape.mjs';
import {heightProbe} from './mound.mjs';
import {rand,root} from './scramble-lab.mjs';
import {writeFile} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {count=130,seed=14793,keep=12,h=.5}=JSON.parse(opts),rng=rand(seed),pick=a=>a[Math.floor(rng()*a.length)];
const score=p=>{
 const probe=heightProbe(p,h);let best=-Infinity,at=0,profile;
 for(let lane=-.3;lane<=.3;lane+=.075){
   let quality=0,prev=0,trace=[];
   for(let i=0;i<24;i++){
     const x=-2.35+.1*i,target=Math.max(.04,(1+x/2.5)*h*.94),heights=[];
     for(let y=lane-.24;y<lane+.25;y+=.04){
       const z=Math.max(probe(x-.04,y),probe(x,y),probe(x+.04,y));
       heights.push(z);
     }
     heights.sort((a,b)=>a-b);
     const value=heights[7],spread=heights[11]-heights[3],gap=Math.abs(prev-value);
     quality-=Math.abs(value-target)*1.5+spread*.48+Math.max(0,gap-.11)*1.75;
     trace.push(+value.toFixed(2));prev=value;
   }
   if(quality>best){best=quality;at=lane;profile=trace}
 }
 return {score:best,at,profile};
};
const results=[];
for(let j=0;j<count;j++){
 const a=pick([2,5,1,3,6]),b=pick([8,8,8,1,2,3,6]);
 const o={rows:rng()<.6?[a]:[a,pick([2,5,1,8])],step:.39+.22*rng(),offset:.34+.17*rng(),sweep:.02+.22*rng(),
    cover:[b,b],near:.95+.16*rng(),pitch:66+rng()*18,spread:.1+.17*rng(),roll:pick([0,180]),stagger:rng()*.08};
 try{
   const p=await shape(o);
   const edge=Math.min(...p.geoms.map(g=>Math.min(g.a[0],(g.b??g.a)[0])-g.r));
   if(edge< -2.73||Math.max(...p.rest)>.05)continue;
   results.push({...score(p),p,edge,j});
   results.sort((a,b)=>b.score-a.score);
   if(results.length>keep)results.pop();
 }catch(e){if(!e.message.includes('intersecting drop'))throw e}
}
for(const [i,{score,at,p,profile,j}] of results.entries()){
 const n=name+i;
 console.log(n,j,score.toFixed(2),at.toFixed(2),profile.map(z=>Math.round(z*10)).join(''));
 await writeFile(new URL(n+'.json',root),JSON.stringify({...p,at,profile},(k,v)=>typeof v==='number'?+v.toFixed(7):v));
}
