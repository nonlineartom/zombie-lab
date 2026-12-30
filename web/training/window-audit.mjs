// Resolve every 5 ms impact again. Keep roles and the number of times
// each body declined a wave, softened it or joined at the full amplitude.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {folder,fetchWindows,verifyWindows,tests} from './window-study.mjs';
import {read,save} from './surge-learn.mjs';
import {report,full} from './surge-attacks.mjs';
import {letters,personas} from '../src/persona.ts';
import {windowChoice} from '../src/windowNet.ts';
import {guardReport} from './guard-openings.mjs';

const counts=()=>[0,0,0];
export function decisions(data,tasks,plan){
  assert.equal(data.length,tasks.length);
  const summary={};
  for(const [key,{policy}] of Object.entries(plan)){
    if(!policy){
      assert.ok(data.every(row=>!row.runs[key].choices));
      continue;
    }
    const byRole=Object.fromEntries(personas.map(role=>[role,counts()]));
    const cast=Array.from({length:26},counts),total=counts();
    const choose=windowChoice(policy);
    const used=policy.fixed?new Set([0,1].flatMap(p=>[0,.99].map(q=>{
      const x=new Float32Array(58);x[57]=p;x[32]=q;return choose(0,'',x);
    }))):null;
    for(const [i,{runs,roles,seed}] of data.entries()){
      assert.equal(seed,tasks[i].seed);
      const c=runs[key].choices;
      assert.ok(c.length===78&&c.every(v=>v>=0&&Number.isInteger(v)));
      for(let j=0;j<26;j++){
        const role=personas[letters.indexOf(roles[j])];
        const n=c[3*j]+c[3*j+1]+c[3*j+2];
        assert.ok(n<=Math.ceil((tasks[i].seconds-1)/2));
        for(let a=0;a<3;a++){
          const value=c[3*j+a];if(used&&value)assert.ok(used.has(a));
          total[a]+=value;cast[j][a]+=value;byRole[role][a]+=value;
        }
      }
    }
    summary[key]={total,byRole,cast};
  }
  return summary;
}
export async function checkAttacks(study,plan,root,quick=false){
  const tasks=tests(true,quick);
  const file=await read(join(root,'attacks.json'));
  assert.deepEqual(file.stats,report(file.data,study.test,quick,tasks));
  assert.deepEqual(file.choices,decisions(file.data,tasks,plan));
  assert.deepEqual(file.defense,guardReport(file.data,tasks));
  return file;
}
if(import.meta.main){
  const [cmd='--verify',root=folder]=process.argv.slice(2);
  const quick=process.env.SMOKE==='1';
  if(quick)assert.notEqual(root,folder);
  const study=await fetchWindows(root,quick),plan=verifyWindows(study,quick);
  const tasks=tests(true,quick);
  if(cmd!=='--verify'){
    const result=await full(study,plan,quick,+(process.env.JOBS||6),cmd,tasks,true);
    const choices=decisions(result.data,tasks,plan);
    const defense=guardReport(result.data,tasks);
    await save(join(root,'attacks.json'),{...result,choices,defense});
  }
  const verified=await checkAttacks(study,plan,root,quick);
  console.log('Checked',tasks.length,'layouts with 6 policies. Neural choices',verified.choices.model.total);
}
