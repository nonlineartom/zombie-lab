// Reconcile aggregate counts against raw episodes and locate continuous
// live replay examples with both kinds of defense, leaving the video choice
// separate from the all-seed comparisons.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {summarize} from './defense-lab.mjs';
import {defenseWeights} from '../src/defense.ts';
const [name='eval',...selected]=process.argv.slice(2);
const out=new URL('../../evidence/defense/'+name+'/',import.meta.url);
const report=[];
for(const scenario of (selected.length?selected:['yard','advanced','combined','solo'])){
  const result=JSON.parse(await readFile(new URL(scenario+'.json',out),'utf8'));
  const rows=(await readFile(new URL(scenario+'.jsonl',out),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(result.weights,defenseWeights);
  const {summary,paired}=result;
  const samples=rows.filter(r=>r.mode==='learned');
  for(const [mode,entry] of Object.entries(summary)){
    const subset=rows.filter(r=>r.mode===mode);
    assert.deepEqual(entry,summarize(subset));
    assert.equal(subset.length,samples.length);
    for(const [i,r] of subset.entries()){
      assert.equal(r.seed,result.start+i);
      assert.equal(r.seed,samples[i].seed);
      assert.equal(r.id,samples[i].id);
      assert.ok(r.maxForce<=650.00001);
      assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts);
      assert.ok(r.misses>=0);
      if(r.actions)assert.equal(r.actions.length,r.q+r.e);
    }
  }
  const stats={scenario,paired};
  for(const [mode,s] of Object.entries(summary)){
    stats[mode]={damage:s.damage,damagePerTrial:s.damage/s.trials,attempts:s.attempts,
      pressesPerMinute:60*s.attempts/(s.trials*samples[0].seconds),wasted:s.misses,
      success:s.success,cost:s.cost,meanDistance:s.distance/s.trials};
  }
  if(samples[0].actions){
    const issued=samples.flatMap(r=>r.actions);
    stats.response={};
    for(const key of ['Q','E']){
      const own=issued.filter(a=>a.key===key);
      stats.response[key]={issued:own.length,beforeContact:own.filter(a=>!a.inContact).length,
        whileGripped:own.filter(a=>a.gripped).length};
    }
    stats.replays=samples.filter(r=>r.parries&&r.shoves)
      .map(r=>({seed:r.seed,damage:r.damage,actions:r.actions,events:r.events}));
  }
  report.push(stats);
  console.log(scenario,stats.learned,stats.response??'');
  if(stats.replays)console.log(stats.replays.map(r=>[r.seed,r.actions.map(a=>a.key+' '+a.t.toFixed(2))]));
}
await writeFile(new URL('report.json',out),JSON.stringify(report,null,2)+'\n');
