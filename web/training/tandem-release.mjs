// Preserve both the eligibility decision and the trained research model.
// The checkpoint is offline until a separate live evaluation accepts it.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pairInputs,waitTicks} from '../src/tandem.ts';
import {timingSize} from '../src/tandemNet.ts';
import {parity} from '../tests/tandem-net.mjs';
import {moves,labels} from './tandem-arena.mjs';
import {followers,pairs} from './tandem-sample.mjs';
import {qualifies} from './tandem-check.mjs';
import {rounded} from './matched.mjs';

const [root='../scratch/tandem1',ctrl='../scratch/tandemSolo',check='results/tandem-check.json',
  dir='../evidence/hunt']=process.argv.slice(2);
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const files=async p=>Promise.all(['outcomes','weights','tandem'].map(n=>read(join(p,n+'.json'))));
const [paired,solo,report]=await Promise.all([files(root),files(ctrl),read(check)]);
assert.deepEqual(paired[0].config,solo[0].config);
const c=paired[0].config;
assert.deepEqual([c.n,c.start,c.inputs,c.moves,c.labels,c.waitTicks],[336,91603391,pairInputs,moves,labels,waitTicks]);
assert.deepEqual(c.pairs,pairs);
assert.equal(c.counts.length,pairs.length);
assert.equal(c.records,c.counts.reduce((a,b)=>a+b,0));
for(const [mode,[fit,model,fixture]] of [['paired',paired],['solo',solo]]){
  assert.equal(fit.debug,null);
  assert.equal(fit.peer,mode==='paired');
  assert.equal(fit.history.length,52);
  assert.equal(fit.best,fit.history.slice().sort((a,b)=>a[1]-b[1])[0][0]);
  for(const key of ['train','validation','test']){
    const ids=pairs.flatMap((v,k)=>v.split===key?[k]:[]);
    assert.deepEqual(fit[key].pairs,ids);
    assert.equal(fit[key].n,ids.reduce((s,i)=>s+c.counts[i],0));
  }
  assert.equal(fit.candidates[0].cost,null);
  const order=fit.candidates.filter(r=>r.eligible).sort((a,b)=>b.mean.value-a.mean.value);
  assert.equal(fit.cost,order[0].cost);
  assert.deepEqual(order[0].counts,fit.validation.selected.counts);
  assert.equal(model.name,'tandem');assert.equal(model.cost,fit.cost);
  assert.equal(model.weights.length,timingSize);assert.deepEqual(model.utility,fit.utility);
  if(!fit.peer)assert.ok(fixture.x.every(row=>row.slice(36).every(x=>x===0)));
  const error=parity(model,fixture);
  assert.deepEqual(report.source[mode],{best:fit.best,error:+error.toFixed(6),cost:fit.cost,exploratory:fit.cost===null});
  console.log(mode,'chosen cost',fit.cost,'max parity error',error);
}
assert.deepEqual([report.n,report.start,report.seconds,report.layouts],[120,95370119,3.7,2640]);
assert.deepEqual(report.teams,followers.map(i=>[i,(i+5)%26]));
assert.deepEqual(report.groups.map(g=>g.pair),report.teams);
assert.ok(report.teams.every(pair=>!pairs.some(t=>pair.every(i=>t.pair.includes(i)))));
assert.equal(report.eligible,qualifies(report));
await mkdir(dir,{recursive:true});
for(const [key,data] of [['tandem',paired[0]],['tandem-solo',solo[0]],['tandem-check',report]])
  await writeFile(join(dir,key+'.json'),JSON.stringify(data,rounded)+'\n');
await writeFile(join(dir,'tandem-weights.json'),JSON.stringify(paired[1])+'\n');
await writeFile(new URL('../tests/fixtures/tandem.json',import.meta.url),JSON.stringify(paired[2])+'\n');
console.log('Independent timing check passed release criteria:',report.eligible);
