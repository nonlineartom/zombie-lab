// Repackage the four reviewed student runs. A new experiment cannot enter
// a published slot by being the latest file in the training directory.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Policy} from '../src/policy.ts';
const read=async url=>JSON.parse(await readFile(url,'utf8'));
const target=new URL('../public/specialists.json',import.meta.url);
const profiles=[
  ['reduced_mutant_arm','mutant_arm','192,128',791],
  ['reduced_legless','legless','144,112',791],
  ['reduced_bloated_giant','bloated_giant','192,128',791],
  ['robust_one_arm','one_arm','224,160',3763]
];
const group=[];
for(const [name,rig,hidden,seed] of profiles){
  const dir=new URL('../../evidence/student/'+name+'/',import.meta.url);
  const p=await read(new URL('round5.json',dir));
  const {file,bench,summary}=await read(new URL('test-516731.json',dir));
  const meta=p.meta.distillation;
  assert.deepEqual([meta.name,meta.teacher,meta.seed,meta.hidden,meta.walk_focus,meta.passes],
    [name,rig+'_preview',seed,hidden,true,6]);
  assert.deepEqual(p.bodies,[rig]);
  assert.equal(new Policy(p).id,'student_'+name);
  assert.ok(file.endsWith('/'+name+'/round5.json'));
  assert.ok(bench.student.err<1e-5&&bench.student.nParam<bench.teacher.nParam);
  for(const task of ['walk','rise','P1','P2','C1','C2']){
    for(const mode of ['teacher','hybrid'])assert.equal(summary[task+'/'+mode].n,100);
  }
  assert.ok(summary['walk/hybrid'].ok>=99&&summary['rise/hybrid'].ok===100);
  group.push(p);
  console.log(rig,bench.student.nParam,'parameters,',summary['walk/hybrid'].ok,'of 100 walks');
}
const json=JSON.stringify(group);
if(process.argv.includes('--check')){
  assert.ok((await readFile(target,'utf8'))===json,'Published specialists differ from reviewed weights');
}else await writeFile(target,json);
