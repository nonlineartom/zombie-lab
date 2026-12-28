// Paired analysis of the full-body run through traffic. Group resampling by
// reset keeps all six pack behaviours for the same starting layout together.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const home=new URL('../../evidence/surge/',import.meta.url);
const read=async file=>(await readFile(new URL(file+'.jsonl',home),'utf8')).trim().split('\n').map(row=>JSON.parse(row));
const sum=(a,f)=>a.reduce((v,x)=>v+f(x),0);
const avg=(a,f)=>sum(a,f)/a.length;
const fmt=n=>n.toFixed(2);
const pct=x=>(100*x).toFixed(1)+'%';
const range=(rows,metric)=>{
  const groups=Array.from(new Set(rows.map(r=>r.seed)),seed=>rows.filter(r=>r.seed===seed));
  const diffs=groups.map(g=>avg(g,x=>metric(x,'on')-metric(x,'off')));
  let seed=9345541;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const draws=Array.from({length:5000},()=>avg(diffs,()=>diffs[Math.floor(diffs.length*rand())])).sort((a,b)=>a-b);
  return fmt(avg(diffs,x=>x))+' ('+fmt(draws[125])+' to '+fmt(draws[4874])+')';
};
const trials=['validation-charge','validation-F','validation-G','validation-H','push47','inpack-23'];
const names=['Sprint','Tuck through','Flow','Steer','47 bodies','In the pack'];
const rows=[],matched=[],paired=[],comparisons=[];
const base=new Map();
const six=['cell66','draw','fever','tangle','stampede','cell42'];
for(const [i,name] of trials.entries()){
  const data=await read(name),short=['push47','inpack-23'].includes(name);
  assert.equal(data.length,short?48:144);
  assert.equal(new Set(data.map(r=>r.mode+'/'+r.seed)).size,data.length);
  const seeds=[...new Set(data.map(r=>r.seed))];
  assert.equal(seeds.length,short?8:24);
  for(const seed of seeds){
    const group=data.filter(r=>r.seed===seed);
    assert.equal(new Set(group.map(r=>r.start)).size,1);
    assert.deepEqual(group.map(r=>r.mode).sort(),six.slice().sort());
  }
  for(const r of data){
    assert.equal(r.seconds,name==='inpack-23'?10:9);
    assert.equal(r.n,name==='push47'?47:23);
    assert.equal(!!r.field,name!=='inpack-23');
    assert.equal(r.pace,'pace2');assert.equal(r.cohort.near.length,6);
    assert.equal(r.weights,({'validation-F':'trafficF','validation-G':'trafficG','validation-H':'trafficH'})[name]??'trafficB');
    assert.equal(r.on.hit,null);assert.equal(r.off.hit,null);
    assert(r.power.every(x=>x>0));
    if(!short){
      const key=r.mode+'/'+r.seed;
      if(!i)base.set(key,r);
      else{
        const a=base.get(key);assert(a);assert.equal(a.start,r.start);
        for(const k of Object.keys(a.off))assert.deepEqual(r.off[k],a.off[k]);
        assert.deepEqual(a.cohort.off,r.cohort.off);
        assert.deepEqual(a.cohort.near,r.cohort.near);
      }
    }
  }
  data.sort((a,b)=>a.seed-b.seed||a.mode.localeCompare(b.mode));
  const summary=k=>{
    const values=['peak','moved','passed','count','scatter','up'].map(part=>fmt(avg(data,r=>r[k][part])));
    const down=pct(avg(data,r=>+r[k].down));
    const state=['push','arm','count'].map(part=>fmt(avg(data,r=>r.cohort[k][part])));
    return [data.length,...values,down,...state].join(' | ');
  };
  if(!i||short)rows.push('| '+(short?names[i]+' · walk':'Walk')+' | '+summary('off')+' |');
  rows.push('| '+names[i]+' | '+summary('on')+' |');
  const select=key=>sum(data,r=>r[key].dispersed);
  matched.push('| '+names[i]+' | '+sum(data,r=>r.dual)+' | '+select('active')+' | '+select('walker')+' |');
  const measures=[(r,k)=>r[k].passed,(r,k)=>r.cohort[k].push,(r,k)=>r.cohort[k].count,(r,k)=>r.cohort[k].drift/6];
  paired.push('| '+names[i]+' | '+measures.map(f=>range(data,f)).join(' | ')+' |');
  comparisons.push('['+names[i]+']('+name+'.jsonl)');
}
const out=[
'# Sprinting through a moving pack','',
'Each pair runs from the same positions and pack traits with sprint enabled or disabled. The first four learned profiles use 23 fully powered bodies and the same 24 layouts across six crowd settings. Every run lasts nine seconds. No extra forces, velocity changes or contact overrides are used. The control keeps the same teenager at the back of the group.','',
'The last two comparisons use different sets of eight layouts. The 47-body trial has nine crawlers. The final comparison starts the teenager in his ordinary shuffled position among 23 walkers for ten seconds with the Transfer model and Brace + feet enabled. Both use the Sprint weights.','',
'## Means per run','',
'| Profile | Runs | Peak m/s | Forward m | Passed | Contacts | Sideways | Up s | Fell | Side N·s | Arm N·s | Near six |',
'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
...rows,'',
'Peak is the best 300 ms forward speed before falling. Forward is final hip displacement along the approach. Passed counts contacted bodies that began ahead and ended at least 18 cm behind him. Some were already down. Contacts count distinct recipients after 6 N·s of outward horizontal impulse. Sideways counts recipients upright at first contact who then moved at least 22 cm laterally within 0.85 s. This includes their own movement. Up is time in the upright posture. Fell counts any low posture during the trial, even if he recovered.','',
'Side and Arm sum the absolute net sideways impulses per qualifying upright recipient. Arm includes hands. The window starts with the qualifying burst and extends 250 ms beyond the threshold. These are impulses delivered by the teenager through actual solver contacts. Near six fixes the six closest non-crawlers before movement and counts how many move 22 cm sideways between 1.5 and 4.5 s regardless of contact.','',
'## Change relative to walking','',
'| Profile | Passed | Side impulse in N·s | Near six over 22 cm | Mean peak lateral displacement per neighbour in m |',
'| --- | ---: | ---: | ---: | ---: |',...paired,'',
'Parentheses show descriptive 95% bootstrap intervals over the starting layouts. Each resampled layout retains all six matched packs. The same layouts were used to inspect different controllers. These exploratory ranges do not account for selecting a policy or a video after inspection.','',
'## Who moved after a contact','',
'| Profile | Comparable contacts | Runner over 22 cm | Walk over 22 cm |',
'| --- | ---: | ---: | ---: |',...matched,'',
'For each sprint contact, measure the same recipient in both simulations for 43 control ticks starting just before the impact. Count a comparison only when the recipient was upright in both and the whole window is available. This comparison selects contacts from the sprint. Use the preselected six for the broader effect on the crowd.','',
'The six settings are #66 Push, Wild draw, Fever, Tangle, Stampede and #42 Bursts. No one touched the player in these paired trials.','',
comparisons.join(' · '),'',
].join('\n');
const path=new URL('comparison.md',home);
if(process.argv.includes('--check'))assert.equal(await readFile(path,'utf8'),out);
else await writeFile(path,out);
console.log(rows.join('\n')+'\n'+paired.join('\n'));
