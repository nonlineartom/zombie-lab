// Revisit rejected groups on fresh calibration starts. The original
// range, balance and hit requirements still apply. No outcome from
// the duel, swaps, closed-loop or input tests enters selection.
// JOBS=3 node training/style-tune.mjs results/rend1
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {scaleLunge} from '../src/lunge.ts';
import {personas} from '../src/persona.ts';
import {loadCast} from '../src/hordeWorld.ts';
import {batch} from './pack-search.mjs';
import {fights,rigs} from './style-learn.mjs';
import {mean,rounded,differences} from './matched.mjs';

const [dir,amount='144',first='22153833']=process.argv.slice(2);
const load=async f=>JSON.parse(await readFile(join(dir,f+'.json'),'utf8'));
const {step,weights}=await load('best');
const {cfg,step:chosen,byGroup,selection,signature}=await load('calibration');
assert.equal(step,chosen);assert.ok(step>0);
const {cast}=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),true);
const role=personas.indexOf(cfg.style);
assert.ok(role>=0);
const rejected=Object.entries(byGroup).filter(([,g])=>!g.eligible);
const gains=[0,.16,.31,.48,.65,.83];
const levels=gains.map(g=>g?scaleLunge(weights,g):undefined);
const scenes=fights(+amount*rigs.length,+first,role).filter(t=>!selection.includes(cast[t.who].id));
assert.ok(scenes.length>0);
const lab=batch(new URL('style-learn.mjs',import.meta.url),'style',+(process.env.JOBS||3),{});
const data=[];
try{
  for(let k=0;k<scenes.length;k+=96){
    const chunk=scenes.slice(k,k+96);
    const result=await lab.run(chunk.flatMap(t=>levels.map(weights=>({...t,weights}))));
    for(const [i,t] of chunk.entries())data.push({id:cast[t.who].id,
      results:result.slice(i*gains.length,(i+1)*gains.length)});
    console.log(data.length,'/',scenes.length,'x',gains.length);
  }
}finally{await lab.close()}
const fields=f=>Object.fromEntries(Object.keys(data[0].results[0]).map(k=>[k,f(k)]));
const groups={},adopt={};
for(const [key,{ids}] of rejected){
  const group=data.filter(r=>ids.includes(r.id));
  assert.equal(group.length,+amount*ids.length);
  const means=gains.map((_,i)=>fields(k=>mean(group.map(r=>r.results[i][k]))));
  const off=means[0],runs=means.map((on,i)=>{
    const eligible=on.reward>off.reward&&on[signature]>off[signature]&&
      on.hit>=off.hit-.015&&on.up>=off.up-.01&&on.stayed>=off.stayed-.035;
    return {gain:gains[i],eligible,mean:on};
  });
  const winner=runs.filter(r=>r.eligible).sort((a,b)=>b.mean.reward-a.mean.reward)[0]??runs[0];
  const index=gains.indexOf(winner.gain);
  if(index)for(const id of ids)adopt[id]=winner.gain;
  const paired=differences(group,fields(k=>r=>r.results[index][k]-r.results[0][k]));
  groups[key]={ids,n:group.length,runs,selected:winner.gain,paired};
  console.log(key,winner.gain,JSON.stringify({hit:paired.hit.delta,[signature]:paired[signature].delta,
    up:paired.up.delta,stayed:paired.stayed.delta,reward:paired.reward.delta},rounded));
}
await writeFile(join(dir,'adjustment.json'),JSON.stringify({first:+first,amount:+amount,
  style:cfg.style,step,signature,groups,adopt},rounded,2)+'\n');
