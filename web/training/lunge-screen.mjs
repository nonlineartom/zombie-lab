// Select where a hand-only attack needs help. Use a separate practice
// bank before training any additional joint policy. Switching experts
// comes later, so every body gets the original mixed attack here.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {pool} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';
import {attackWeights as attack} from '../src/attackWeights.ts';
import {mean,rounded} from './matched.mjs';
const [out='results/screen.json',cache]=process.argv.slice(2);
const n=2080,first=3750223;
const scenes=approaches(n,first,true);
async function run(){
  if(cache)return JSON.parse(await readFile(cache,'utf8'));
  const lab=pool(+(process.env.JOBS||3),true);
  try{return await lab.run(scenes.map(x=>({...x,attack})))}
  finally{await lab.close()}
}
const rows=await run(),rigs={};
assert.equal(rows.length,n);
rows.forEach((r,j)=>{
  assert.equal(r.who,scenes[j].who);
  assert.equal(r.seed,scenes[j].seed);
  assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts&&r.maxForce<650.001);
});
for(const [name,g] of Map.groupBy(rows,r=>r.id)){
  assert.equal(g.length,80);
  const avg=f=>mean(g.map(f));
  rigs[name]={n:g.length,inRange:avg(r=>+!!r.onset),hit:avg(r=>+(r.damage>0)),
    bites:avg(r=>+(r.mouths>0)),held:avg(r=>+(r.latches>0)),up:avg(r=>r.up),damage:avg(r=>r.damage)};
}
const selected=Object.keys(rigs).filter(k=>rigs[k].hit<.45);
assert.equal(Object.keys(rigs).length,26);
await writeFile(out,JSON.stringify({n,first,rigs,selected},rounded,2)+'\n');
console.log('Bodies with hits below 45%',selected.join(', '));
