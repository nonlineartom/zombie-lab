// Mix the best pressure and best balance policies of the first yard
// selection. Rank on new starts and apply the original acceptance rule
// once more on a separate, larger validation bank.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {population} from './pincer-scale.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';

const [winner,dir,out='results/recombined.json']=process.argv.slice(2);
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const origin=await read(winner);
const {history,schedule,ambush}=await read(join(dir,'latest.json'));
assert.ok(!ambush&&process.env.ARENA!=='ambush'&&history.length===schedule.length);
// Recover the exact original parents, including unrounded weights.
let parents=[],candidates;
for(const r of history){
  candidates=population(origin,parents,r.round,schedule[r.round][0]);
  assert.deepEqual(candidates.map(c=>c.name),r.scores.map(c=>c.name));
  parents=r.kept.map(name=>candidates.find(c=>c.name===name));
}
const scores=history.at(-1).scores.slice(1);
const best=key=>scores.slice().sort((a,b)=>b[key]-a[key])[0].name;
const chase=best('score'),brake=best('balance');
const x=candidates.find(c=>c.name===chase).weights,y=candidates.find(c=>c.name===brake).weights;
const mix=(pace,turn,risk=0)=>({
  name:[pace,turn,risk].join('/'),pace,turn,risk,
  weights:x.map((v,i)=>y[i]+(i<20?pace:turn)*(v-y[i])-(i===5?risk:0)),
});
const pool=[candidates[0],mix(1,1),mix(0,0),mix(.77,.77),mix(.52,.52),mix(.28,.28),
  mix(.8,1),mix(.6,1),mix(.4,1),mix(.6,.4),mix(1,1,3),mix(1,.75,4),mix(.8,.8,2)];
const lab=batch(new URL('pincer-scale.mjs',import.meta.url),'pack-scale',+(process.env.JOBS||4),{});
const run=async (options,n,first)=>{
  const starts=Array.from({length:n},(_,i)=>({seed:first+103*i,scatter:i%4>=2,guard:i%2===0,seconds:16}));
  const trials=options.map(o=>({...o,rows:[]}));
  for(let k=0;k<starts.length;k+=4){
    const chunk=starts.slice(k,k+4);
    const rows=await lab.run(chunk.flatMap(t=>options.map(({weights})=>({...t,flank:weights}))));
    for(const [j,r] of rows.entries())trials[j%trials.length].rows.push(r);
    console.log(first,k+chunk.length,'/',n,'x',trials.length);
  }
  const fields=f=>Object.fromEntries(Object.keys(trials[0].rows[0]).map(k=>[k,f(k)]));
  for(const t of trials)t.summary=fields(k=>mean(t.rows.map(r=>r[k])));
  const b=trials[0].summary;
  const stats=trials.map(({name,summary:r})=>({name,...r,eligible:r.hit>=b.hit-.015&&r.damage>=b.damage*.975&&
    r.upright>=b.upright-.01&&r.attackers>=b.attackers-.03&&r.pincer>=b.pincer}));
  const best=stats.filter(r=>r.eligible).sort((a,b)=>b.score-a.score)[0];
  const who=trials.find(t=>t.name===best.name);
  const matched=differences(who.rows.map((a,i)=>({a,b:trials[0].rows[i]})),fields(k=>r=>r.a[k]-r.b[k]));
  return {n,first,stats,selected:who.name,paired:matched};
};
try{
  const small=!!process.env.SMOKE;
  const screen=await run(pool,small?4:72,small?36281731:32445791);
  const b=screen.stats[0];
  const order=r=>r.score-12*Math.max(0,b.upright-r.upright)-1.1*Math.max(0,b.hit-r.hit)-
    .045*Math.max(0,b.damage-r.damage);
  const selected=screen.stats.slice(1).sort((a,b)=>order(b)-order(a)).slice(0,4);
  const survivors=[pool[0],...selected.map(s=>pool.find(c=>c.name===s.name))];
  const validation=await run(survivors,small?4:192,small?36581203:32861047);
  const choice=survivors.find(c=>c.name===validation.selected);
  await writeFile(out,JSON.stringify({chase,brake,screen,validation,...choice},null,2)+'\n');
  console.log('Selected',choice.name,JSON.stringify(validation.paired.pincer,rounded));
}finally{await lab.close()}
