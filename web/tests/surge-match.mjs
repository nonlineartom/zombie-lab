import assert from 'node:assert/strict';
import {start,transfer,layout} from '../training/surge-arena.mjs';
import {generation,initialise,training,trainingFirst,snapshot} from '../training/surge-learn.mjs';
import {schedule,choose,controls,compare,cases,checkpoints} from '../training/surge-metrics.mjs';
import {validate} from '../training/surge-match.mjs';

const scenes=new Set();
for(const rows of [schedule(true),schedule(false),schedule(true,true),schedule(false,true),
  Array.from({length:training.generations*training.repeats},(_,i)=>layout(i,trainingFirst,training.seconds)),
  Array.from({length:64},(_,i)=>layout(i,681131317,12))]){
  for(const t of rows){assert.ok(!scenes.has(t.seed));scenes.add(t.seed)}
}
assert.equal(schedule(true).length,1000);assert.equal(schedule(false).length,200);
assert.equal(schedule(true).filter(x=>x.pattern).length,200);
const base={opportunities:1000,elevated:80,edges:800,fast:40,pairs:4,chance:4,control:64,far:100,distant:10,
  rush:.08,rate:.05,together:.005,paired:.10,expected:.10,nearGain:0,farRate:.10,
  excess:0,cov:0,spread:.05,cycles:.45,advance:.36,meanRising:1.1,
  hp:45,hit:1,falls:11,attackers:4,delay:8,first:7,follow:1,close:2.5,pincer:.5};
const good={...base,elevated:100,rush:.10,pairs:10,together:.0125,paired:.25,nearGain:.15,excess:.0075,cov:.03,cycles:.6};
const clumsy={...good,falls:13};
const options={drive12:start,balance12:transfer};
const rows=r=>Array.from({length:8},()=>structuredClone(r));
for(const row of [base,good,clumsy])validate(rows(row),schedule(false).slice(0,8));
for(const patch of [{hp:101},{paired:.2},{fast:0},{elevated:79},{delay:17},{first:26}]){
  assert.throws(()=>validate(rows({...base,...patch}),schedule(false).slice(0,8)));
}
const tuning=Object.fromEntries(Object.keys(controls).map(k=>[k,rows(k==='mild'?clumsy:base)]));
const pick=choose({...tuning,drive12:rows(clumsy),balance12:rows(good)},options);
assert.equal(pick.model,'balance12');assert.equal(pick.primary,'model');
const mixes=cases(pick,options);
assert.deepEqual(mixes.model.weights,mixes.private.weights);assert.equal(mixes.private.linked,false);
assert.deepEqual(mixes.individual.weights,mixes.simple.weights);assert.equal(mixes.individual.linked,false);
const test={usual:rows(base),model:rows(good),private:rows(base),transfer:rows(base),simple:rows(clumsy),individual:rows(base)};
const a=compare(test,pick);
assert.equal(a.release,'model');assert.ok(!a.tests.simple.gates.balance);
assert.equal(compare(test,pick,true).release,null);
assert.equal(compare({...test,private:rows(good)},pick).release,null);
for(const [k,change] of Object.entries({movement:{cycles:.3},pressure:{delay:9},
   pack:{attackers:3},damage:{hp:42},balance:{falls:12}})){
  const report=compare({...test,model:rows({...good,...change})},pick);
  assert.equal(report.tests.model.gates[k],false);assert.equal(report.release,null);
}
assert.throws(()=>checkpoints({spec:{quick:true}}));
const next=state=>{
  const es=initialise('drive',structuredClone(state));
  const gen=generation(es,'drive',es.state().step);
  assert.equal(gen.tasks.length,2*training.pairs*training.repeats);
  const result=gen.complete(gen.tasks.map((t,i)=>({...base,hp:20+i%30})));
  return {result,checkpoint:snapshot(es)};
};
const first=next();
assert.deepEqual(next(first.checkpoint),next(JSON.parse(JSON.stringify(first.checkpoint))));
assert.notDeepEqual(next(first.checkpoint).checkpoint.weights,first.checkpoint.weights);
console.log('Paired perturbations, resume, held-out draws, frozen controls and surge criteria passed.');
