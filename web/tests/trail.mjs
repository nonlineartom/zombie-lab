import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Trail,trailInputs} from '../src/trail.ts';
import {EscapeNet,escapeSize} from '../src/escapeNet.ts';
import {trailWeights} from '../src/trailWeights.ts';

const fixture=JSON.parse(await readFile(new URL('fixtures/trail.json',import.meta.url)));
assert.equal(trailWeights.length,escapeSize);
assert.throws(()=>new EscapeNet(trailWeights.slice(1)));
assert.throws(()=>new EscapeNet(trailWeights.with(42,NaN)));
const net=new EscapeNet(trailWeights);
let error=0;
for(const [i,row] of fixture.x.entries()){
  const x=Float32Array.from(row);
  assert.equal(x.length,trailInputs);
  net.predict(x);
  const expected=[...fixture.probs[i],...fixture.xy[i].flat()];
  [...net.probs,...net.xy].forEach((v,j)=>{error=Math.max(error,Math.abs(v-expected[j]))});
  for(const r of [.9,1.5,2.5,3.5,5,9])assert.ok(Number.isFinite(net.bearing(x,r)));
}
assert.ok(error<2e-5,'Trajectory predictor mismatch '+error);

const memory=new Trail(2);
const obs=new Float32Array(48);obs[0]=1;
const player={x:0,y:0,vx:1,vy:0};
for(let i=0;i<17;i++){
  player.x=i*.2;
  const v=memory.read(0,player,1,0,obs);
  assert.equal(v[28],+(i>0));
  assert.equal(v.at(-1),+(i>=12));
}
player.x+=.2;
// Same movement, now seen on the right of an observer facing north.
const v=memory.read(0,player,0,1,obs);
for(let k=24;k<v.length;k+=5){
  assert.ok(Math.abs(v[k])+Math.abs(v[k+2])<1e-6);
  assert.ok(Math.abs(v[k+1]+.45)<1e-5&&Math.abs(v[k+3]+.45)<1e-5);
}
const empty=x=>assert.ok(x.slice(24).every(v=>v===0));
empty(memory.read(1,player,1,0,obs));
obs[0]=0;
assert.equal(memory.read(0,player,0,1,obs),undefined);
obs[0]=1;
empty(memory.read(0,player,1,0,obs));
memory.clear(1);
empty(memory.read(1,player,1,0,obs));
console.log('Three relative paths agree with PyTorch, maximum error',error);
