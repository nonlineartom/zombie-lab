import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {sanity,transfers} from '../training/contact-check.mjs';
import {transferable,variation} from '../training/lead-yard.mjs';

const record={hit:1,hp:5,attackers:1,multi:0,chain:0,first:4.56,upright:.96,falls:2};
const check=(d={})=>sanity({...record,...d},Object.keys(record),'ambush',10);
check();
check({hit:0,hp:0,attackers:0,first:10});
for(const bad of [{hp:0},{hp:101},{attackers:-1},{attackers:5,multi:1},
  {chain:1},{first:11},{first:NaN},{upright:1.1},{falls:-1}])assert.throws(()=>check(bad));
const left={preference:[0,1,-1],firstHand:[0,-1,0],stats:{hp:45},opener:0};
const right={preference:[1,0,-1],firstHand:[1,1,1],stats:{hp:77},opener:1};
const result=variation(left,right);
assert.deepEqual(result,{advantage:.25,switched:.5,anySwitch:1,firstChanged:1,hpChanged:1,hpGap:32});
assert.deepEqual(variation(right,left),result);
assert.throws(()=>variation(left,left));

// A good aggregate cannot mask an unacceptable result in one arena.
const block=()=>Object.fromEntries(['hp','hit','chain','first','upright','falls','advantage','anySwitch'].map(
  k=>[k,{delta:0,lo:-.1,hi:.1}]));
const sample=Object.fromEntries(['ambush','yard','cast','combined'].map(k=>{
  const data=block();
  return [k,{vs:data,intervals:data}];
}));
const all=sample.combined.vs;
assert.equal(transfers(sample),false);
assert.equal(transferable(sample),false);
all.hp={delta:.55,lo:.16,hi:.99};
all.advantage={delta:.1,lo:.05,hi:.16};
all.anySwitch={delta:.18,lo:.11,hi:.26};
assert.ok(transferable(sample)&&transfers(sample));
sample.ambush.intervals.hp.delta=-.3;
assert.equal(transfers(sample),false);assert.equal(transferable(sample),false);
sample.ambush.intervals.hp.delta=0;sample.yard.intervals.hit.delta=-.03;
assert.equal(transfers(sample),false);assert.equal(transferable(sample),false);
const archive=async name=>JSON.parse(await readFile(new URL('../../evidence/hunt/'+name+'.json',import.meta.url),'utf8'));
const lead=await archive('lead-yard');
assert.equal(lead.combined.layouts,360);
assert.equal(lead.individual,(await archive('lead')).eligible);
assert.equal(lead.eligible,lead.individual&&transferable(lead));
assert.ok(lead.individual&&!lead.eligible);
for(const policy of ['presence','follow','reply']){
  const result=await archive('contact-'+policy);
  assert.equal(result.combined.layouts,288);
  if(policy==='reply'){
    assert.equal(result.combined.vs.hit.delta,0);
    assert.equal(result.combined.vs.first.delta,0);
    assert.equal(result.conditions.follow,(await archive('reply')).eligible);
  }
  assert.equal(result.eligible,Object.values(result.conditions).every(Boolean)&&transfers(result));
}
console.log('Pack transfer thresholds, excluded hands and cached measurements passed.');
