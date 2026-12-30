import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {closingInputs} from '../src/closingStep.ts';
import {ClosingNet,closingSize,closingPick,closingValue} from '../src/closingNet.ts';

const w=Array(closingSize).fill(0);
const sample=new Float32Array(closingInputs);
assert.throws(()=>new ClosingNet([]),/Invalid/);
assert.throws(()=>new ClosingNet(w.with(3,NaN)),/Invalid/);
const blank=new ClosingNet(w);
assert.throws(()=>blank.predict(sample.slice(1)),/inputs/);
const q=blank.predict(sample).slice();
const caution={fall:4,cost:.04,caution:0};
assert.equal(q.length,36);
for(let i=0;i<q.length;i++)assert.equal(q[i],i%9<2?0:.5);
assert.equal(closingPick(q,{fall:0,cost:0,caution:0}),0);
for(let a=1;a<4;a++){
  const r=q.slice();
  r[9*a+3]=.75;
  assert.equal(closingPick(r,caution),a);
  assert.equal(closingPick(r,{...caution,caution:1}),0);
  r[9*a+5]=1;
  assert.equal(closingPick(r,caution),0);
  assert.ok(closingValue(r,a,0)>closingValue(r,0,0));
}

export async function parity(root){
  const read=k=>readFile(join(root,k+'.json'),'utf8').then(JSON.parse);
  const {weights}=await read('model'),{x,expected}=await read('parity');
  const net=new ClosingNet(weights);
  let worst=0;
  assert.ok(x.length>0);assert.equal(x.length,expected.length);
  for(const [i,o] of x.entries()){
    const inputs=Float32Array.from(o);
    const y=net.predict(inputs);
    assert.equal(expected[i].length,y.length);
    for(let j=0;j<y.length;j++)worst=Math.max(worst,Math.abs(expected[i][j]-y[j]));
    inputs[51]=0;
    const t=net.predict(inputs);
    for(let j=9;j<t.length;j++)assert.equal(t[j],t[j%9]);
    assert.equal(closingPick(t,caution),0);
  }
  assert.ok(worst<.00001,'Decoder error '+worst);
  console.log(x.length,'observations, four options, nine outcomes. Max error',worst);
  return worst;
}
if(import.meta.main&&process.argv[2])await parity(process.argv[2]);
