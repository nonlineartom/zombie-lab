import assert from 'node:assert/strict';
import {probe} from './probe.mjs';

const check=(...args)=>JSON.parse(probe([...args,'--json']));
for(const [name,value] of [
  ['--id','48'],['--gap','1'],['--shape','almost'],['--sound',''],
  ['--fit','12'],['--seed','-1'],['--excitement','1.1'],['--joining','NaN'],
  ['--history','1.5'],['--reports','unseen'],['--unknown','1']
])assert.throws(()=>check(name,value));
assert.throws(()=>check('--recall-only','--joining','1'));
assert(probe(['--help']).includes('Prior encounters'));

const x=check('--seed','82030','--id','21');
assert(x.walker.first.held&&x.walker.first.detour&&!x.walker.after.held);
assert(x.lostSinceFirst.includes(21));
const y=check('--seed','82030','--id','22');
assert(y.walker.after.held&&y.walker.after.detour&&!y.walker.muted.held);
assert(y.heldOnlyWithCalls.includes(22));
assert.deepEqual(y.after,x.after);

for(const shape of ['fixed','moving']){
  const run=(...args)=>check('--shape',shape,'--id','9',...args);
  const baseline=run('--history','0');
  assert.deepEqual(baseline.first,baseline.after);
  const latest=run('--history','12');
  assert.equal(latest.walker.comparisons,6);
  assert.deepEqual(latest.after,run('--history','6').after);
  const old=run('--gap','241');
  assert.equal(old.walker.comparisons,0);
  assert.deepEqual(old.after,old.first);
  const recall=run('--recall-only');
  assert.deepEqual(recall.after,run('--excitement','0','--joining','0').after);
  assert(run('--reports','confirmed').walker.after.expected>0);
  assert(run('--reports','empty').walker.after.expected<0);
  assert(Math.abs(run('--sound','novel').walker.after.expected)<.1);
}
console.log('Verified personal responses, intervention toggles, history cap and invalid arguments');
