import assert from 'node:assert/strict';
import {checkTiming} from '../training/check-timing.mjs';

const near=j=>[960,411,601,j];
const timeline={
  roles:[0,1,2,3],
  strides:[null,[15,[near(2),near(2),near(0),near(-1)]],[11,[near(2),near(3),null,near(2)]]],
  events:[[755,2,'grip',0],[910,0,'hand',41],[910,3,'hand',42],[915,1,'mouth',24],[920,0,'hand',5]]
};
const links=[[1,0,2],[1,1,2],[1,2,0],[2,1,3]];
const hits=[[910,0,41],[910,3,42],[915,1,17]];
const contacts=[[755,2,'grip',0],[910,0,'hand',41],[910,3,'hand',42],[915,1,'mouth',17]];
const report={roles:'afbc',runs:{model:{hits,links,contacts}}};
assert.deepEqual(checkTiming(timeline,report,'model'),[3,4]);
function reject(f){
  const t=structuredClone(timeline);
  f(t);
  assert.throws(()=>checkTiming(t,report,'model'));
}
reject(t=>t.strides[1][0]^=1);
reject(t=>t.strides[2][1][1][3]=0);
reject(t=>t.events[3][0]+=5);
reject(t=>t.events[0][2]='parry');
reject(t=>t.events[1][1]=3);
reject(t=>t.events[2][3]--);
reject(t=>t.roles.reverse());
console.log('Time, capped damage, roles and directed pair matching passed.');
