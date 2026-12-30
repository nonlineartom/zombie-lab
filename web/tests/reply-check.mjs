import assert from 'node:assert/strict';
import {protocol,conditional} from '../training/reply-check.mjs';
import {labels} from '../training/tandem-arena.mjs';

const setup=protocol(),smoke=protocol(true);
assert.equal(setup.trigger,'strike');
assert.equal(setup.isolate.teams.length,22);
assert.equal(setup.fight.teams.length,44);
assert.equal(setup.isolate.n*22,8448);
assert.equal(setup.fight.n*44,10560);
for(const k of ['isolate','fight']){
  assert.notEqual((setup[k].start-smoke[k].start)%37,0);
  assert.equal(setup[k].n%24,0);
}
// Pairings provide different numbers of opportunities. For the pooled
// mean give each opportunity one vote. Resample complete body pairs.
const values=x=>Object.fromEntries([...labels,'value'].map(k=>[k,x]));
const row=(a,b)=>({changed:+(a!==b),keep:values(a),reply:values(b)});
const t=conditional([[row(0,1)],[row(1,0),row(1,0),row(1,1)],[]]);
assert.deepEqual(t.counts,[1,3,0]);assert.equal(t.n,4);
assert.equal(t.changed,.75);assert.equal(t.delta.damage,-.25);
assert.equal(t.interval.value.hi,1);
assert.equal(t.interval.value.lo,-2/3);
assert.throws(()=>conditional([[],[]]));
console.log('Clean-hit experiment holds out 66 pairings and samples whole pairs.');
