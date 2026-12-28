// Paired local benchmark. Older engine frozen in base.ts, same models,
// controls, observations, contacts and MuJoCo for both sides.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cpus} from 'node:os';
import {loadCast,Horde} from '../../web/src/hordeWorld.ts';
import {Policy} from '../../web/src/policy.ts';
import {createFastPolicy as compact} from '../../web/src/fastPolicy.ts';
import {createFastPolicy as prior} from './base.ts';
import loadMujoco from '../../web/node_modules/@mujoco/mujoco/mujoco.js';
const read=path=>readFile(new URL('../../web/public/'+path,import.meta.url),'utf8');
const [mj,asset,student]=await Promise.all([loadMujoco(),loadCast(f=>read('lab/'+f)),read('student.json').then(JSON.parse)]);
const {cast}=asset,policies=cast.map(a=>a.policy),small=new Policy(student);
const tables=[...new Set(policies),small];
const engines=[prior,compact].map(impl=>tables.map(p=>{
 const implPolicy=impl(p);assert.notEqual(implPolicy,p);
 return implPolicy;
}));
const networkIds=policies.map(p=>tables.indexOf(p));
const full=networkIds,hybrid=full.map(i=>tables[i].id==='family_preview'?tables.length-1:i);
const labels=['previous','compact'];
const summary=values=>{
 const ordered=values.slice().sort((a,b)=>a-b);
 const q=x=>ordered[Math.ceil(ordered.length*x)-1],mean=ordered.reduce((n,x)=>n+x,0)/ordered.length;
 const r=x=>+x.toFixed(6);
 return {p10:r(q(.1)),p50:r(q(.5)),p90:r(q(.9)),mean:r(mean)};
};
const frameobs=[];
const order=r=>[0,1,1,0][r%4]?[1,0]:[0,1];
console.log(cpus()[0].model,process.version,'milliseconds',new Date().toISOString());
for(const [k,n] of labels.entries()){
 let bytes=0;
 for(const {bundle:b} of tables){
   const scratch=Math.ceil(Math.max(b.obs_dim,...b.layers.map(l=>l.out))/16)*16*16;
   const packed=b.layers.reduce((n,l)=>n+(1+l.in)*Math.ceil(l.out/16)*16*(k===0?8:4),0);
   bytes+=65536*Math.ceil((scratch+packed)/65536);
 }
 console.log(n,'allocated Wasm array bytes incl scratch and page rounding for 6 originals + 1 student',bytes);
}
async function simulate(useStudent){
 const worlds=engines.map((pool,k)=>{
   const h=new Horde(mj,asset,7,undefined,false,0,false,useStudent?student:undefined);
   h.engines=networkIds.map(i=>pool[i]);
   if(useStudent){h.student.teacher=h.engines;h.student.student=pool.at(-1)}
   return h;
 });
 try{
   const tt=[[],[]],measures=[[],[]],chunk=10;
   for(const seed of [0,7,10,27]){
     for(const h of worlds)h.reset(seed);
     const n=seed===0?150:750;
     for(let t=0;t<n;t+=chunk){
       const states=[];
       for(const k of order(t/chunk+seed)){
         const h=worlds[k],data=h.pack.data,times=[];
         for(let j=0;j<chunk;j++){
           const start=performance.now();
           h.tick();
           times.push(performance.now()-start);
           const sample=[data.qpos,data.qvel,data.ctrl];
           if(!states[j])states[j]=sample.map(a=>a.slice());
           else for(let d=0;d<sample.length;d++)assert.deepEqual(sample[d],states[j][d]);
         }
         if(seed!==0){
           tt[k].push(...times);
           measures[k].push(times.reduce((a,b)=>a+b,0)/chunk);
         }
       }
       assert.deepEqual(worlds[0].student?.stats(),worlds[1].student?.stats());
     }
     for(const h of worlds)assert.equal(h.pack.sims[0].warningCount(),0);
     if(seed!==0)console.log('seed',seed,useStudent?'selector':'full','physical equality',n,'ticks',worlds[0].student?.stats()?.compact??0,'student actions');
   }
   for(const [k,name] of labels.entries())console.log(name,useStudent?'selector':'full','single tick',JSON.stringify(summary(tt[k])),'10 ticks per block',JSON.stringify(summary(measures[k])));
   console.log('paired block ms saved',JSON.stringify(summary(measures[0].map((x,j)=>x-measures[1][j]))));
 }finally{for(const w of worlds)w.dispose()}
}
function trace(){
 const h=new Horde(mj,asset,7);h.reset(7);
 try{
   h.pack.sims.forEach(s=>{
     const observe=s.observe.bind(s);
     s.observe=(...args)=>{
       const input=observe(...args);if(h.ticks%3===0)frameobs.at(-1).push(input.slice());return input;
     };
   });
   for(let t=0;t<750;t++){if(t%3===0)frameobs.push([]);h.tick()}
 }finally{h.dispose()}
}
function bench(type,ids,slots){
 const results=[[],[]],sums=[0,0];
 for(let r=0;r<28;r++){
   for(const k of order(r)){
     const pool=engines[k],count=(slots.length===1?12:1);
     let sum=0;
     const t0=performance.now();
     for(let turn=0;turn<count;turn++){
       for(let j=0;j<frameobs.length;j++){
         const row=frameobs[(j+r*71)%frameobs.length];
         for(let z=0;z<slots.length;z++){
           const i=slots[z];
           sum+=pool[ids[i]].act(row[i])[j%14];
         }
       }
     }
     if(r>=4)results[k].push((performance.now()-t0)/frameobs.length/count);
     sums[k]+=sum;
   }
 }
 assert.equal(sums[0],sums[1]);
 const [pa,pb]=results.map(summary);
 console.log(type,JSON.stringify({previous:pa,compact:pb,savedPercent:+((1-pb.p50/pa.p50)*100).toFixed(2)}));
}
trace();
const slots=full.map((_,i)=>i);
for(const ids of [full,hybrid]){
 for(const row of frameobs)for(const i of slots){
   const p=tables[ids[i]],ref=p.act(row[i]);
   for(const pool of engines)assert.deepEqual(pool[ids[i]].act(row[i]),ref);
 }
}
console.log('bit-identical to scalar on',2*frameobs.length*full.length,'solver traces');
bench('roster-11',full,slots);
bench('roster-6student-5full',hybrid,slots);
bench('one-family',full,[0]);
bench('one-student',hybrid,[0]);
if(!process.env.NET_ONLY){await simulate(false);await simulate(true)}
