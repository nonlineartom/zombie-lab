import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {separate,summarize} from '../training/hunt-draws.mjs';

const miss={order:'afbc',first:-1,attack:null,mask:0,time:null,hp:0};
const bite={...miss,first:1,attack:'mouth',mask:2,time:2.25,hp:9};
const hand={...miss,first:0,attack:'hand',mask:1,time:1.75,hp:4,order:'fabc'};
const none=separate(miss,miss),one=separate(bite,miss),both=separate(bite,hand),same=separate(hand,hand);
assert.equal(none.body,0);assert.equal(none.onlyOne,0);
assert.equal(one.body,0);assert.equal(one.team,1);assert.equal(one.onlyOne,1);
assert.equal(both.body,1);assert.equal(both.kind,1);assert.equal(both.time,.5);
assert.equal(both.hp,1);assert.equal(both.gap,5);assert.equal(both.differentRoles,2);
assert.deepEqual(both,separate(hand,bite));
function row(seed,guard,comparison){
  const by={shuffle:[comparison],roles:[comparison,comparison],private:[none,none]};
  return {seed,guard,hunt:{by},wild:{by}};
}
const fixtures=[row(1,false,same),row(1,true,both),row(2,false,none),row(2,true,one)];
const t=summarize(fixtures);
assert.equal(t.layouts,2);
assert.equal(t.hunt.shuffle.total,4);
assert.equal(t.hunt.shuffle.both.mean,.5);
assert.equal(t.hunt.shuffle.onlyOne.mean,.25);
assert.equal(t.hunt.shuffle.body.n,2);
assert.equal(t.hunt.shuffle.body.mean,.5);
// A complete block always preserves the guard pairing. The only start
// with two hits contributes one changed and one unchanged attacker.
assert.equal(t.hunt.shuffle.body.lo,.5);assert.equal(t.hunt.shuffle.body.hi,.5);
assert.equal(t.wild.roles.total,8);
assert.equal(t.wild.roles.body.n,4);
assert.equal(t.wild.roles.time.mean,.25);
assert.equal(t.wild.private.body.n,0);
assert.equal(t.wild.private.body.mean,null);
assert.throws(()=>summarize(fixtures.slice(0,3)));
// Each archived quartet has both role orders crossed with both private
// draws. Rebuild the published hit and damage comparisons from the rows.
const saved=JSON.parse(await readFile(new URL('../../evidence/hunt/draws.json',import.meta.url),'utf8'));
assert.equal(saved.samples.length,2560);
const rows=[];
for(let j=0;j<saved.samples.length;j+=8){
  const block=saved.samples.slice(j,j+8).map(values=>Object.fromEntries(saved.columns.map((k,i)=>[k,values[i]])));
  const {seed,guard,scatter,pattern}=block[0];
  const row={seed,guard,scatter,pattern};
  for(const m of saved.modes){
    const part=block.filter(r=>r.mix===m);
    assert.deepEqual(part.map(r=>r.draw),saved.names);
    assert.equal(part[0].order,part[3].order);assert.equal(part[1].order,part[2].order);
    for(const r of part){
      assert.deepEqual([r.seed,r.guard,r.scatter,r.pattern],[seed,guard,scatter,pattern]);
      assert.match(r.order,/^[afbc]{11}$/);
      assert.equal(r.hp>0,r.first>=0);assert.ok(r.hp<=100&&r.hp>=0);
      if(r.hp)assert.ok(r.mask&(1<<r.first));
      else assert.ok(!r.mask&&r.time===null);
    }
    row[m]={by:Object.fromEntries(Object.entries(saved.pairings).map(([k,pairs])=>
      [k,pairs.map(([i,j])=>separate(part[i],part[j]))]))};
  }
  rows.push(row);
}
for(const [key,group] of Object.entries({all:rows,pilot:rows.filter(r=>!r.pattern),commands:rows.filter(r=>r.pattern)})){
  const again=summarize(group);
  assert.equal(again.layouts,saved[key].layouts);
  for(const m of saved.modes)for(const k of Object.keys(saved.pairings)){
    const {player,zombie,...archived}=saved[key][m][k];
    const clean=JSON.parse(JSON.stringify(again[m][k],(_,x)=>typeof x==='number'?+x.toFixed(6):x));
    assert.deepEqual(clean,archived);
  }
}
console.log('All',saved.samples.length,'draw records reproduce the hit and damage intervals.');
console.log('Role changes, misses and private draw comparisons retain matched pairs.');
