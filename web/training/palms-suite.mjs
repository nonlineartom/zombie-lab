// Matched launch suite. The same walker, solver, target and approach are
// used for every policy. Every rollout starts at time zero and runs to its
// full horizon. The upper half of the seed range is reserved for holdouts.
import assert from 'node:assert/strict';
import {pool,rand,read,save} from './palms-pool.mjs';
import {inclineStart} from '../src/incline.ts';
import {terrain} from './palms-terrain.mjs';
const [name,options]=process.argv.slice(2);
const {
 source='teen-five',model='broad1/best',count=64,seed=112319,workers=4,seconds=9,
 tests=['launch','shape'],ablations=true,others=[],pilot=false
}=JSON.parse(options??'{}');
if(!name)throw Error('Provide a run name');
const fixture=await read(source),main=await read(model);
assert.equal(fixture.id,5);
const layer=({weights=[],response,push,elevated,flank,route})=>({weights,response,push,elevated,flank,route});
const policies={learned:layer(main),raw:layer({})};
if(ablations)policies.originalArms={...layer(main),omitArms:true};
for(const path of others)policies[path]=layer(await read(path));
const rng=rand(seed),r=()=>2*rng()-1,used=new Set();
function launch(test){
 let s;do{s=Math.floor(rng()*2147483648)+(pilot?0:2147483648)}while(used.has(s)||s===fixture.seed);
 used.add(s);
 const start=inclineStart(fixture,s),cfg={seed:s,...start};
 if(test==='launch')return cfg;
 if(test==='shape'){
   assert.ok(Array.isArray(fixture.rocks));
   cfg.scale=fixture.scale*(1+.04*r());cfg.speed=fixture.speed+.055*r();cfg.playerY=fixture.playerY+.08*r();
   cfg.rocks=fixture.rocks.map(([x,sign,y,w,d,h,...tilt])=>[x+.025*r(),sign,y+.028*r(),w,d,h+.032*r(),...tilt]);
   return cfg;
 }
 const old=terrain(fixture),bank=terrain({grade:test,scale:fixture.scale,rocks:[]});
 cfg.grade=test;cfg.x+=bank.origin-old.origin;
 cfg.rocks=fixture.rocks.map(([x,sign,y,w,d,h,...tilt])=>[x,sign,y,w,d,h+(bank.h-old.h)/fixture.scale,...tilt]);
 return cfg;
}
function metrics(t){
 assert.equal(t.initial,0);assert.equal(t.external,0);
 const before=t.beforeDeck??{plant:t.motorPlant,seconds:t.motor,impulse:t.motorImpulse,work:t.motorWork,stride:t.motorStride,rise:t.motorRise,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
 const deck=t.deck>=.4&&t.upright;
 const finish=deck&&t.end[0]>.025&&t.end[0]<3.6&&Math.abs(t.end[1])<2.28&&t.end[2]>t.height+.69;
 const reach=deck&&!!t.hit,clean=deck&&!t.stunTime&&!t.fall&&t.bodyTime<.05;
 const powered=before.plant>=.05&&before.impulse>=8;
 const pressed=powered&&before.stride>=.02;
 return {deck,finish,reach,clean,powered,assisted:powered&&deck,assistedReach:powered&&reach,
         cleanAssisted:powered&&clean,rising:pressed&&deck,recovery:powered&&deck&&before.recovery>=.02,handHit:reach&&t.hit.part.endsWith('_hand'),
         stun:t.stunTime>0,fall:t.fall>0,earlyHit:reach&&t.hit.t<t.firstDeck,first:t.firstDeck,
         standing:t.deck,consecutive:(t.longest??0)*.005,pick:t.pick,part:t.hit?.part,hitTime:t.hit?.t,peak:t.peak,before};
}
const fields=['deck','finish','reach','clean','powered','assisted','assistedReach','cleanAssisted','rising','recovery','handHit','stun','fall','earlyHit'];
const summarize=(rows,key)=>Object.fromEntries(fields.map(f=>[f,rows.filter(e=>e[key][f]).length]));
// Two-sided exact sign test on paired discordant trials, limited to <=980
// starts per stratum. Values are descriptive and unadjusted across endpoints.
function compare(rows,key){
 return Object.fromEntries(fields.map(f=>{
   const wins=rows.filter(e=>e.learned[f]&&!e[key][f]).length;
   const losses=rows.filter(e=>!e.learned[f]&&e[key][f]).length;
   const n=wins+losses;
   let term=2**(-n),p=term;
   for(let i=1;i<=Math.min(wins,losses);i++){term*=((n-i+1)/i);p+=term}
   return [f,{wins,losses,delta:(wins-losses)/rows.length,p:Math.min(1,2*p)}];
 }));
}
const worker=pool(workers),suites={};
try{
 for(const kind of tests){
   const rows=Array.from({length:count},()=>({start:launch(kind)}));
   assert.ok(count<=980);
   for(let i=0;i<rows.length;i+=16){
     const group=rows.slice(i,i+16);
     const jobs=group.flatMap(({start})=>Object.values(policies).map(params=>({
       ...fixture,...start,...params,seconds,quick:false,audit:!pilot
     })));
     const outcomes=await worker.run(jobs);
     for(const row of group)for(const key of Object.keys(policies))row[key]=metrics(outcomes.shift());
   }
   const summary=Object.fromEntries(Object.keys(policies).map(key=>[key,summarize(rows,key)]));
   const paired=Object.fromEntries(Object.keys(policies).slice(1).map(key=>[key,compare(rows,key)]));
   suites[kind]={summary,paired,rows};
   await save(name,{source,model,pilot,count,seed,seconds,policies,suites});
   console.log(kind,count,JSON.stringify(summary),JSON.stringify({deck:paired.raw.deck,assisted:paired.raw.assisted}));
 }
}finally{await worker.close()}
