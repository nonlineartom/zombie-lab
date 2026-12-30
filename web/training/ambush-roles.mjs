// Test all sixteen permissions to flank. Keep the same turn network,
// controller, placement, player and traits. Rank on fresh approaches then
// test a shortlist with the player defending and undefended on every start.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {batch} from './pack-search.mjs';
import {mean,differences} from './matched.mjs';
import {huntRandom} from '../src/huntRandom.ts';
import {pincerSize} from '../src/pincer.ts';
import {personas} from '../src/persona.ts';

const [input='results/brake4.json',out='results/ambush-roles.json',resume]=process.argv.slice(2);
assert.equal(process.env.ARENA,'ambush');
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const {weights,name}=await load(input);
assert.ok(name!=='independent'&&weights.length===pincerSize);
const lab=batch(new URL('pincer-scale.mjs',import.meta.url),'pack-scale',+(process.env.JOBS||4),{release:true});
const fields=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const summarize=rows=>fields(Object.keys(rows[0]),k=>mean(rows.map(t=>t[k])));
async function measure(masks,n,seed,paired){
  const rng=huntRandom(seed);
  const per=paired?2:1;
  const jobs=Array.from({length:n},(_,i)=>{
    // Randomise widely separated seeds while balancing the three teams.
    const layout=seed+3*(i*710+Math.floor(rng()*700));
    return {seed:layout+(i%3),seconds:10,scatter:false,flank:weights};
  });
  const rows=masks.map(()=>[]);
  for(let i=0;i<n;i+=6){
    const chunk=jobs.slice(i,i+6);
    const starts=chunk.flatMap((t,j)=>(paired?[false,true]:[j%2===0]).map(guard=>({...t,guard})));
    const result=await lab.run(starts.flatMap(t=>masks.map(mask=>({...t,mask}))));
    for(const [j,r] of result.entries())rows[j%masks.length].push(r);
    console.log(seed,i+chunk.length,'/',n,'layouts x',masks.length*per);
  }
  const stats=rows.map((r,j)=>({mask:masks[j],roles:personas.filter((_,k)=>masks[j]&(1<<k)),...summarize(r)}));
  const b=stats[0];assert.equal(b.mask,0);
  for(const t of stats){
    t.eligible=t.mask===0||(t.pincer>=b.pincer+.004&&t.hit>=b.hit-.015&&t.damage>=b.damage*.975&&
      t.upright>=b.upright-.01&&t.attackers>=b.attackers-.03&&t.far<=b.far+.084);
    t.rank=t.score+Math.min(0,t.hit-b.hit)*1.75+Math.min(0,t.attackers-b.attackers)-
      .65*Math.max(0,t.far-b.far-.045);
  }
  const best=stats.filter(t=>t.eligible).sort((a,b)=>b.score-a.score)[0];
  const delta=mask=>{
    const r=rows[masks.indexOf(mask)],base=rows[0];
    const trials=jobs.map((_,i)=>({
      a:summarize(r.slice(i*per,(i+1)*per)),b:summarize(base.slice(i*per,(i+1)*per)),
    }));
    return differences(trials,fields(Object.keys(base[0]),k=>t=>t.a[k]-t.b[k]));
  };
  console.log('Winner',best.mask,best.roles,'pincer',best.pincer,'hit',best.hit);
  return {seed,n,per,stats,selected:best.mask,paired:delta(best.mask),full:delta(15)};
}
const save=async r=>{
  await writeFile(out+'.tmp',JSON.stringify(r)+'\n');await rename(out+'.tmp',out);
};
try{
  const screen=resume==='resume'?(await load(out)).screen:
    await measure(Array.from({length:16},(_,i)=>i),150,57330137,false);
  assert.equal(screen.n,150);
  await save({name,screen});
  const sorted=screen.stats.slice(1,-1).sort((a,b)=>b.rank-a.rank);
  const masks=[0,15,...sorted.slice(0,4).map(t=>t.mask)];
  const validation=await measure(masks,360,58810621,true);
  await save({name,screen,validation,mask:validation.selected,weights});
}finally{await lab.close()}
