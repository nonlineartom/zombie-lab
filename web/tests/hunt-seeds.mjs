// Exercise the public command in a clean directory. A second invocation
// must be safe when resuming, and must refuse to overwrite another run.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {liveHunt} from '../src/huntPolicy.ts';
import {exercise,roundSeed,firstTraining,sampleCount} from '../training/window-sample.mjs';

assert.equal(roundSeed(0),firstTraining);
assert.deepEqual(exercise(7),exercise(7,0));
for(const n of [0,1,2,27,1000]){
  assert.equal(exercise(0,n).seed,roundSeed(n));
  assert.ok(exercise(sampleCount-1,n).seed<roundSeed(n+1));
}
for(const bad of [-1,1.5,Infinity,NaN,10000])assert.throws(()=>roundSeed(bad));
const folder=await mkdtemp(join(tmpdir(),'hunt-export-'));
try{
  const script=fileURLToPath(new URL('../training/hunt-seeds.mjs',import.meta.url));
  const extract=()=>execFileSync(process.execPath,[script,folder],{stdio:'pipe'});
  const load=async k=>JSON.parse(await readFile(join(folder,k+'.json'),'utf8'));
  const live=liveHunt({mix:'wild',shuffle:0,quiet:false,rhythm:true},undefined,undefined,'cast');
  assert.deepEqual(extract(),extract());
  assert.deepEqual((await load('pulse')).weights,live.pulse);
  assert.deepEqual((await load('surge-gate')).weights,live.surgeGate);
  const {model,...settings}=await load('rush-policy');
  if(model){
    const predictor=await load(model);
    assert.deepEqual(predictor.gates,live.surgeGate);
    assert.deepEqual({model:predictor,...settings},live.rushPolicy);
  }else assert.deepEqual(settings,live.rushPolicy);
  await writeFile(join(folder,'rush-policy.json'),'{}\n');
  assert.throws(extract,/Use a new directory for changed weights/);
  assert.deepEqual(await load('rush-policy'),{});
}finally{await rm(folder,{force:true,recursive:true})}
console.log('Checked pack timing exports, repeat safety and separate training layouts.');
