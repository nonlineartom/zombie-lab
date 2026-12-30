import assert from 'node:assert/strict';
import {describe,schedule} from '../training/pack-variety.mjs';
import {compare,summarize} from '../training/variety-report.mjs';

const tasks=schedule(),histogram=new Map();
assert.equal(new Set(tasks.map(t=>t.seed)).size,80);
for(const t of tasks){
  assert.ok(t.guard&&t.seconds===16&&t.draws===8);
  const key=[t.mode,t.scatter,t.pattern].join('/');
  histogram.set(key,(histogram.get(key)??0)+1);
}
assert.equal(histogram.size,24);
for(const [k,v] of histogram)assert.equal(v,k.endsWith('/')?10:2);
const roles='afbc'.repeat(6)+'af';
const trial=hits=>({roles,hits,falls:1});
const data=[trial([]),trial([[1000,0,'hand',6],[1250,1,'mouth',8]]),
  trial([[1500,1,'mouth',9],[2300,0,'mouth',7]]),trial([[1350,4,'hand',2]])];
assert.deepEqual(compare(data,16),{
  unique:3,teams:3,n:4,hit:3,follow:1,hp:8,falls:1,pairs:6,both:3,single:3,body:3,role:2,kind:2,timing:1,team:5,
});
const same=compare([data[0],data[0]],16);
assert.equal(same.single,0);assert.equal(same.both,0);assert.equal(same.body,0);
const a=describe({identities:Array.from(roles,i=>'afbc'.indexOf(i)),falls:1,hit:1,damage:107,
  events:[{t:1,i:0,kind:'hand',damage:95},{t:1,i:2,kind:'mouth',damage:7},{t:2,i:3,kind:'hand',damage:5}]});
assert.deepEqual(a,trial([[1000,0,'hand',95],[1000,2,'mouth',5]]));
assert.equal(compare([a],16).follow,1);
for(const bad of [[1,4,'hand',2],[5,-1,'hand',2],[50,26,'hand',3],[100,3,'grip',5],[17000,0,'hand',4],[5,1,'mouth',101]]){
  assert.throws(()=>compare([trial([bad])],16));
}
const rows=schedule(true).map(task=>({task,...Object.fromEntries(['usual','surges'].map(k=>[k,{
  initial:data[1],fixed:[data[1],data[2]],shuffled:[data[2],data[3]]
}]))}));
const s=summarize(rows);
assert.equal(s.chases,20);
assert.equal(s.all.usual.fixed.both,6);
assert.equal(s.all.surges.fixed.body,4);
assert.equal(s.changes.shuffle.delta,1);
assert.equal(s.changes.withSurges.delta,0);
for(const field of ['initial','fixed','shuffled']){
  const bad=structuredClone(rows),v=bad[0].surges[field];
  (field==='initial'?v:v[0]).roles='c'.repeat(26);
  assert.throws(()=>summarize(bad));
}
console.log('Verified the eight-draw design, per-layout counts, role locks, timing thresholds and HP cap.');
