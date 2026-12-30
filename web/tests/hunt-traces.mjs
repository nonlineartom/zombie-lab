import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from '../training/hunt-yard.mjs';

const rush=JSON.parse(await readFile(new URL('../public/hunt-rush.json',import.meta.url),'utf8'));
const policy=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,undefined,'ambush');
const lab=await laboratory({...policy,ambush:1,clearScatter:true});
const run=seconds=>lab.run({seed:63123181,guard:true,mode:'hunt',trace:true,seconds});
try{
  // All three runs intentionally reuse the same simulation and collector.
  const a=run(5),expected=structuredClone(a.row.events);
  assert.ok(expected.some(e=>e.damage>0));
  const b=run(.2);
  assert.notEqual(a.row.events,b.row.events);
  assert.deepEqual(b.row.events,[]);
  assert.deepEqual(a.row.events,expected);
  const c=run(5);
  assert.deepEqual(a.row,c.row);
  assert.deepEqual(c.row.events,expected);
  assert.deepEqual(a.pose,c.pose);
  assert.deepEqual(b.row.events,[]);
  console.log('Independent combat traces survive resets and replay every impact.');
}finally{lab.close()}
