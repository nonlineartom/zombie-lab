import {pool,rand,save,read} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {ids=[5],grades=['mild','slope','rough','wall','steep','triple'],count=14,seed=810204,workers=2,source,seconds=6.4,quick=true}=JSON.parse(opts);
const weights=source?(await read(source)).weights:undefined;
const p=pool(workers),rng=rand(seed),reports=[];
const cfgs=Array.from({length:count},()=>({back:1.0+rng()*.96,y:(rng()-.5)*.51,yaw:(rng()-.5)*.33,seed:Math.floor(rng()*1e9),speed:.83+rng()*.49,playerX:1.2,playerY:(rng()-.5)*.40}));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
try{
 for(const id of ids)for(const grade of grades){
  const bank=terrain({grade}),jobs=cfgs.map(cfg=>({id,grade,...cfg,x:bank.origin-cfg.back,weights,seconds,quick}));
  const runs=await p.run(jobs);
  const avg=key=>mean(runs.map(t=>t[key])),max=key=>Math.max(...runs.map(t=>t[key]));
  const stats={id,grade,hand:runs.filter(t=>t.loaded>.035).length,carry:runs.filter(t=>t.carry>.12).length,run:runs.filter(t=>t.deck>.20).length,
    success:runs.filter(t=>t.deck>.20&&t.loaded>.035).length,vertical:max('vertical'),top:max('highestFoot'),height:avg('highestFoot'),progress:avg('progress'),standing:runs.filter(t=>t.upright).length};
  reports.push({id,grade,stats,runs});
  console.log(JSON.stringify(stats,(k,v)=>typeof v==='number'?+v.toFixed(2):v));
 }
 await save(name,{seed,cfgs,source,seconds,quick,reports});
}finally{await p.close()}
