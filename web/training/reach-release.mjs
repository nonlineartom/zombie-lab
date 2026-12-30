// Archive the selected research candidate and its matched control.
// A validation win and an independent whole-encounter pass are separate.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {accepted,checkpoint} from './reach-check.mjs';
import {pairs} from './tandem-sample.mjs';
import {reachSize} from '../src/packReach.ts';
import {rounded} from './matched.mjs';

const [joint='results/reach1',blind='results/reach2',check='results/reach-check.json',
  dir='../evidence/hunt']=process.argv.slice(2);
const [detail,presence,r]=await Promise.all([checkpoint(joint,true),checkpoint(blind,false),
  readFile(check,'utf8').then(JSON.parse)]);
assert.deepEqual({...detail.cfg,detail:false},presence.cfg);
assert.deepEqual(detail.history[0],presence.history[0]);
assert.deepEqual([r.n,r.start,r.seconds,r.layouts],[180,101310521,3.7,3960]);
assert.deepEqual(r.teams,pairs.filter(t=>t.split==='test').map(t=>t.pair));
assert.deepEqual(r.groups.map(g=>g.pair),r.teams);
assert.deepEqual(r.selected,[detail.selected,presence.selected]);
assert.deepEqual([r.detail,r.presence],[detail.step,presence.step]);
assert.equal(r.eligible,!!detail.selected&&accepted(r.summary));
const training={};
await mkdir(dir,{recursive:true});
for(const [name,{cfg,step,selected,history,weights}] of [['shared',detail],['presence',presence]]){
  assert.equal(weights.length,reachSize);
  training[name]={cfg,step,selected,history};
  await writeFile(join(dir,'reach-'+name+'.json'),JSON.stringify({name:'reach',detail:cfg.detail,weights})+'\n');
}
await writeFile(join(dir,'reach.json'),JSON.stringify({training,...r},rounded)+'\n');
console.log('Whole-encounter reach criteria passed',r.eligible,'both hit',r.summary.stock.both,'to',r.summary.shared.both);
