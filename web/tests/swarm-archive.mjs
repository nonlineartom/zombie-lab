// Fresh post-selection trials. All arms start on identical ground with
// the same rigs, placement, gait phase and runner eligibility. The escape
// controller is reactive, so its path may diverge once they move.
// Run from web with node tests/swarm-archive.mjs [partition] [partitions].
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {surge} from '../training/shock-arena.mjs';
import {cells,readyStrain} from '../src/wildCrowd.ts';
import {SwarmNet} from '../src/swarmNet.ts';
const report=process.argv[2]==='--summary';
const [part=0,parts=1]=report?[]:process.argv.slice(2).map(Number);
assert.ok(Number.isInteger(parts)&&Number.isInteger(part)&&parts>0&&part>=0&&part<parts);
const arms=['cell42','cell66','cell75','stampede','draw','mix','fever'];
assert.ok(arms.every(readyStrain));
const inventory=new Set(cells.map(c=>c.id));
assert.equal(inventory.size,19);
const entries=Array.from({length:12},(_,k)=>({
  seed:70004513+13309*k,style:[5,3,1,0,4,2][k%6],layout:(k+Math.floor(k/6))%3,
  count:[977,621,1677,5977,1223,721][k%6],hz:30,seconds:34
}));
if(report){
  const source=new URL('../../evidence/swarm/',import.meta.url);
  const rows=name=>readFileSync(new URL(name,source),'utf8').trim().split('\n').map(x=>JSON.parse(x));
  const selection=new Set(rows('riot-panel.jsonl').map(r=>r.spec.seed));
  const list=rows(process.argv[3]??'fresh-archive.jsonl').sort((a,b)=>a.k-b.k);
  assert.deepEqual(list.map(r=>r.spec),entries);
  assert.ok(list.every((r,j)=>j===r.k&&!selection.has(r.spec.seed)));
  const stats={};
  const metrics=['restart','shove','arrival','fallen','novel','load','hard','stalled'];
  for(const arm of arms){
    const samples=list.map(r=>r.out[arm]);
    const sum=key=>samples.reduce((a,b)=>a+b[key],0);
    const means=Object.fromEntries(metrics.map(key=>[key,sum(key)/list.length]));
    stats[arm]={...means,links:sum('links'),cascades:sum('cascades'),peak:Math.max(...samples.map(r=>r.peak))};
  }
  const wins=(a,b,key)=>list.filter(r=>r.out[a][key]>r.out[b][key]).length;
  const paired={moreRestarts42:wins('cell42','cell66','restart'),moreShove66:wins('cell66','cell42','shove'),
    moreArrivals66:wins('cell66','cell42','arrival'),moreFalls66:wins('cell66','cell42','fallen')};
  assert.ok(Object.values(paired).every(n=>n>=9));
  const smallestDraw=Math.min(...list.map(r=>r.out.draw.groups));
  console.log(JSON.stringify({cases:list.length,paired,smallestDraw,stats},(_,v)=>typeof v==='number'?+v.toFixed(7):v,2));
  process.exit(0);
}
// Split expensive cases across processes. Preserve the trial number even
// when the hardware doing the test has a different number of cores.
for(let k=part;k<entries.length;k+=parts){
  const spec=entries[k];
  let first;
  const out={};
  for(const wild of arms){
    let groups;
    const row=surge({...spec,wild},null,null,(policy,f)=>{
      const start=[f.x,f.y,f.rig,f.phase,f.waves.patch,f.waves.runner].map(a=>a.slice());
      if(!first)first=start;else assert.deepEqual(start,first);
      assert.ok(policy.nets.every(p=>p instanceof SwarmNet&&p.weights.some(Boolean)));
      groups=new Set(policy.type).size;
      if(wild==='draw')assert.ok(groups>1);
      if(wild.startsWith('cell'))assert.equal(groups,1);
    });
    for(const value of Object.values(row))assert.ok(Number.isFinite(value));
    out[wild]={groups,...row};
  }
  console.log(JSON.stringify({k,spec,out}));
}
