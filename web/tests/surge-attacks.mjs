import assert from 'node:assert/strict';
import {aftermath} from '../training/surge-attacks.mjs';
const score=(links,hits,seconds=16)=>aftermath({links,hits},{hp:hits.reduce((v,t)=>v+t[2],0),
  pairs:links.length,first:hits[0]?.[1]??-1,attackers:new Set(hits.map(t=>t[1])).size},seconds).result;
const focus=[[15,0,25]];
const sample=[[15,0,25],[15,25,0],[15,3,25],[16,0,25]];
assert.deepEqual(score(sample,[[3000,1,2],[3020,0,6],[3430,0,3],[4345,25,5],[7780,25,12]]),
  {attempt:1,one:1,both:1,pairedHP:14,otherHP:14,strikers:2,first:0,opening:1});
const late=score(focus,[[3000,0,7],[7000,25,4],[7005,0,6]]);
assert.equal(late.both,0);assert.equal(late.pairedHP,4);assert.equal(late.strikers,1);
// The later sighting must not join attacks that straddle it into one pairing.
const split=score([...focus,[18,25,0]],[[3500,25,3],[7520,0,12]]);
assert.equal(split.strikers,2);assert.equal(split.first,1);assert.equal(split.both,0);
assert.equal(score([[60,2,3]],[[16000,2,3]]).pairedHP,3);
assert.equal(score([[61,2,3]],[[16000,2,3]]).attempt,0);
assert.equal(score(focus,[[2700,0,100]]).attempt,0);
assert.equal(score(focus,[[3000,0,100]]).attempt,0);
assert.equal(score(focus,[]).attempt,1);
assert.throws(()=>score([[15,25,0],[15,25,3]],[]));
assert.throws(()=>score(focus,[[2900,0,98],[3200,0,4]]));
assert.throws(()=>score(focus,[[3200,0,4],[2900,0,5]]));
assert.throws(()=>score([[15,1,1]],[]));
console.log('Time boundaries, overlapping pairs, last 100 HP and duplicate damage checks passed.');
