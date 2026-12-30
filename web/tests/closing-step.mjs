import assert from 'node:assert/strict';
import {ClosingStep,opening,closingChoices,closingPeriod,closingInputs} from '../src/closingStep.ts';
import {scenario,collect} from '../training/closing-sample.mjs';
import {closingLab} from '../training/closing-lab.mjs';
import {laboratory} from '../training/hunt-yard.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {readFile} from 'node:fs/promises';

const c=new ClosingStep(2,[],9,8);
const p={x:4,y:0},z={x:0,y:0,up:true},s={out:0};
const mind={roles:[3,0],flock:{seen:[1,1]},risk:[0,0],angle:[.3,-.3],
  traffic:{throttle:[1,1]},aim:[0,0,1.2,0,0,1]};
assert.equal(opening(0,mind,z,s,p),1);
assert.equal(opening(1,mind,z,s,p),0);
for(const a of [{up:false},{crawler:true},{touching:true}])assert.equal(opening(0,mind,{...z,...a},s,p),0);
assert.equal(opening(0,mind,z,{out:1},p),0);
for(const x of [1.86,8])assert.equal(opening(0,mind,z,s,{x,y:0}),0);
for(const [a,b,normal] of [[mind.flock.seen,0,1],[mind.risk,.43,0],[mind.traffic.throttle,.3,1]]){
  a[0]=b;assert.equal(opening(0,mind,z,s,p),0);a[0]=normal;
}
c.read=()=>new Float32Array(closingInputs);
for(let option=0;option<closingChoices.length;option++){
  c.reset();
  let calls=0;
  for(let k=0;k<closingPeriod+1;k++){
    mind.angle[0]=.3;
    c.update(mind,[z,z],[s,s],[{},{}],p,i=>{calls++;assert.equal(i,0);return option});
    assert.equal(calls,1+Math.floor(k/closingPeriod));
    assert.equal(c.action[0],option);assert.equal(c.action[1],0);
    assert.equal(c.pace(1,.5,1),.5);assert.equal(mind.angle[1],-.3);
    assert.ok(c.pace(0,.5,1)<=1);
    assert.equal(c.pace(0,.5,1)>.5,option>0);
    assert.equal(mind.angle[0]<.3,option===2);assert.equal(mind.angle[0]>.3,option===3);
  }
  mind.flock.seen[0]=0;
  c.update(mind,[z,z],[s,s],[{},{}],p,()=>assert.fail('lost sight'));
  assert.equal(c.left[0],0);assert.equal(c.pace(0,.5,1),.5);assert.equal(c.action[0],0);
  mind.flock.seen[0]=1;
}
assert.throws(()=>c.update(mind,[z],[s],[{}],p,()=>4),/Unknown/);

const cases=Array.from({length:2400},(_,j)=>scenario(j,339147001));
assert.equal(new Set(cases.map(c=>c.seed)).size,cases.length);
const files=key=>readFile(new URL('../public/hunt-'+key+'.json',import.meta.url),'utf8').then(JSON.parse);
const env=await closingLab();
const base=await laboratory({...liveHunt({mix:'mixed',quiet:false,shuffle:0},await files('rush'),await files('dash'),'cast'),all:true,clearScatter:true});
try{
  const t=scenario(0,336001511,4),expected=base.run({...t,trace:true});
  let decisions=0;
  const ref=env.play({...t,choose:(i,x)=>{
    assert.equal(x.length,closingInputs);assert.ok(x.every(Number.isFinite));
    decisions++;return 0;
  }});
  assert.ok(decisions>0);
  assert.deepEqual(ref.row,expected.row);
  assert.deepEqual(ref.pose,expected.pose);
  const a=collect(env,t),b=collect(env,t);
  assert.ok(a.count&&a.count<=a.picked);
  assert.deepEqual(a.data,b.data);assert.deepEqual(a.run.row,b.run.row);
  assert.deepEqual(a.run.pose,b.run.pose);
  assert.notDeepEqual(a.run.pose,expected.pose);
  assert.deepEqual(env.play({...t,choose:()=>0}).pose,expected.pose);
  console.log('Approach gates, no intervention, clean reset and',a.count,'matched two-second outcomes passed.');
}finally{base.close();env.close()}
