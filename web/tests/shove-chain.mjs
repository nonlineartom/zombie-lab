import assert from 'node:assert/strict';
import {LiveShoves} from '../src/shoveChain.ts';
import {shoveMeter} from '../training/shock-arena.mjs';
const count=8;
const f={count,rig:new Uint8Array(count),mobility:new Float32Array(count).fill(1),
  x:new Float32Array(count),y:new Float32Array(count),contacts:{}};
f.rig[6]=4;f.mobility[7]=0;
const live=new LiveShoves(f),events=[],score=shoveMeter(count,e=>events.push(e));
score.attach(null,f);
function contact(t,src,dst,ax=1,ay=0,speed=.82,advance=.95){
  live.sensor.time=t;score.attach.clock(t);
  live.sensor.pair(dst,src,ax,ay,speed,advance);
  f.contacts.pair(dst,src,ax,ay,speed,advance);
}
// A crawler, a falling body, a glancing touch and a head-on collision.
contact(.05,6,0);contact(.1,0,7);contact(.15,0,1,1,0,.18,.34);contact(.2,0,1,1,0,2,1.1);
assert.equal(events.length,0);
contact(.4,0,1);contact(.43,0,1);
assert.equal(events.length,1);assert.equal(live.read().links,0);
contact(.58,1,2);
// Same contact viewed in the opposite order by the spatial index.
contact(.83,3,2,-1,0,.82,.82-.95);
contact(1.27,3,4);
assert.deepEqual(events.map(e=>e.chain),[1,2,3,4]);
const before=live.read();
assert.deepEqual(before.route.slots,[0,1,2,3,4]);
assert.equal(before.peak,4);assert.equal(before.peak,score.result().peak);
assert.equal(before.links,3);assert.equal(before.links,score.result().links);
live.sensor.time=3.0;
assert.equal(live.read().route,undefined);
assert.ok(before.route,'a queued packet must keep its snapshot');
// A long pause, simultaneous collision, reversal and return to sender
// should not count as new links.
contact(3.2,4,5);contact(3.2,5,0);contact(3.65,0,3,-1);contact(4.1,3,0,-1);
assert.equal(live.read().links,before.links);
contact(5,1,2);contact(5.22,2,4);
assert.ok(live.read().route);
live.forget(2);
assert.equal(live.read().route,undefined);
contact(5.5,4,0);assert.equal(live.read().route,undefined);
live.reset();assert.deepEqual(live.read(),{links:0,peak:0,route:undefined});
console.log('Directional impacts, chain timing, exchange and reset passed');
