// Counterfactual returns from a common, naturally reached observation.
// Only the local cue and outcome labels are saved for fitting. Every scene
// is below the reserved holdout seed range and has a new physical launch.
import assert from 'node:assert/strict';
import {pool,rand,save,read} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {inclineStart} from '../src/incline.ts';
const [name,options='{}']=process.argv.slice(2);
const {
  source='teen-five',models=['raw','broad1/best','broad2/best','broad3/best','edge1/best','teen-five'],
  count=1536,workers=4,seed=797233,seconds=8.6,quick=true,alter=.38,profiles=['path','path','switch','switch','banks','scallop']
}=JSON.parse(options);
const layers=await Promise.all(models.map(async path=>{
  if(path==='raw')return [];
  const [key,mode='full']=path.split(':');
  const p=await read(key);
  assert.ok(!p.weights.length&&p.flank.length===144);
  return p.flank.map((v,j)=>mode==='arms'?j<96?v:0:mode==='core'?j>=96?v:0:mode==='full'?v:v*Number(mode));
}));
const fixture=await read(source),rng=rand(seed),j=()=>2*rng()-1;
const old=terrain(fixture);
function make(i){
 const seed=Math.floor(rng()*2147483647);
 const grade=profiles[i%profiles.length],bank=terrain({grade,scale:fixture.scale,rocks:[]});
 const cfg={...fixture,...inclineStart(fixture,seed),grade,seed,seconds,weights:[],response:undefined,push:undefined,flank:undefined};
 cfg.x+=bank.origin-old.origin;
 cfg.rocks=fixture.rocks.map(([x,side,y,w,d,z])=>[x,side,y,w,d,z+(bank.h-old.h)/fixture.scale]);
 if(rng()<alter){
   cfg.scale*=1+.055*j();cfg.speed+=.065*j();cfg.playerY+=.09*j();
   cfg.rocks=cfg.rocks.map(([x,s,y,w,d,z])=>[x+.035*j(),s,y+.042*j(),w+.035*j(),d,z+.046*j()]);
 }
 return cfg;
}
const round=x=>+x.toFixed(6);
function stats(t){
  const d=t.deck>=.4&&t.upright,a=d&&!t.stunTime&&!t.fall&&t.bodyTime<.05;
  const u=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
  return [Number(d),Number(a),Number(d&&!!t.hit),u.plant,u.impulse,u.stride,u.recovery,u.travel,u.lift,t.stunTime,t.progress/-t.origin,t.firstDeck??0].map(round);
}
const data=[],worker=pool(workers);
try{
 for(let first=0;first<count;first+=workers){
   const scenes=Array.from({length:Math.min(workers,count-first)},(_,k)=>make(first+k));
   const tasks=layers.flatMap(flank=>scenes.map(scene=>({...scene,flank,branch:'flank',cue:true,quick})));
   const rows=await worker.run(tasks);
   for(const [i,scene] of scenes.entries()){
      const q=rows[i].cue;
      assert.ok(q.every(Number.isFinite));
      const outcomes=layers.map((_,j)=>{
        const t=rows[j*scenes.length+i];
        assert.deepEqual(q,t.cue);
        return stats(t);
      });
      data.push({id:scene.seed,grade:scene.grade,x:q.map(round),a:outcomes});
   }
   if(data.length%128===0||data.length===count){
     await save(name,{models,layers,data,source,seed,count,seconds,quick});
     console.log(data.length,models.map((_,j)=>[data.filter(row=>row.a[j][0]).length,
       data.filter(row=>{const t=row.a[j];return t[0]&&t[3]>=.05&&t[4]>8}).length].join('/')).join(' '));
   }
 }
}finally{await worker.close()}
