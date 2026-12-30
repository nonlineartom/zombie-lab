// Use a fresh calibration set to decide which families can adopt a pose.
// Keep those choices frozen for the final 26-body evaluation.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {personas} from '../src/persona.ts';
import {lungeSize} from '../src/lunge.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {fights,rigs} from './style-learn.mjs';
import {mean,rounded,differences} from './matched.mjs';
import {batch} from './pack-search.mjs';

const [dir,output='results/style.json',num='112',first='21370217']=process.argv.slice(2);
const input=name=>readFile(join(dir,name),'utf8');
const winner=JSON.parse(await input('best.json'));
const latest=JSON.parse(await input('latest.json'));
const {step,cfg}=latest;
const history=(await input('history.jsonl')).trim().split('\n').map(JSON.parse);
assert.equal(step,cfg.steps);
assert.equal(history.length,step+1);assert.equal(winner.weights.length,lungeSize);
assert.equal(+winner.validation.reward.toFixed(6),Math.max(...history.filter(h=>h.validation).map(h=>h.validation.reward)));
const {cast}=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),true);
const groups={
  family:[0,1,2,3,5,9],
  original:[6,7,8,10],
  regular:[11,12,13,14,15],
  unusual:[16,17,18,23,24,25],
};
assert.deepEqual(Object.values(groups).flat().sort((a,b)=>a-b),rigs);
const role=personas.indexOf(cfg.style);
assert.ok(role>=0);
const signature=['bite','early','tug','burst'][role];
const lab=batch(new URL('style-learn.mjs',import.meta.url),'style',+(process.env.JOBS||4),{});
const bank=fights(+num*rigs.length,+first,role),rows=[];
try{
  for(let k=0;k<bank.length;k+=168){
    const part=bank.slice(k,k+168);
    const scores=await lab.run(part.flatMap(r=>[r,{...r,weights:winner.weights}]));
    for(const [j,t] of part.entries())rows.push({who:t.who,off:scores[2*j],on:scores[2*j+1]});
    console.log(rows.length,'/',bank.length);
  }
}finally{await lab.close()}
const fields=f=>Object.fromEntries(Object.keys(rows[0].on).map(k=>[k,f(k)]));
const stats=r=>{
  const group=key=>fields(k=>mean(r.map(a=>a[key][k])));
  const off=group('off'),on=group('on');
  const eligible=on.reward>off.reward&&on[signature]>off[signature]&&
    on.hit>=off.hit-.015&&on.up>=off.up-.01&&on.stayed>=off.stayed-.035;
  return {n:r.length,off,on,eligible,paired:differences(r,fields(k=>a=>a.on[k]-a.off[k]))};
};
const selection=[],byGroup={};
for(const [name,numbers] of Object.entries(groups)){
  const ids=numbers.map(i=>cast[i].id),r=rows.filter(s=>numbers.includes(s.who));
  const m=stats(r);
  byGroup[name]={ids,...m};
  if(m.eligible)selection.push(...ids);
  console.log(name,m.eligible,JSON.stringify({hit:m.paired.hit.delta,[signature]:m.paired[signature].delta,
    reward:m.paired.reward.delta,up:m.paired.up.delta},rounded));
}
await writeFile(output,JSON.stringify({cfg,history,step:winner.step,validation:winner.validation,
  first:+first,signature,all:stats(rows),byGroup,selection},rounded,2)+'\n');
