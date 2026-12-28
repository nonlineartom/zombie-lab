// One physically reached side-surface observation for each natural start.
// Compare possible approaches with a fixed learned pressure response.
// "load2" is the selector's decision on the same observation, used only
// during offline fitting. No launch, grade or target outcome enters a policy.
import assert from 'node:assert/strict';
import {rand,read,save,pool} from './palms-pool.mjs';
import {selectRoute} from './palms-route.mjs';
import {inclineStart} from '../src/incline.ts';
const [name,options='{}']=process.argv.slice(2);
const {seed=644750,count=384,workers=4,extra=['edge2/best','broad5/best','press-path/best','teen-five'],alter=.20,seconds=9,quick=true,pressure='load2/best'}=JSON.parse(options);
const base=await read('load2/best'),fixture=await read('broad-banks');
const {route}=base,{push}=await read(pressure),{models:initial}=await read('choice1');
assert.equal(fixture.id,5);assert.equal(fixture.grade,'banks');assert.equal(push.length,321);
const models=initial.slice(),layers=route.layers.slice();
for(const file of extra){
 const m=await read(file);assert.equal(m.flank.length,144);
 if(layers.some(w=>w.length===144&&w.every((v,j)=>v===m.flank[j]))){
   // A validation winner may be the unchanged parent. Spend the duplicate
   // budget on a crossover between the learned support and clearance layers.
   layers.push(layers[3].map((v,j)=>(v+layers[5][j])*.5));
   models.push('mean('+models[3]+','+models[5]+')');
 }else{layers.push(m.flank);models.push(file)}
}
const rng=rand(seed),r=()=>2*rng()-1;
const scene=()=>{
 const seed=Math.floor(rng()*2147483647);
 const f={...fixture,...inclineStart(fixture,seed),seed,seconds,flank:undefined,push};
 if(rng()<alter){
   f.scale*=1+.04*r();f.speed+=.055*r();f.playerY+=.08*r();
   f.rocks=fixture.rocks.map(([x,s,y,w,d,z])=>[x+.025*r(),s,y+.028*r(),w,d,z+.032*r()]);
 }
 return f;
};
const fmt=x=>+x.toFixed(6);
function measure(t){
 const d=t.deck>=.4&&t.upright,clean=d&&!t.stunTime&&!t.fall&&t.bodyTime<.05;
 const b=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,work:t.motorWork,stride:t.motorStride,rise:t.motorRise,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
 return [+d,+clean,+(d&&!!t.hit),b.plant,b.impulse,b.stride,b.recovery,b.travel,b.lift,t.stunTime,t.progress/-t.origin,t.firstDeck??0,b.rise,b.work,+!!t.fall].map(fmt);
}
const worker=pool(workers),data=[];
try{
 for(let i=0;i<count;i+=workers){
   const scenes=Array.from({length:Math.min(workers,count-i)},scene);
   const jobs=layers.flatMap(flank=>scenes.map(f=>({...f,flank,branch:'flank',cue:true,quick})));
   const out=await worker.run(jobs);
   for(const [j,f] of scenes.entries()){
     const x=out[j].cue;
     assert.ok(x.every(Number.isFinite));
     const a=layers.map((_,k)=>{const t=out[j+k*scenes.length];assert.deepEqual(t.cue,x);return measure(t)});
     data.push({id:f.seed,shape:f.scale!==fixture.scale,x:x.map(fmt),load2:selectRoute(route,x),a});
   }
   if(data.length%64===0||data.length===count){
     const rows=[...layers.map((_,i)=>data.map(r=>r.a[i])),data.map(r=>r.a[r.load2])];
     const totals=rows.map(a=>{
       const n=f=>a.filter(f).length,p=t=>t[1]&&t[3]>=.05&&t[4]>=8;
       return [n(t=>t[0]),n(p),n(t=>p(t)&&t[5]>=.02),n(t=>p(t)&&t[3]>=.12&&t[4]>=20&&t[13]>=3)].join('/');
     });
     console.log(data.length,totals.join(' '));
     await save(name,{seed,count,models,layers,push,pressure,alter,seconds,quick,data});
   }
 }
}finally{await worker.close()}
