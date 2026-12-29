import assert from 'node:assert/strict';
import {AttackNet, attackSize} from '../src/attackNet.ts';
import {persona, personas} from '../src/persona.ts';
import {experiment, random} from '../training/interaction-rollout.mjs';
import {bank} from '../training/attack-learn.mjs';
import {evolve} from '../training/evolve.mjs';

for (let seed = 0; seed < 60; seed++) {
  for (let start = 0; start < 24; start += 4)
    assert.equal(new Set(personas.map((_,j) => persona(seed, start+j))).size, 4);
  for (let k = 0; k < 4; k++) assert.equal(persona(seed,5,personas[k]),k);
}
for (let id = 0; id < 11; id++)
  assert.equal(new Set(Array.from({length:100},(_,seed)=>persona(seed,id))).size,4);
for (const key of [0,1,2]) {
  const rows = bank(key,440);
  assert.ok(rows.every(r => Math.floor(r.seed/1e6) === key));
  assert.equal(new Set(rows.map(r=>r.who+'-'+r.role)).size,44);
}
const rng = random(20), weights = Array.from({length:attackSize},()=>rng()-.5);
assert.throws(() => new AttackNet(1,weights.slice(1)));
assert.throws(() => new AttackNet(1,weights.with(0,NaN)));
const net = new AttackNet(2,weights);
const step = (i,side,role) => [...net.run(i,side,role,[1,.11,-.3,.22,0,0,.35,.48,.5],.07,.1,1,.4,false,1)];
const first = step(0,0,0);
assert.notDeepEqual(first,step(0,0,0));
assert.deepEqual(first,step(0,1,0));
assert.deepEqual(first,step(1,0,0));
net.clear(0);
assert.deepEqual(first,step(0,0,0));
assert.notDeepEqual(first,step(1,0,0));
assert.notDeepEqual(first,step(0,1,3));
const train = evolve([0,0,0],rng);
const pop = train.ask(10,.1);
train.update(pop,pop.map(() => 1),.1,.1);
assert.deepEqual(train.mean,[0,0,0]);
train.update(pop,pop.map(x => x[1]),.1,.1);
assert.ok(train.mean[1] > 0);
const lab = await experiment();
try {
  for (const who of [0,4,6,7,10]) {
    const scene = {who, seed:876+who, role:who%4, attention:true, trace:true, defense:'learned'};
    const baseline = lab.run(scene);
    assert.deepEqual(lab.run({...scene,attack:weights.map(()=>0)}),baseline);
    const trial = lab.run({...scene,attack:weights});
    assert.ok(trial.maxForce <= 650.00001 && trial.hands <= trial.handContacts && trial.mouths <= trial.mouthContacts);
    assert.deepEqual(lab.run(scene),baseline);
    assert.deepEqual(lab.run({...scene,attack:weights}),trial);
    const far = lab.run({...scene,attack:weights,far:true,seconds:.1});
    assert.equal(far.damage+far.latches+far.gripPull+far.maxForce,0);
  }
} finally {lab.close()}
console.log('Per-hand history, persona draws, zero residual, reset and contact checks passed.');
