import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {FollowNet,followSize} from '../src/followNet.ts';
import {followInputs,followSelf} from '../src/follow.ts';
import {huntRandom} from '../src/huntRandom.ts';

export function parity(model,fixture){
  const net=new FollowNet(model);
  let error=0;
  assert.equal(fixture.x.length,32);
  for(const [j,values] of fixture.x.entries()){
    const x=Float32Array.from(values),prior=x.indexOf(1,72)-72;
    const role=x.indexOf(1,32)-32;
    assert.ok(prior>=0&&prior<4&&role>=0&&role<4);
    const pred=net.predict(x),target=fixture.y[j].flat();
    assert.equal(pred.length,target.length);
    for(let i=0;i<pred.length;i++)error=Math.max(error,Math.abs(pred[i]-target[i]));
    assert.equal(net.choose(x,prior),fixture.choices[j]);
    assert.equal(net.choose(x,prior,0),fixture.free[j]);
  }
  assert.ok(error<1e-5);
  return error;
}
if(import.meta.main){
  const rng=huntRandom(38279);
  const w=Array.from({length:followSize},()=>.57*(rng()-.5));
  const utility=Array.from({length:4},()=>Array.from({length:12},()=>rng()*3-1));
  const config={memory:true,peer:true,utility,weights:w,margin:.2};
  const net=new FollowNet(config),x=Float32Array.from({length:followInputs},()=>2*rng()-1);
  x.set([0,1,0,0],32);x.set([0,0,0,1],72);
  assert.throws(()=>new FollowNet({...config,weights:w.slice(2)}));
  assert.throws(()=>new FollowNet({...config,weights:w.with(20,Infinity)}));
  assert.throws(()=>new FollowNet({...config,margin:-2}));
  assert.throws(()=>new FollowNet({...config,utility:utility.slice(1)}));
  assert.throws(()=>net.predict(x.slice(2)));
  assert.throws(()=>net.predict(x.with(39,NaN)));
  assert.throws(()=>net.choose(x,2));
  assert.throws(()=>net.choose(x.with(33,0),3));
  const copy=x.slice(),y=net.predict(x).slice();
  assert.equal(y.length,48);assert.ok(y.every(v=>v>0&&v<1));
  assert.equal(net.choose(x,3,null),3);
  assert.equal(net.choose(x,3,100),3);
  assert.deepEqual(x,copy);
  for(const [flag,idx] of [['memory',39],['memory',81],['peer',followSelf+3]]){
    const masked=new FollowNet({...config,[flag]:false});
    const alt=x.with(idx,.84);
    assert.deepEqual(masked.predict(x).slice(),masked.predict(alt));
    assert.notDeepEqual(y,net.predict(alt));
  }
  assert.deepEqual(net.predict(x),y);
  const loadArchive=async file=>JSON.parse(await readFile(new URL(file+'.json',import.meta.url),'utf8'));
  console.log('Archived follow max error',parity(
    await loadArchive('../../evidence/hunt/follow-weights'),await loadArchive('./fixtures/follow')));
  for(const folder of process.argv.slice(2)){
    const load=async f=>JSON.parse(await readFile(join(folder,f+'.json'),'utf8'));
    console.log(folder,'max error',parity(await load('weights'),await load('follow')));
  }
  console.log('Follow-up history, role, continuation margin and controls passed.',followSize,'weights.');
}
