// Compare the same player, walker models, starting positions, lifting and
// stepping weights twice. Only the teenager's permission to burst changes.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {names} from '../src/wildCrowd.ts';
import {modes} from './siege.mjs';
import {standard} from './siege-panel.mjs';
const home=new URL('../../evidence/',import.meta.url);
const read=async file=>(await readFile(new URL(file+'.jsonl',home),'utf8')).trim().split('\n').map(row=>JSON.parse(row));
const save=async(file,body)=>{
  const path=new URL(file,home);
  if(process.argv.includes('--check'))assert.equal(await readFile(path,'utf8'),body);
  else await writeFile(path,body);
};
const data=await read('surge/platform-28');
const matched=(await read('siege/paired-brace')).filter(x=>x.tag==='grounding23');
const key=r=>r.seed+'/'+r.mode;
const prior=new Map(matched.map(x=>[key(x),x.start]));
assert.equal(prior.size,modes.length*standard.count);
assert.equal(data.length,prior.size);
for(const r of data){
  assert.equal(prior.get(key(r)),r.start);prior.delete(key(r));
  assert.equal(r.weights,'trafficG');assert.equal(r.fit,'tangle-mantle');
  assert(r.brace&&r.dense&&r.reserve&&r.senseFeet&&r.mixed&&!r.field);
  assert.equal(r.pace,'pace2');assert.equal(r.n,23);assert.equal(r.seconds,15);
  assert(r.power.every(p=>p>0));
}
assert.equal(prior.size,0);
const name={...names,direct:'Direct',packs:'Packs'};
const total=(rows,f)=>rows.reduce((n,r)=>n+Number(f(r)),0);
const fmt=x=>Number(x.toFixed(2));
const metrics=(rows,side)=>{
  const sum=f=>total(rows,r=>f(r[side])),avg=f=>fmt(sum(f)/rows.length);
  const high=f=>Math.max(...rows.map(r=>f(r[side])));
  return {n:rows.length,passed:avg(x=>x.passed),scatter:avg(x=>x.scatter),safe:sum(x=>!x.down),
    four:sum(x=>x.stack>=4),five:sum(x=>x.stack>=5),foot:sum(x=>x.climb.steps>0),
    climb:sum(x=>x.climb.peak>.085),rise:fmt(high(x=>x.climb.peak)*100),
    teen:fmt(high(x=>x.climb.foot)*100),contact:sum(x=>!!x.hit),speed:avg(x=>x.peak)};
};
// This ranking is only used for choosing which live start to open.
const select=r=>10*Number(!r.on.down)+2*Number(r.on.finish)+r.on.passed+1.6*r.on.scatter+
    .5*(r.active.dispersed-r.walker.dispersed)+r.on.peak;
const picked=modes.map(mode=>{
  const rows=data.filter(r=>r.mode===mode);
  const {seed}=rows.slice().sort((a,b)=>select(b)-select(a)||a.seed-b.seed)[0];
  const href='horde.html?platform&siege&rigs=23&dense&mixed&brace&senseFeet&clutch&transfer&style=flow&burst'+
     (mode==='packs'?'':mode==='direct'?'&direct':'&strain='+mode)+'&seed='+seed+'&view=close&who=5&pan=-.4&tilt=.75&zoom=1.41&loads&loop';
  return {name:name[mode],mode,href,seed,on:metrics(rows,'on'),off:metrics(rows,'off')};
}).sort((a,b)=>b.on.passed-a.on.passed||b.on.scatter-a.on.scatter||a.name.localeCompare(b.name));
const summary={on:metrics(data,'on'),off:metrics(data,'off'),scores:picked};
const head=['# Sprinting inside the pack','',
'Each of the 28 crowd settings ran twice on each of the 12 packed layouts from the five-crawler Brace + feet comparison. All 23 bodies remain powered for 15 seconds. Both conditions have the Transfer policy on the teenager. Enabling Flow gives him permission to sprint from his original place without moving him to the back. The player remains on the 2.90 m deck.','',
'| Setting | Runs | Peak m/s | Passed | Sideways | Stayed up | 4+ | 5+ | Foot | Lift | Best cm | Teen cm | Hits |',
'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
for(const [label,side] of [['Flow enabled','on'],['Walk','off']]){
  const a=summary[side];
  head.push('| '+label+' | '+[a.n,a.speed,a.passed,a.scatter,a.safe,a.four,a.five,a.foot,a.climb,a.rise,a.teen,a.contact].join(' | ')+' |');
}
head.push('','Speed, passed and sideways are means per run. Other counts are trials. Best is the highest qualified hip rise of any upright walker. Teen is his highest rise with a loaded sole. A zero does not exclude steps below normal hip height. See [load criteria](../siege/pack-comparison.md) and [sprint measurements](comparison.md).','',
'In the table below, each pair shows Flow first and walk second. Each link starts a live simulation. The example favours staying up and moving past other bodies. G switches the burst on or off. R restarts the same physical layout.','',
'| Crowd | Seed | Passed | Sideways | Stayed up | 4+ | Foot | Best cm | Hits |',
'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for(const row of picked){
  const values=['passed','scatter','safe','four','foot','rise','contact'].map(k=>row.on[k]+' / '+row.off[k]);
  head.push('| ['+row.name+'](http://localhost:4173/'+row.href+') | '+row.seed+' | '+values.join(' | ')+' |');
}
await save('surge/platform-28.md',head.join('\n')+'\n');
await save('../web/public/pack-sprints.json',JSON.stringify(summary)+'\n');
console.log(JSON.stringify({on:summary.on,off:summary.off}));
