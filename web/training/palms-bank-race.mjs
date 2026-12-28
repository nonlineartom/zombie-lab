// A lower-half launch panel chooses between the safety and support
// calibrations, with the old and newly optimised pressure responses.
// This panel is for selection only. Holdout launches are never read here.
import assert from 'node:assert/strict';
import {rand,read,save,pool} from './palms-pool.mjs';
import {inclineStart} from '../src/incline.ts';
const [name='banks-candidate',config='{}']=process.argv.slice(2);
const opts={seed:857231,count:240,workers:4,alter:.25,seconds:9,...JSON.parse(config)};
const {seed,count,workers,alter,seconds}=opts;
const {flank,...fixture}=await read('broad-banks');
assert.equal(fixture.id,5);
const original=await read('load2/best'),press=await read('banks-pressure');
const names=['load2/best','banks-model','banks-carry','banks-pilot'];
const candidates=[];
for(const name of names){
 const {route,push}=await read(name);assert.deepEqual(push,original.push);
 candidates.push({name,route,push});
 if(name!=='load2/best'&&push.some((v,i)=>v!==press.push[i]))
   candidates.push({name:name+'+pressure',route,push:press.push});
}
const used=new Set([fixture.seed]);
for(const key of ['banks-varied','banks-local'])for(const r of (await read(key)).data)used.add(r.id);
for(const r of (await read('banks-pressure-screen')).validation)used.add(r.seed);
const rng=rand(seed),r=()=>2*rng()-1;
const cases=Array.from({length:count},()=>{
 let seed;do{seed=Math.floor(rng()*2147483647)}while(used.has(seed));used.add(seed);
 const f={...fixture,...inclineStart(fixture,seed),seed,seconds,weights:[],audit:true};
 if(rng()<alter){
   f.scale*=1+.04*r();f.speed+=.055*r();f.playerY+=.08*r();
   f.rocks=fixture.rocks.map(([x,s,y,w,d,z])=>[x+.025*r(),s,y+.028*r(),w,d,z+.032*r()]);
 }
 return f;
});
function stats(t){
 const deck=t.deck>=.4&&t.upright,clean=deck&&!t.stunTime&&!t.fall&&t.bodyTime<.05;
 const p=t.beforeDeck;
 const help=clean&&p.plant>=.05&&p.impulse>=8,heavy=help&&p.plant>=.12&&p.impulse>=20&&p.work>=3;
 const rise=help&&p.stride>=.02,strong=heavy&&rise&&p.rise>=.02;
 return {deck:+deck,clean:+clean,hit:+(deck&&!!t.hit),help:+help,heavy:+heavy,rise:+rise,strong:+strong,fall:+!!t.fall};
}
const worker=pool(workers),raw=[];
try{
 for(let first=0;first<count;first+=8){
   const group=cases.slice(first,first+8);
   const jobs=group.flatMap(f=>candidates.map(({route,push})=>({...f,route,push})));
   const out=await worker.run(jobs);
   for(const f of group)raw.push({seed:f.seed,a:candidates.map(()=>stats(out.shift()))});
   if(raw.length%48===0)console.log('sampled',raw.length);
 }
}finally{await worker.close()}
const totals=candidates.map(({name},i)=>({name,...Object.fromEntries(Object.keys(raw[0].a[0]).map(k=>[k,raw.reduce((n,r)=>n+r.a[i][k],0)]))}));
const base=totals[0];
for(const q of totals){
 q.rank=.80*q.deck+.65*q.clean+.10*q.hit-.14*q.fall+1.7*q.help+1.75*q.heavy+3*q.rise+1.6*q.strong
  -7*Math.max(0,base.deck-q.deck)-4*Math.max(0,base.clean-q.clean);
 console.log(JSON.stringify(q));
}
const winner=totals.slice().sort((a,b)=>b.rank-a.rank)[0];
const {push,route}=candidates.find(c=>c.name===winner.name);
await save(name,{weights:[],route,push,source:winner.name,validation:winner});
await save(name+'-no-pressure',{weights:[],route});
await save(name+'-panel',{opts,totals,winner,raw});
console.log('selected',winner.name);
