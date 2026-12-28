// Rank held-out examples for visual inspection after evaluation. Selecting
// a launch here never feeds that launch or its outcome into training.
import {read,save} from './palms-pool.mjs';
import assert from 'node:assert/strict';
const [file,which='launch',pick,name,variant='learned']=process.argv.slice(2);
const d=await read(file),keys=Object.keys(d.policies).filter(k=>k!==variant);
assert.equal(d.pilot,false);
const {rows}=d.suites[which];
if(pick!==undefined){
 const {weights,flank,response,push,elevated,route,...base}=await read(d.source);
 const row=rows[Number(pick)];
 assert.ok(row[variant].cleanAssisted);
 await save(name,{...base,...row.start,...d.policies[variant],seconds:d.seconds});
}else{
 const ranking=rows.map((r,i)=>{
   const t=r[variant],u=t.before;
   const lost=keys.filter(k=>!r[k].deck);
   const score=1.1*lost.length+Math.min(u.plant,.35)*5+Math.min(u.impulse,120)*.01+Math.min(u.stride,.10)*18+
     Math.min(u.rise,.08)*19+Math.max(-.5,Math.min(.5,u.lift*12))+Number(t.rising);
   return {i,seed:r.start.seed,score,ok:t.cleanAssisted&&t.finish&&t.reach,lost,part:t.part,first:t.first,...u};
 }).filter(a=>a.ok).sort((a,b)=>b.score-a.score);
 for(const x of ranking.slice(0,10))console.log(JSON.stringify(x,(_,v)=>typeof v==='number'?+v.toFixed(4):v));
}
