import assert from 'node:assert/strict';
import {survival,monitor} from '../training/hunt-endurance.mjs';
assert.deepEqual(survival([],60),{out:0,life:60,timeToHalf:60,attackers:0});
const events=[{i:0,t:1,damage:0},{i:1,t:1,damage:20},{i:1,t:20,damage:30},
  {i:2,t:21.0050000006,damage:10},{i:3,t:21.0050000006,damage:50},{i:0,t:24,damage:30}];
assert.deepEqual(survival(events,60),{out:1,life:21.005,timeToHalf:20,attackers:3});
assert.deepEqual(survival(events.slice(0,3),60),{out:0,life:60,timeToHalf:20,attackers:1});
assert.throws(()=>survival(events,15));
const observer=monitor(60);
const h={player:{x:0,y:0},fight:{measure:{damage:0,maxForce:0,maxHold:0}},
  actors:[{x:0,y:0,up:true},{x:0,y:0,crawler:true}]};
observer.beforeTick(h);
for(let k=0;k<3000;k++){
  h.fight.measure.damage=k>=1999?10:0;
  observer.afterTick(h,k,+(k>=500),k>=1500);
}
const row=observer.result({events:[{i:0,t:40,damage:10}],seconds:60,damage:10,travel:0,firstHit:40,
  identities:[1,2],threat:5/6,upright:1,nearby:5/6,pincer:.5,falls:0});
assert.equal(row.longestClear,10);assert.equal(row.clear10,1);
assert.deepEqual(row.bins.map(b=>b.hp),[0,0,0,10,10,10]);
assert.throws(()=>observer.afterTick({...h,player:{x:12,y:0}},0,0,false));
console.log('Minute pursuit HP boundary, stop times and clear intervals passed.');
