// One-thread instrumented playback of the recorded player, near roots and
// measured MuJoCo surfaces. Optionally compare the production solver to a
// pinned copy at every step, including contact order and foot placement.
import {deserialize} from 'node:v8';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import assert from 'node:assert/strict';
import {compareState} from './contact-state.mjs';
import {PhysicalGround} from '../src/physicalGround.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {CrowdFlow as Reference} from '../../evidence/crush/prior-speed/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {district} from '../src/district.ts';
const file=process.argv[2];
assert.ok(file,'provide a local contact-capture.mjs recording');
const profile=process.argv.includes('profile'),compare=process.argv.includes('compare');
const fast=!process.argv.includes('uncached');
const {meta,stride,events}=deserialize(gunzipSync(readFileSync(file)));
const count=+(process.env.CONTACT_COUNT??meta.count);
const ticks=+(process.env.CONTACT_TICKS??events.length);
const seed=+(process.env.CONTACT_SEED??meta.seed);
assert.ok(ticks>0&&ticks<=events.length&&count>meta.near);
for(const e of events)for(const b of e.bodies)if(b.ground)Object.setPrototypeOf(b.ground,PhysicalGround.prototype);
const n=count-meta.near;
const pair=(compare?[Reference,CrowdFlow]:[process.argv.includes('prior')?Reference:CrowdFlow]).map(C=>new C(n,seed,district,true,fast));
const falls=pair.map(f=>{f.stride.set(stride);return new Knockdowns(f)});
const c=pair.at(-1).constraints;
const keys=['x','y','z','yaw','phase','knockdown','floorHeight'];
const hash=createHash('sha256');
const view=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const tracked=keys.map(k=>view(pair.at(-1)[k]));
const check=compare?compareState(...pair,...falls):undefined;
let data,early,later;
const counters=()=>({times:pair.map(()=>[]),counts:{},costs:{},steps:0});
early=counters();later=counters();
function watch(obj,name,key=name){
 const fn=obj[name].bind(obj);
 obj[name]=(...args)=>{
  const s=performance.now();
  const r=fn(...args);
  const d=performance.now()-s;
  data.costs[key]=(data.costs[key]??0)+d;
  data.counts[key]=(data.counts[key]??0)+1;
  if(key==='sweep'){
   data.counts.pairTests=(data.counts.pairTests??0)+obj.pair.count;
   data.counts.fixedTests=(data.counts.fixedTests??0)+obj.fixed.count;
  }
  return r;
 };
}
if(profile){
 const f=pair.at(-1);
 for(const name of ['steer','yieldGap','pairs','separate','advance'])watch(f,name);
 for(const name of ['begin','build','sweep','sample','supports','silhouettes','untangle','focus'])watch(c,name);
 if(c.refocus)watch(c,'refocus');
 watch(f.steps,'update','feet');
 watch(c.relief,'finish','relief');
 watch(f.field,'update','route');
}
for(let t=0;t<ticks;t++){
 data=t<1200?early:later;data.steps++;
 const {dt,px,py,bodies}=events[t];
 for(let u=0;u<pair.length;u++){
   const j=(u+t)%pair.length;
   const start=performance.now();pair[j].step(dt,px,py,bodies);
   data.times[j].push(performance.now()-start);
 }
 for(const v of tracked)hash.update(v);
 if(check)check(t);
 if(profile&&t%300===299)console.error(t+1,Math.round(data.counts.pairTests/data.steps),Math.round(data.counts.build/data.steps*100)/100,falls.at(-1).down);
}
const digest=hash.digest('hex');
if(count===meta.count&&seed===meta.seed&&ticks===events.length)assert.equal(digest,meta.digest);
const rnd=x=>+x.toFixed(4);
function report(x){
 if(!x.steps)return null;
 const avg=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,rnd(v/x.steps)]));
 const stats=x.times.map(a=>{
  a.sort((a,b)=>a-b);const q=t=>rnd(a[Math.floor(a.length*t)]);
  return {mean:rnd(a.reduce((m,v)=>m+v,0)/x.steps),p50:q(.5),p95:q(.95),total:rnd(a.reduce((m,v)=>m+v,0))};
 });
 return {ticks:x.steps,stats,...(profile?{ms:avg(x.costs),calls:avg(x.counts)}:{})};
}
console.log(JSON.stringify({machine:cpus()[0].model,node:process.version,seed,count,ticks,compare,fast,digest,early:report(early),late:report(later)}));
