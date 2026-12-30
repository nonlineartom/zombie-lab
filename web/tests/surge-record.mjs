import assert from 'node:assert/strict';
import {highlight,verifyRoute,rolesFor} from '../training/surge-record.mjs';

const mock=()=>{
  const strides=Array.from({length:36},(_,t)=>t<15?null:[0,Array(26).fill(null)]);
  return {roles:Array.from({length:26},(_,i)=>i%4),strides,events:[],xy:Array(54*35).fill(0)};
};
const a=mock(),b=mock();
const no={fast:0,pairs:0,opportunities:0,elevated:0,edges:0,first:-1,hp:0};
assert.equal(highlight(a,b),null);
verifyRoute(a,no,7);
function run(item,k,i,j){
  const x=item.strides[k];
  x[0]=(1<<i)|(1<<j);x[1][i]=[704,228,463,j];x[1][j]=[940,321,645,i];
}
for(const k of [15,16])run(b,k,25,3);
b.events=[[3910,25,'hand',7,84,93],[3910,3,'hand',5,64,41]];
const yes={fast:4,pairs:4,opportunities:4,elevated:4,edges:4,first:25,hp:12};
verifyRoute(b,yes,7);
assert.equal(highlight(a,b).at,3000);
const late=mock();
run(late,16,25,3);
assert.equal(highlight(a,late),null);
run(late,15,25,3);
assert.equal(highlight(a,late).at,3000);
assert.deepEqual(highlight(b,b),null);
b.events[0][3]=100;
assert.equal(highlight(a,b).who,25);
const spent=mock();spent.events=[[1270,16,'mouth',100,0,22]];
assert.equal(highlight(spent,b),null);
verifyRoute(b,{...yes,hp:100},7);
const saved=structuredClone(b);
b.strides[15][1][3][0]=618;
assert.throws(()=>verifyRoute(b,{...yes,hp:100},7));
saved.strides[15][1][3][3]=3;
assert.throws(()=>verifyRoute(saved,{...yes,hp:100},7));
assert.deepEqual(rolesFor('model').slice(0,2),['private','model']);
assert.deepEqual(rolesFor('simple').slice(0,2),['individual','simple']);
console.log('Simultaneous damage, paired runs, timings, speed samples and counterexamples passed.');
