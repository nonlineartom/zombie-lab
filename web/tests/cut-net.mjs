import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {cutMoves} from '../src/cutMoves.ts';
import {closingHeads} from '../src/closingNet.ts';
import {CutNet,cutSize,cutPick} from '../src/cutNet.ts';

assert.equal(cutSize,9471);
assert.throws(()=>new CutNet(Array(50).fill(1)),/Invalid closing/);
const sample=new Float32Array(64),blank=new CutNet(Array(cutSize).fill(0));
assert.throws(()=>blank.predict(sample.slice(1)),/Wrong closing/);
const sampleY=blank.predict(sample);
assert.equal(sampleY.length,81);
for(let i=0;i<sampleY.length;i++)assert.equal(sampleY[i],i%9<2?0:.5);

const profile={fall:3,change:.03,caution:.2,turn:.008,far:.03};
assert.equal(cutPick(sampleY,sample,profile),0);
for(let i=1;i<9;i++){
  const data=sampleY.slice();data[i*9+3]=.8;
  assert.equal(cutPick(data,sample,profile),i);
  data[i*9+5]=.95;
  assert.equal(cutPick(data,sample,profile),0);
}
// The same small advantage can warrant an inside turn close to the
// player and keeping an intercept line while further out.
const crossing=sampleY.slice();crossing[4*9+3]+=.02;
assert.equal(cutPick(crossing,sample,profile),4);
const far=sample.slice();far[1]=.82;
assert.equal(cutPick(crossing,far,profile),0);

export async function cutParity(dir){
  const read=k=>readFile(join(dir,k+'.json'),'utf8').then(JSON.parse);
  const {weights}=await read('model'),{x,expected}=await read('parity');
  const net=new CutNet(weights);
  let worst=0;
  assert.ok(x.length>0);assert.equal(x.length,expected.length);
  for(const [i,v] of x.entries()){
    const a=Float32Array.from(v),y=net.predict(a);
    assert.equal(y.length,cutMoves.length*closingHeads.length);
    assert.equal(expected[i].length,y.length);
    for(let k=0;k<y.length;k++)worst=Math.max(worst,Math.abs(y[k]-expected[i][k]));
    a[51]=0;
    const off=net.predict(a);
    assert.equal(cutPick(off,a,profile),0);
    for(let j=9;j<off.length;j++)assert.equal(off[j],off[j%9]);
  }
  assert.ok(worst<.00001,'Decoder error '+worst);
  console.log(x.length,'views, nine moves, nine predictions. Max error',worst);
  return worst;
}
if(import.meta.main&&process.argv[2])await cutParity(process.argv[2]);
