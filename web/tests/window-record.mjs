// Every choice has a single observation, three alternatives and its own
// cooldown. A choice near the end can outlast the recorded chase.
import assert from 'node:assert/strict';
import {checkOffers} from '../training/window-record.mjs';

const offers=Array.from({length:26},()=>[]);
const outputs=Array.from({length:21},(_,j)=>j%7===6?-1200:500);
const route={offers};
offers[2].push([1000,0,0,0,...outputs],[3000,2,1,0,...outputs]);
offers[4].push([1000,1,1,1,...outputs],[15800,1,1,0,...outputs]);
const expected=Array(78).fill(0);
expected[6]=expected[8]=1;expected[13]=2;
assert.deepEqual(checkOffers(route,16,expected),expected);
function corrupt(i,j,col,x){
  const r=structuredClone(route);
  r.offers[i][j][col]=x;
  assert.throws(()=>checkOffers(r,16));
}
corrupt(2,0,0,800);
corrupt(2,1,0,2800);
corrupt(4,1,0,15750);
corrupt(4,1,0,16000);
corrupt(2,1,1,3);
corrupt(2,0,3,1);
corrupt(4,0,2,-1);
corrupt(2,0,4,-1);
corrupt(2,0,10,Infinity);
corrupt(2,1,16,1001);
expected[8]--;
assert.throws(()=>checkOffers(route,16,expected));
offers[4][0].pop();
assert.throws(()=>checkOffers(route,16));
console.log('Per-body rush decisions, timing, alternatives and withdrawal checks passed.');
