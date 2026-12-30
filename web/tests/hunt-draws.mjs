import assert from 'node:assert/strict';
import {separate,summarize} from '../training/hunt-draws.mjs';

const miss={order:'afbc',first:-1,attack:null,mask:0,time:null,hp:0};
const bite={...miss,first:1,attack:'mouth',mask:2,time:2.25,hp:9};
const hand={...miss,first:0,attack:'hand',mask:1,time:1.75,hp:4,order:'fabc'};
const none=separate(miss,miss),one=separate(bite,miss),both=separate(bite,hand),same=separate(hand,hand);
assert.equal(none.body,0);assert.equal(none.onlyOne,0);
assert.equal(one.body,0);assert.equal(one.team,1);assert.equal(one.onlyOne,1);
assert.equal(both.body,1);assert.equal(both.kind,1);assert.equal(both.time,.5);
assert.equal(both.hp,1);assert.equal(both.gap,5);assert.equal(both.differentRoles,2);
assert.deepEqual(both,separate(hand,bite));
function row(seed,guard,comparison){
  const by={shuffle:[comparison],roles:[comparison,comparison],private:[none,none]};
  return {seed,guard,hunt:{by},wild:{by}};
}
const fixtures=[row(1,false,same),row(1,true,both),row(2,false,none),row(2,true,one)];
const t=summarize(fixtures);
assert.equal(t.layouts,2);
assert.equal(t.hunt.shuffle.total,4);
assert.equal(t.hunt.shuffle.both.mean,.5);
assert.equal(t.hunt.shuffle.onlyOne.mean,.25);
assert.equal(t.hunt.shuffle.body.n,2);
assert.equal(t.hunt.shuffle.body.mean,.5);
// A complete block always preserves the guard pairing. The only start
// with two hits contributes one changed and one unchanged attacker.
assert.equal(t.hunt.shuffle.body.lo,.5);assert.equal(t.hunt.shuffle.body.hi,.5);
assert.equal(t.wild.roles.total,8);
assert.equal(t.wild.roles.body.n,4);
assert.equal(t.wild.roles.time.mean,.25);
assert.equal(t.wild.private.body.n,0);
assert.equal(t.wild.private.body.mean,null);
assert.throws(()=>summarize(fixtures.slice(0,3)));
console.log('Role changes, misses and private draw comparisons retain matched pairs.');
