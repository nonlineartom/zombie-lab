import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ApproachNet,approachSize} from '../src/approach.ts';
import {approachWeights} from '../src/approachWeights.ts';

const {obs,result}=JSON.parse(await readFile(new URL('fixtures/approach.json',import.meta.url)));
const net=new ApproachNet(approachWeights);
assert.equal(approachWeights.length,approachSize);
assert.throws(()=>new ApproachNet(approachWeights.slice(1)));
assert.throws(()=>new ApproachNet(approachWeights.with(1,NaN)));
let maxError=0;
for(const [i,x] of obs.entries()){
  const y=net.predict(Float32Array.from(x));
  assert.ok(y[0]>=0&&y[0]<=1);
  y.forEach((v,k)=>{maxError=Math.max(maxError,Math.abs(v-result[i][k]))});
}
assert.ok(maxError<1e-5,'PyTorch disagrees with browser '+maxError);
console.log('Motion and fall prediction agree on',obs.length,'examples, maximum error',maxError);
