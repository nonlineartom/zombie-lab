import {readFile} from 'node:fs/promises';
import {strikeWeights,holdWeights,biteWeights} from '../src/strikeWeights.ts';
import assert from 'node:assert/strict';
import {StrikeNet,strikeSize} from '../src/strike.ts';
import {attackWeights} from '../src/attackWeights.ts';
import {experiment} from '../training/interaction-rollout.mjs';
import {approaches} from '../training/strike-sample.mjs';

const weights=Array(strikeSize).fill(0);
assert.throws(()=>new StrikeNet(weights.slice(1)));
assert.throws(()=>new StrikeNet(weights.with(0,Infinity)));
const policy={weights,hold:attackWeights,bite:attackWeights};
const lab=await experiment();
try{
  let matched=0;
  for(const s of approaches(11,7000000)){
    const trial={...s,seconds:2.4};
    const single=lab.run({...trial,attack:attackWeights});
    const base=lab.run(trial);
    assert.deepEqual(single.onset,base.onset);
    // Select each branch with a constant output bias. Every specialist
    // uses the same nonzero weights here. The original (index 0) has none.
    for(let k=0;k<4;k++){
      const options={...policy,weights:weights.with(weights.length-32+k*8,2)};
      const {decision,...r}=lab.run({...trial,attack:attackWeights,strike:options});
      if(r.onset){assert.equal(decision,k);matched++}
      assert.deepEqual(r,k===0?base:single,'state leaked from another expert');
    }
  }
  assert.ok(matched>=20);
}finally{lab.close()}
console.log('Matched approaches and four independent strike policies passed.');

const learned=new StrikeNet(strikeWeights);
const fixture=JSON.parse(await readFile(new URL('fixtures/strike.json',import.meta.url)));
let maxError=0;
for(const [i,x] of fixture.x.entries()){
  learned.x.set(x);
  const y=learned.predict(learned.x);
  assert.equal(y.length,32);
  for(const [k,p] of y.entries())maxError=Math.max(maxError,Math.abs(p-fixture.pred[i][k]));
  const role=x.slice(32).indexOf(1);
  assert.equal(learned.choose(role),fixture.choice[i]);
}
assert.ok(maxError<2e-5);
assert.equal(holdWeights.length,attackWeights.length);
assert.equal(biteWeights.length,attackWeights.length);
assert.notDeepEqual(holdWeights,biteWeights);
console.log('Strike outcomes and decisions agree with PyTorch, maximum error',maxError);
