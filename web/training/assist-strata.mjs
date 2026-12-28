// Stratify *unmodified* production starts by geometry alone. This code runs
// before a simulation, never inside an actor. These starts test opportunity
// transfer and must be reported separately from a blind randomized set.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {platformStarts} from '../src/platform.ts';
import {roster} from '../src/roster.ts';
import {rng} from './assist-lab.mjs';

export async function aligned(count,seed){
 const manifest=JSON.parse(await readFile('public/lab/manifest.json','utf8'));
 const cast=roster(manifest).filter(z=>manifest.rigs?.includes(z.id)).map(z=>z.id);
 const top=cast.indexOf('lanky_stalker'),low=cast.indexOf('legless');
 assert.equal(cast.length,11);assert.ok(top>=0&&low>=0);
 const random=rng(seed),chosen=[],seen=new Set();
 let examined=0;
 while(chosen.length<count&&examined<500000){
   const key=Math.floor(1e8*random());
   if(seen.has(key))continue;
   seen.add(key);
   examined++;
   let c=key|0;
   // Same generator as Horde.reset. Compare each replay to these predicted
   // spawn coordinates before admitting its result.
   const {spawns,player}=platformStarts(cast,()=>{c=(Math.imul(c,1664525)+1013904223)|0;return(c>>>0)/4294967296});
   const upper=spawns[top],lower=spawns[low];
   const x=player.x-lower.x,y=player.y-lower.y,r=Math.hypot(x,y);
   const u=lower.x-upper.x,v=lower.y-upper.y;
   const cross=(u*y-v*x)/r,depth=(u*x+v*y)/r;
   if(depth<1.6||depth>2.55||r>2.85||Math.abs(cross)>.36||Math.abs(y)>1.02)continue;
   chosen.push({seed:key,initial:spawns.map(q=>[q.x,q.y]),depth,cross,range:r});
 }
 assert.equal(chosen.length,count,'Insufficient natural alignments');
 return {examined,chosen};
}
if(process.argv[1]?.endsWith('assist-strata.mjs')){
 const result=await aligned(+(process.argv[2]??80),+(process.argv[3]??19168930));
 console.log({examined:result.examined,n:result.chosen.length,first:result.chosen.slice(0,3).map(t=>t.seed)});
}
