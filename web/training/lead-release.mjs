import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {setup,results} from './lead-check.mjs';
import {LeadHand} from '../src/leadHand.ts';
import {rounded} from './matched.mjs';

// Only the preselected controller may advance to full-yard tests. The
// other weights remain available for out-of-sample comparisons.
const [neural='results/lead1',fixed='results/lead2',dir='results/lead-check',
  out='../evidence/hunt']=process.argv.slice(2);
const get=async key=>JSON.parse(await readFile(join(dir,key+'.json'),'utf8'));
const cfg=await setup(neural,fixed,!!process.env.SMOKE);
assert.deepEqual(cfg,await get('setup'));
const report=await results(dir,cfg,true);
assert.deepEqual(report,await get('report'));
const {winner,calibration}=report;
const models={},history={};
for(const [key,{weights,...record}] of Object.entries(cfg.training)){
  history[key]=record;
  const {gain}=calibration.selected[key];
  const model=new LeadHand(1,weights,gain);
  assert.equal(model.gain,gain);
  models[key]={name:'lead',type:key,weights,gain};
}
if(!cfg.smoke){
  assert.equal(report.n,6720);
  assert.equal(report.bodies.length,21);
  await mkdir(out,{recursive:true});
  const inputs={training:history,calibration:cfg.calibration,test:cfg.test};
  for(const [key,model] of Object.entries(models)){
    await writeFile(join(out,'lead-'+key+'.json'),JSON.stringify(model)+'\n');
  }
  await writeFile(join(out,'lead.json'),JSON.stringify({inputs,...report},rounded)+'\n');
}
console.log('Checked',winner,'gain',models[winner].gain,'qualified for group transfer',report.eligible);
