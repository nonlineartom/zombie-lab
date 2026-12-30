// Rank terrain actors on identical ramp and flat approaches. No yard,
// duel or final gait test result is used to choose a checkpoint.
// node training/dash-export.mjs results/dash-{12,20,28,36,40}.json
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {Policy} from '../src/policy.ts';
import {rounded} from './matched.mjs';

const paths=process.argv.slice(2);
const parse=async f=>JSON.parse(await readFile(f,'utf8'));
const selected={};
let rows,first;
const rank=r=>1.7*r.advance+.26*(10-r.arrival)+1.7*r.hit+.95*r.reached+
  r.pressure+5*r.upright-.7*r.falls-1.6*r.farFalls;
for(const path of paths){
  const report=await parse(path);
  assert.equal(report.n,report.rows.length);
  rows??=report.rows.map(({seed,id,ramp,reverse,mobile,standard})=>({seed,id,ramp,reverse,mobile,standard}));
  assert.equal(report.n,rows.length);
  first??=report.first;assert.equal(first,report.first);
  const b=report.all.standard.summary;
  for(const [label,stats] of Object.entries(report.all)){
    const r=stats.summary;
    selected[label]={score:rank(r),eligible:r.advance>=b.advance&&r.hit>=b.hit-.01&&
      r.upright>=b.upright-.012&&r.farFalls<=b.farFalls+.02,
      all:stats,flat:report.flat[label],ramp:report.ramp[label]};
    for(const [i,row] of report.rows.entries()){
      const paired=rows[i];
      for(const key of ['seed','id','ramp','reverse','mobile','standard'])
        assert.deepEqual(paired[key],row[key],'different baseline '+path+' '+key);
      paired[label]=row[label];
    }
  }
}
const accepted=Object.keys(selected).filter(k=>selected[k].eligible).sort((a,b)=>selected[b].score-selected[a].score);
const name=accepted[0];
assert.ok(name&&name!=='standard','No runner improved safely');
const step=parseInt(name);
const base=process.env.MODELS??'../scratch';
const folder=join(base,'dash'+step);
const weights=await parse(join(folder,'policy.json'));
assert.equal(weights.policy_id,'hunt_dash');
assert.equal(weights.meta.assist_level,0);
assert.equal(weights.terrain,51);assert.equal(weights.bodies.length,5);
assert.equal(Math.round(weights.meta.train_steps/1e6)+'M@'+weights.speed_cmd,name);
assert.ok(new Policy(weights).selfTest()<2e-4);
const out=process.env.EVIDENCE??'../evidence/hunt';
const keep='hunt_dash_'+step+'M.pt';
const report={first,n:rows.length,name,keep,candidates:selected,rows};
await writeFile(join(out,'dash-validation.json'),JSON.stringify(report,rounded)+'\n');
console.log('Selected',name,'from',Object.keys(selected).length,'controllers');
if(!process.env.CHECK_ONLY){
  await copyFile(join(folder,'checkpoint.pt'),join('../train/runs/keep',keep));
  await copyFile(join(folder,'policy.json'),'public/hunt-dash.json');
  for(const [key,file] of [['dash-config.json','config.json'],['dash-training.jsonl','progress.jsonl']])
    await copyFile(join('../train/runs/hunt_dash',file),join(out,key));
}
