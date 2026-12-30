import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {FormationNet,preference,formationSize,independentSize} from '../src/formationNet.ts';
import {formationInputs,deals} from '../src/formation.ts';
import {huntRandom} from '../src/huntRandom.ts';

function check(p){
  assert.equal(p.length,24);
  assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-10);
  assert.ok(Math.max(...p)<=.16000001&&Math.min(...p)>=1/120-1e-8);
}
export function parity(model,fixture){
  const net=new FormationNet(model);
  assert.ok(fixture.x.length>0&&fixture.probabilities.length===fixture.x.length);
  let error=0;
  for(const [i,input] of fixture.x.entries()){
    const x=Float32Array.from(input),target=fixture.y[i].flat(),y=net.predict(x);
    assert.equal(y.length,target.length);
    for(let j=0;j<y.length;j++)error=Math.max(error,Math.abs(y[j]-target[j]));
    const p=net.probabilities(x);
    check(p);
    for(let j=0;j<24;j++)error=Math.max(error,Math.abs(p[j]-fixture.probabilities[i][j]));
  }
  assert.ok(error<1e-5,'Formation parity error '+error);
  return error;
}

if(import.meta.main){
  assert.equal(new Set(deals.map(d=>d.join())).size,24);
  for(const d of deals)assert.deepEqual(d.toSorted(),[0,1,2,3]);
  const rng=huntRandom(39103);
  const w=Array.from({length:formationSize},()=>.44*(rng()-.5));
  const model={weights:w,utility:Array.from({length:16},()=>rng()),scale:1.4,geometry:true,independent:false};
  assert.throws(()=>new FormationNet({...model,weights:w.slice(1)}));
  assert.throws(()=>new FormationNet({...model,weights:w.with(29,Infinity)}));
  assert.throws(()=>new FormationNet({...model,scale:-1}));
  assert.throws(()=>new FormationNet({...model,utility:[1]}));
  const net=new FormationNet(model);
  const x=Float32Array.from({length:4*formationInputs},()=>2*rng()-1);
  const y=x.slice();
  const reduced={...model,independent:true};
  const weights=w.slice(0,independentSize);
  const small=new FormationNet({...reduced,weights});
  const full=new FormationNet(reduced);
  assert.deepEqual(small.predict(x),full.predict(x));
  assert.deepEqual(small.probabilities(x),full.probabilities(x));
  assert.throws(()=>new FormationNet({...model,weights}));
  assert.throws(()=>new FormationNet({...reduced,weights:weights.slice(1)}));
  assert.throws(()=>net.predict(x.slice(1)));
  assert.throws(()=>net.predict(x.with(0,NaN)));
  for(const scale of [0,.2,1,2.2]){
    check(preference(Array(24).fill(.2).with(12,100),scale));
    check(preference(Array(24).fill(0),scale));
    check(net.probabilities(x,scale));
  }
  const p=net.probabilities(x);
  // Swap body slots and swap their assigned roles. The expected outcome
  // of each physical assignment is independent of the storage order.
  const permutation=[3,1,0,2];
  const z=Float32Array.from(permutation.flatMap(i=>[...x.slice(formationInputs*i,formationInputs*(i+1))]));
  const reordered=net.probabilities(z);
  for(const [j,draw] of deals.entries()){
    const k=deals.findIndex(t=>permutation.every((i,r)=>draw[i]===t[r]));
    assert.ok(Math.abs(p[j]-reordered[k])<1e-10);
  }
  const old=new FormationNet({...model,geometry:false});
  const changed=x.slice();changed[22]*=-1;
  assert.deepEqual(old.probabilities(x),old.probabilities(changed));
  assert.notDeepEqual(net.probabilities(x),net.probabilities(changed));
  assert.equal(net.pick(x,817,6),net.pick(x,817,6));
  assert.ok(new Set(Array.from({length:64},(_,j)=>net.pick(x,817,j))).size>=12);
  assert.deepEqual(x,y);
  const loadArchive=async file=>JSON.parse(await readFile(new URL(file+'.json',import.meta.url),'utf8'));
  console.log('Archived formation max error',parity(
    await loadArchive('../../evidence/hunt/formation-weights'),await loadArchive('./fixtures/formation')));
  for(const folder of process.argv.slice(2)){
    const load=async name=>JSON.parse(await readFile(join(folder,name+'.json'),'utf8'));
    console.log(folder,'max error',parity(await load('weights'),await load('formation')));
  }
  console.log('Formation order, variation, probability bounds and controls passed.',formationSize,'weights.');
}
