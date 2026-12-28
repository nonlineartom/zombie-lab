// Check provenance and paired claims on a completed evaluation without
// selecting a new policy. Uses the immutable policy snapshots in the suite.
import assert from 'node:assert/strict';
import {read} from './palms-pool.mjs';
import {inclineStart} from '../src/incline.ts';
const key=process.argv[2]??'banks-holdout';
assert.ok(['banks-holdout','banks-fresh'].includes(key));
const run=await read(key),fixture=await read(run.source),panel=await read('banks-candidate-panel');
const candidate=await read(run.model),prior=await read('load2/best');
const quiet=run.model+'-no-pressure',old=['choice1-holdout','load1-holdout','load2-holdout','press-path-holdout','broad2-holdout','broad3-holdout'];
assert.equal(run.pilot,false);assert.equal(run.seconds,9);
if(key==='banks-holdout'){
 assert.equal(candidate.source,panel.winner.name);
 assert.equal(candidate.source,'banks-pilot');
 assert.deepEqual(candidate.route,(await read(candidate.source)).route);
}else{
 assert.equal(run.model,'banks-rise');assert.equal(candidate.source,'banks-varied');
 assert.deepEqual(run.policies['banks-candidate'].route,(await read('banks-candidate')).route);
 old.push('banks-holdout');
}
assert.deepEqual(candidate.push,prior.push);
assert.deepEqual(run.policies.learned,{weights:[],route:candidate.route,push:prior.push});
assert.deepEqual(run.policies['load2/best'],{weights:[],route:prior.route,push:prior.push});
assert.deepEqual(run.policies[quiet],{weights:[],route:candidate.route});
assert.deepEqual(run.policies.originalArms,{...run.policies.learned,omitArms:true});
assert.deepEqual(run.policies.raw,{weights:[]});
assert.equal(fixture.id,5);assert.equal(fixture.grade,'banks');
for(const key of ['banks-local','banks-varied'])for(const r of (await read(key)).data)assert.ok(r.id<2**31);
for(const r of panel.raw)assert.ok(r.seed<2**31);
for(const r of (await read('banks-pressure-screen')).validation)assert.ok(r.seed<2**31);
const used=new Set();
for(const file of old){
  for(const {rows}of Object.values((await read(file)).suites))for(const r of rows)used.add(r.start.seed);
}
const all=[];
for(const [kind,{rows}] of Object.entries(run.suites)){
 assert.equal(rows.length,run.count);
 for(const r of rows){
   const {seed}=r.start;
   assert.ok(seed>=2**31&&!used.has(seed));used.add(seed);
   for(const [k,v] of Object.entries(inclineStart(fixture,seed)))assert.equal(r.start[k],v);
   assert.equal(Boolean(r.start.rocks),kind==='shape');
   for(const key of Object.keys(run.policies)){
     const t=r[key],p=t.before;
     assert.equal(t.powered,p.plant>=.05&&p.impulse>=8);
     assert.equal(t.cleanAssisted,t.powered&&t.clean);
     assert.equal(t.rising,t.assisted&&p.stride>=.02);
   }
 }
 all.push(...rows);
}
const hand=all.filter(r=>r.learned.cleanAssisted),moving=hand.filter(r=>r.learned.rising);
for(const [key,rows]of [['clean assisted',hand],['loaded rise',moving]]){
 const tally={};
 for(const other of ['raw','originalArms',quiet,'load2/best']){
   tally[other]=rows.filter(r=>!r[other].deck).length;
 }
 const allFail=rows.filter(r=>Object.keys(tally).every(k=>!r[k].deck)).length;
 const net=rows.filter(r=>r.learned.before.lift>0).length;
 console.log(key,rows.length,'of which each control failed',tally,'all four failed',allFail,'net positive vertical motion',net);
}
console.log('Verified',all.length,'fresh launches ×',Object.keys(run.policies).length,'controllers');
