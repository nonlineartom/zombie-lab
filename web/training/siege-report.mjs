// The scorecard is descriptive. Trained-on examples and wider searches
// cannot enter this table. Every model must have every paired reset.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {names} from '../src/wildCrowd.ts';
import {modes} from './siege.mjs';
import {panels,standard,schedule} from './siege-panel.mjs';
const root=new URL('../../evidence/siege/',import.meta.url);
const read=async name=>(await readFile(new URL(name+'.jsonl',root),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
const table={...names,direct:'Direct',packs:'Packs'};
const groups=['brace23','mixed23','footing23','grounding23','lift23','raw23'];
const titles=['Brace','Brace · 5 crawlers','Brace + feet','Brace + feet · 5 crawlers','Lift','Original'];
const data=new Map();
for(const file of ['paired-brace','paired-walk','footing23']){
  for(const r of await read(file)){
    const key=[r.tag??file,r.mode,r.seed].join('|');
    assert(!data.has(key));data.set(key,r);
  }
}
const starts=new Map();
for(const o of schedule({groups})){
  const {tag,seed,mode}=o,r=data.get([tag,mode,seed].join('|'));
  assert(r,'Incomplete panel '+[tag,seed,mode].join(' '));
  assert(r.seconds===standard.seconds&&r.h===2.9&&r.n===23&&r.dense&&!r.fit&&!r.surge);
  assert.deepEqual(r.assembly,panels[tag].assembly);assert.equal(r.policy,o.policy);
  assert.equal(!!r.senseFeet,!!o.senseFeet);assert.equal(!!r.brace,!!o.brace);
  assert(r.stack.peak<=23&&r.stack.steps>=0&&r.peak>=0);
  if(mode!=='direct')assert(r.sense.samples>0&&r.sense.turn>0);
  const id=o.assembly.join('.')+'/'+seed;
  if(starts.has(id))assert.equal(starts.get(id),r.start);
  starts.set(id,r.start);
}
assert.equal(starts.size,2*standard.count);assert.equal(data.size,standard.count*groups.length*modes.length);
const count=(r,p)=>r.filter(p).length;
const sum=(r,p)=>r.reduce((s,x)=>s+p(x),0);
const cm=x=>+(100*x).toFixed(1);
const detail=rows=>{
  const high=Math.max(...rows.map(r=>r.peak)),reach=count(rows,r=>r.touch);
  return {
    n:rows.length,reach,deck:count(rows,r=>r.deckTime),rise:cm(high),elevated:count(rows,r=>r.peak>.085),
    step:count(rows,r=>r.stack.steps>0),three:count(rows,r=>r.stack.peak>=3),four:count(rows,r=>r.stack.peak>=4),
    five:count(rows,r=>r.stack.peak>=5),deep:Math.max(...rows.map(r=>r.stack.peak)),
    sustained:+(sum(rows,r=>r.stack.three)/rows.length).toFixed(2),
    supported:cm(Math.max(...rows.map(r=>r.stack.loft)))
  };
};
const order=(a,b)=>+!!b.touch-+!!a.touch||b.peak-a.peak||b.stack.peak-a.stack.peak||
  b.stack.loft-a.stack.loft||b.stack.steps-a.stack.steps||b.stack.three-a.stack.three||a.seed-b.seed;
const rank=(a,b)=>b.reach-a.reach||b.elevated-a.elevated||b.rise-a.rise||b.four-a.four||b.step-a.step||b.sustained-a.sustained||a.name.localeCompare(b.name);
const tests=groups.map((tag,i)=>{
  const rows=Array.from(data.values()).filter(r=>(r.tag??'footing23')===tag);
  const scores=modes.map(mode=>{
    const runs=rows.filter(r=>r.mode===mode).sort(order);
    assert.equal(runs.length,standard.count);
    const best=runs[0];
    const href='horde.html?platform&siege&rigs=23&dense'+(mode==='direct'?'&direct':mode==='packs'?'':'&strain='+mode)+
      (best.policy==='raw'?'&raw':best.brace?'&brace':'')+(best.senseFeet?'&senseFeet':'')+
      (best.assembly.includes(4,11)?'&mixed':'')+'&seed='+best.seed+'&view=track&pan=.24&tilt=.51&zoom=.88&loads&loop';
    return {name:table[mode],mode,...detail(runs),href,seed:best.seed};
  }).sort(rank);
  return {tag,name:titles[i],scores,...detail(rows)};
});
const summary={n:data.size,starts:starts.size,height:2.9,...detail([...data.values()]),tests};
const save=async(path,s)=>{
  const f=new URL(path,root);
  if(!process.argv.includes('--check'))await writeFile(f,s);
  else assert.equal(await readFile(f,'utf8'),s);
};
await save('../../web/public/pack-trials.json',JSON.stringify(summary)+'\n');
const out=['# High platform · matched pack trials','',
  summary.n+' live starts. Each condition uses the same '+standard.count+' seeds across '+modes.length+' crowd settings. The random order and ground positions match exactly within a roster. Every trial runs '+standard.seconds+' simulated seconds with 23 powered bodies facing the same 2.90 m deck. No teenager specialist or sprint is included.','',
  '| Motor policy | Trials | 3+ | 4+ | 5+ | Foot | Rise | Highest | Touch | On deck |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
];
const line=r=>' | '+[r.three,r.four,r.five,r.step,r.elevated,r.rise?r.rise+' cm':'—',r.reach,r.deck].join(' | ')+' |';
for(const test of tests)out.push('| '+test.name+' | '+test.n+line(test));
out.push('','Each count is a number of runs. A chain of three means three bodies are carrying load simultaneously. They can be nearly horizontal. Foot counts a standing walker whose foot bears at least 15% of its body weight on another body after three consecutive qualifying pair samples. Rise requires an upright walker, sustained load under the lower body and hips more than 8.5 cm above its own standing reference. Highest reports that rise. A dash means no qualifying rise. Touch requires a positive normal force on the player. On deck requires upright hips inside and above the deck.','',
  'The five-crawler roster also has two giants. The other roster has one crawler and one giant. Brace + feet feeds back estimated support height. The links select a successful touch first, then the highest qualifying rise, then the deepest chain. No start is selected by a runtime policy. These are small exploratory samples. Many starts contribute to several rows, so the total is not an independent trial count.','');
for(const test of tests){
  out.push('## '+test.name,'','| Model and live run | Seed | 3+ | 4+ | 5+ | Foot | Rise | Highest | Touch | On deck |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for(const s of test.scores)out.push('| ['+s.name+'](http://localhost:4173/'+s.href+') | '+s.seed+line(s));
  out.push('');
}
await save('pack-comparison.md',out.join('\n'));
console.log(out.slice(3,11).join('\n'));
