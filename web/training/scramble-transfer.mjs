// Paired, post-training tests. Keep each draw identical across checkpoints.
// Blocks at smaller widths probe sensitivity rather than wider generalization.
import {read,pool,rand,root} from './scramble-lab.mjs';
import {writeFile} from 'node:fs/promises';
const [name,opts='{}']=process.argv.slice(2);
const {seed=88451731,seconds=7.5,blocks=[[.02,32],[.002,32],[.0002,32],[.05,32]],models=['raw','step60','grip60'],workers=2}=JSON.parse(opts);
const {weights:base,...o}=await read('step60.json');
const weights=await Promise.all(models.map(async k=>k==='raw'?undefined:(await read(k+'.json')).weights));
const rng=rand(seed),noise=scale=>(2*rng()-1)*scale;
const p=pool(workers),summary=[];
try{
 for(const [width,count] of blocks){
   const settings=Array.from({length:count},()=>({...o,x:o.x+noise(width),y:o.y+noise(width),yaw:o.yaw+noise(width*50*Math.PI/180),
     speed:o.speed+noise(width),playerY:o.playerY+noise(width),seed:Math.floor(1e9*rng())}));
   const results=[];
   for(let k=0;k<count;k+=8){
     const jobs=settings.slice(k,k+8).flatMap(cfg=>weights.map(w=>({world:o,cfg,seconds,weights:w})));
     const runs=await p.run(jobs);
     for(let j=0;j<runs.length;j+=models.length)results.push(runs.slice(j,j+models.length));
   }
   const stats=models.map((model,i)=>{
     const rows=results.map(r=>r[i]),total=f=>rows.filter(f).length;
     const complete=t=>t.seen.length>=2&&t.deck>=25&&t.upright&&t.hit>0;
     return {model,count,any:total(t=>t.seen.length>0),two:total(t=>t.seen.length>=2),rise:total(t=>t.highZ>=.22),
      deck:total(t=>t.deck>=10),ascend:total(t=>t.deck>=25&&t.upright&&t.seen.length>=2),complete:total(complete),
      hand:total(t=>complete(t)&&t.part?.includes('hand')),peak:Math.max(...rows.map(t=>t.peak))};
   });
   const cases=results.map((list,j)=>({cfg:settings[j],list}));
   summary.push({width,stats,cases});console.log(JSON.stringify({width,stats}));
   await writeFile(new URL(name+'.json',root),JSON.stringify({seed,seconds,blocks,models,summary}));
 }
}finally{await p.close()}
