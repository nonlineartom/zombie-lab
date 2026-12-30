// Run ordinary, fixed and learned responses in independent copies of the
// same yard. One file per controller permits interruption and resumption.
import assert from 'node:assert/strict';
import {mkdir,access} from 'node:fs/promises';
import {join} from 'node:path';
import {pool} from './surge-arena.mjs';
import {save,read} from './surge-learn.mjs';
import {checkpoints,controls,schedule,cases,choose,compare,tidy,columns} from './surge-metrics.mjs';
import {pulseWeights} from '../src/pulseWeights.ts';

export function validate(rows,tasks){
  assert.equal(rows.length,tasks.length);
  for(const [i,r] of rows.entries()){
    assert.ok(columns.every(k=>Number.isFinite(r[k])));
    for(const k of ['opportunities','elevated','edges','fast','pairs','far','distant','hit','attackers','hp','falls']){
      assert.ok(Number.isInteger(r[k])&&r[k]>=0);
    }
    assert.ok(r.pairs<=r.fast&&r.fast<=r.edges&&r.edges<=r.opportunities);
    assert.ok(r.elevated<=r.opportunities&&r.distant<=r.far&&r.fast<=r.elevated);
    assert.ok(r.hp<=100&&r.hit===+(r.hp>0)&&r.delay<=tasks[i].seconds);
    assert.ok(r.attackers<=26&&r.hit===+(r.attackers>0)&&Number.isInteger(r.first));
    assert.ok(r.hit?r.first>=0&&r.first<26:r.first===-1);
    for(const [k,v] of Object.entries({paired:r.pairs/Math.max(1,r.fast),rush:r.elevated/r.opportunities,
      nearGain:(r.pairs-r.chance)/Math.max(1,r.fast),excess:(r.pairs-r.chance)/r.edges})){
      assert.ok(Math.abs(v-r[k])<=.0000011);
    }
  }
}

export async function collect(root,plan,final,quick,workers){
  await mkdir(root,{recursive:true});
  const tasks=schedule(final,quick);
  const spec={tasks,pulseWeights,final,quick};
  const path=join(root,'setup.json');
  const exists=async f=>access(f).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e});
  if(await exists(path))assert.deepEqual(await read(path),spec);
  else await save(path,spec);
  const bank=pool(workers);
  const out={};
  try{
    for(const [name,config] of Object.entries(plan)){
      const file=join(root,name+'.json');
      const run=(await exists(file))?await read(file):{config,rows:[]};
      assert.deepEqual(run.config,config);
      const rows=run.rows;
      validate(rows,tasks.slice(0,rows.length));
      while(rows.length<tasks.length){
        const chunk=tasks.slice(rows.length,rows.length+Math.max(12,workers*2));
        rows.push(...tidy(await bank.run(chunk.map(t=>({...t,...config})))));
        validate(rows,tasks.slice(0,rows.length));
        await save(file,run);
        console.log(name,rows.length,'of',tasks.length);
      }
      validate(rows,tasks);out[name]=rows;
    }
  }finally{await bank.close()}
  return out;
}

const asConfigs=models=>Object.fromEntries(Object.entries(models).map(([k,weights])=>[k,{weights}]));
export async function match(dir,stage,quick,workers){
  assert.ok(['controls','tune','test'].includes(stage),'Expected controls, tune or test');
  const tune=join(dir,'calibration'),file=join(tune,'comparison.json');
  if(stage==='controls'){
    await collect(tune,asConfigs(controls),false,quick,workers);
    return;
  }
  const learned=checkpoints(await read(join(dir,'state.json')),quick);
  if(stage==='tune'){
    const rows=await collect(tune,asConfigs({...controls,...learned}),false,quick,workers);
    const pick=tidy(choose(rows,learned));
    await save(file,{rows,pick});
    console.log('Selected',pick.model,pick.simple,'priority',pick.primary);
    return;
  }
  const {rows:check,pick}=await read(file);
  assert.deepEqual(tidy(choose(check,learned)),pick);
  const root=join(dir,'test');
  const rows=await collect(root,cases(pick,learned),true,quick,workers);
  const report=tidy(compare(rows,pick,quick));
  await save(join(root,'comparison.json'),{rows,report});
  for(const [key,t] of Object.entries(report.tests))console.log(key,t.gates);
  console.log('Release',report.release);
}
if(import.meta.main){
  const [dir,stage]=process.argv.slice(2);
  await match(dir,stage,process.env.SMOKE==='1',+(process.env.JOBS||6));
}
