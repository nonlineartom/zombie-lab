// Hold everything through the first impact (or a failed reach) fixed.
// Re-run that entire approach with each hand policy on the next step.
import assert from 'node:assert/strict';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {samplePairs} from './tandem-sample.mjs';
import {experiment,moves,labels} from './tandem-arena.mjs';
import {reasons,followInputs,followSelf} from '../src/follow.ts';
import {StrikeNet} from '../src/strike.ts';
import {strikeWeights} from '../src/strikeWeights.ts';

const strike=new StrikeNet(strikeWeights);

export const actions=['reflex','mixed','hold','bite'];
const meta=['index','tick','guard','move','role','partner','prior','reason','swap','rescore'];
const width=meta.length+followInputs+labels.length*actions.length;
const limit=175,until=102;

export function branch(lab,t){
  const swap=!!(Math.floor(t.index/12)%2);
  const params={...t,swap,limit,until,move:moves[t.move]};
  const path=choice=>lab.run({...params,react:(x,i,prior,reason,decision)=>
    !i&&!decision?choice:undefined});
  const first=path(0);
  if(!first)return null;
  const {decision,roles}=first;
  const {x,k,prior,reason}=decision;
  assert.equal(decision.i,0);assert.equal(first.active,until);
  assert.equal(x[32+roles[0]],1);assert.equal(x[72+prior],1);
  assert.ok(k>0&&k<limit&&reasons[reason]);
  const y=[first.y];
  for(let j=1;j<actions.length;j++){
    const row=path(j);
    assert.deepEqual(row.decision,decision,'The initial reach must be identical');
    assert.deepEqual(row.roles,roles);
    assert.equal(row.active,until);
    y.push(row.y);
  }
  // A simple control sees the new pose and just asks the original strike
  // planner to choose again, without a memory of the first attempt.
  strike.x.set(x.subarray(0,strike.x.length));
  const rescore=strike.choose(roles[0]);
  const values=Float32Array.of(t.index,k,+t.guard,t.move,...roles,prior,reason,+swap,rescore,...x,...y.flat());
  assert.equal(values.length,width);assert.ok(values.every(Number.isFinite));
  return values;
}
if(workerData?.type==='follow-sample'){
  const lab=await experiment();
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>branch(lab,t)));
  });
}
if(isMainThread&&import.meta.main){
  const [dir='results/follow1',size='384',first='162700191']=process.argv.slice(2);
  const config={inputs:followInputs,self:followSelf,width,labels,reasons,actions,meta,limit,until};
  assert.equal(+size%24,0,'Balance both starting orders and both defence settings');
  await samplePairs(import.meta.url,'follow-sample',[dir,size,first],config);
}
