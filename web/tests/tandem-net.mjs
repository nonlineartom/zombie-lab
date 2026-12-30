import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {TandemNet,timingSize} from '../src/tandemNet.ts';
import {pairInputs} from '../src/tandem.ts';

export function parity(model,fixture){
  const net=new TandemNet(model);
  assert.equal(fixture.x.length,32);
  let error=0;
  for(const [i,row] of fixture.x.entries()){
    const x=Float32Array.from(row),role=x.indexOf(1,32)-32;
    assert.ok(role>=0&&role<4);
    const target=fixture.y[i].flat(),p=net.predict(x);
    assert.equal(p.length,target.length);
    for(let k=0;k<p.length;k++)error=Math.max(error,Math.abs(p[k]-target[k]));
    assert.equal(net.choose(x,role),fixture.choices[i]);
    assert.equal(net.choose(x,role,0),fixture.free[i]);
  }
  assert.ok(error<1e-5);
  return error;
}
if(import.meta.main){
  const [folder]=process.argv.slice(2);
  const roles=Array.from({length:4},()=>Array(12).fill(0));
  const weights=Array(timingSize).fill(0);
  const model={weights,utility:roles,cost:0};
  const x=new Float32Array(pairInputs);
  assert.throws(()=>new TandemNet({...model,cost:-1}));
  assert.throws(()=>new TandemNet({...model,utility:roles.slice(1)}));
  assert.throws(()=>new TandemNet({...model,weights:weights.with(6,NaN)}));
  const net=new TandemNet(model);
  assert.throws(()=>net.predict(x.slice(1)));
  assert.ok(net.predict(x).every(v=>v===.5));
  assert.equal(net.choose(x,0),0);
  roles[2][8]=3;
  weights[weights.length-12+8]=1;
  const biased=new TandemNet(model);
  assert.equal(biased.choose(x,0),0);
  assert.equal(biased.choose(x,2),3);
  assert.equal(biased.choose(x,2,null),0);
  assert.equal(biased.choose(x,2,1),0);
  if(folder){
    const get=async file=>JSON.parse(await readFile(join(folder,file+'.json'),'utf8'));
    console.log('Tandem parity error',parity(await get('weights'),await get('tandem')));
  }else{
    const load=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
    const checkpoint=await load('../../evidence/hunt/tandem-weights.json');
    const sample=await load('./fixtures/tandem.json');
    console.log('Tandem parity error',parity(checkpoint,sample));
  }
  console.log('Timing head, costs and role sensitivity passed',timingSize);
}
