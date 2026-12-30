import assert from 'node:assert/strict';
import {join} from 'node:path';
import {read} from '../training/surge-learn.mjs';
import {WindowNet,windowSize,windowHeads,selectRush,learnedChoice} from '../src/windowNet.ts';
import {windowInputs} from '../src/rushWindow.ts';

const folder=process.argv[2]??'../evidence/hunt/windows';
const model=await read(join(folder,'model.json'));
const {x,y}=await read(join(folder,'reference.json'));
const net=new WindowNet(model);
assert.equal(model.weights.length,windowSize);
assert.ok(x.length===32&&y.length===x.length);
let worst=0;
for(const [i,row] of x.entries()){
  assert.equal(row.length,windowInputs+1);
  const features=Float32Array.from(row.slice(0,-1)),id=model.roster[row.at(-1)];
  const actual=net.predict(id,features),expected=y[i].flat();
  assert.equal(actual.length,windowHeads.length*3);
  assert.equal(expected.length,actual.length);
  for(let j=0;j<actual.length;j++){
    const error=Math.abs(expected[j]-actual[j]);worst=Math.max(worst,error);
    assert.ok(error<.00002,'Mismatched output on '+i+' at '+j+' by '+error);
  }
}
const rule={risk:3,cost:1,minGain:.01,near:false};
const ref=new Float32Array(21);
assert.equal(selectRush(ref,rule),0);
ref[9]=.4;assert.equal(selectRush(ref,rule),1);
ref[17]=.2;assert.equal(selectRush(ref,rule),2);
ref[14]=.9;assert.equal(selectRush(ref,rule),1);
assert.equal(learnedChoice(net,{...rule,near:true})(1,model.roster[1],new Float32Array(windowInputs)),0);
assert.throws(()=>new WindowNet({...model,weights:model.weights.slice(1)}));
assert.throws(()=>new WindowNet({...model,heads:[...model.heads].reverse()}));
assert.throws(()=>net.predict('unknown',new Float32Array(windowInputs)));
assert.throws(()=>learnedChoice(net,{...rule,cost:-.1}));
console.log('Matched',x.length*21,'PyTorch outputs, maximum absolute error',worst);
