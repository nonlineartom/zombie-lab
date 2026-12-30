import assert from 'node:assert/strict';
import {probes} from '../training/crew-screen.mjs';

function state(role,metres,heard=0,neighbours=0,previous=0){
  const x=new Float32Array(58);
  x[44+role]=1;x[1]=(metres-3)/4;x[37]=heard;x[57]=neighbours/4;x[43]=previous/2;
  return x;
}
const fast=state(1,3,.18),caller=state(2,4,.08,1);
assert.ok(probes.guardCall(fast)&&!probes.answer(fast));
assert.ok(probes.lead(caller)&&!probes.lead(state(2,4,.08)));
assert.ok(probes.lead(state(3,4,.25))&&!probes.lead(state(3,4,.20)));
assert.ok(probes.call(state(2,5,.28))&&!probes.call(state(0,5,.28)));
assert.ok(probes.space(state(0,4.37))&&!probes.space(state(0,4.35)));
assert.ok(probes.replyAtRange(caller)&&!probes.replyAtRange(state(2,3,.5)));
for(let role=0;role<4;role++)assert.equal(!!probes.split(state(role,5)),role===0||role===3);
assert.ok(probes.once(fast)&&!probes.once(state(1,3,.18,0,2)));
console.log('Role, reply distance, local caller, previous pace and hearing checks passed.');
