// Build a self-contained comparison from recorded physics, without
// shipping the solver, weights, characters or a server to the reader.
// node training/hunt-replay.mjs results ../evidence/hunt/Pack_replay.html
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {obstacles,HX,HY} from '../src/arena.ts';
import {nameOf} from '../src/roster.ts';
import {laboratory} from './hunt-yard.mjs';
import {selectScenes,verifyScenes} from './hunt-edit-record.mjs';
import {verifySurges} from './surge-record.mjs';
import {fetchStudy} from './surge-release.mjs';
import {fetchWindows,verifyWindows} from './window-study.mjs';
import {verifyRecords} from './window-record.mjs';
import {verifyReplay} from './closing-record.mjs';

const [folder='results',dest='../evidence/hunt/Pack_replay.html',full='finalCast']=process.argv.slice(2);
const groups=[
  ['ablate','Personalities',11,['hunt','shuffle','wild','quiet','walk','short','raw','neutral','oldhands'],[7952009]],
  ['flankFinal','Ambush',4,['hunt','shuffle','baseline','flankAll'],[63133726,63132098,63133911]],
  ['yardTest','Yard',11,['baseline','hunt'],[7601296,7601555,7604367,7601148]],
  [full,'Full cast',26,['baseline','hunt','unadapted'],[]],
  ['sightTest','Cover',11,['hunt','sight','last'],[43402298,43401077]],
  ['inputTest','Player drills',11,['hunt','wild','baseline'],[]],
];
const sets=[];
const cm=v=>Math.round(v*100);
for(const [file,title,n,options,picks] of groups){
  const source=(await readFile(join(folder,file+'.jsonl'),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
  const modes=options.filter(k=>source.some(r=>r.mode===k));
  assert.ok(modes.length>=2);
  const seeds=[...new Set([...picks,...source.map(r=>r.seed).sort((a,b)=>a-b)])].slice(0,10);
  const entries=[];
  const lab=await laboratory({all:n===26,ambush:n===4?'rotate':undefined,clearScatter:true});
  try{
    for(const seed of seeds){
      const selected=source.filter(r=>r.seed===seed&&modes.includes(r.mode));
      const ref=selected[0];
      assert.ok(ref&&ref.actors===n);
      const {seconds,scatter,pattern,team}=ref;
      const ids=ref.bodies.map(b=>b.id);
      const {startXY}=lab.run({mode:'baseline',seconds:.2,guard:true,trace:true,seed,scatter});
      assert.equal(startXY.length,2*n+2);
      const start=startXY.map(cm);
      const routes={};
      for(const r of selected){
        assert.equal(r.route.length,seconds*5);
        assert.equal(r.seconds,seconds);assert.equal(r.actors,n);assert.equal(r.team,team);
        assert.equal(r.scatter,scatter);assert.equal(r.pattern,pattern);
        assert.deepEqual(ids,r.bodies.map(b=>b.id));
        assert.equal(r.identities.length,n);
        // The renderer reconstructs only the initial coordinates. All
        // subsequent positions and every event come from that exact trial.
        for(let i=0;i<n;i++){
          const d=Math.hypot(startXY[0]-startXY[2+2*i],startXY[1]-startXY[3+2*i]);
          assert.ok(Math.abs(d-r.distances[i])<1e-5,'Layout changed at '+seed);
        }
        const poses=r.route.flat();
        assert.ok(poses.every(Number.isFinite)&&poses.length===r.route.length*start.length);
        assert.equal(r.damage,r.events.reduce((d,e)=>d+e.damage,0));
        assert.ok(r.events.every((e,i)=>e.t>=0&&e.t<=seconds&&e.i>=0&&e.i<n&&(!i||e.t>=r.events[i-1].t)));
        const path=routes[+r.guard]??={};
        assert.ok(!path[r.mode]);
        path[r.mode]={roles:r.mode==='baseline'?null:r.identities,
          xy:poses.map(cm),events:r.events.map(e=>[Math.round(1000*e.t),e.i,e.kind,e.damage,cm(e.x),cm(e.y)])};
      }
      for(const q of Object.values(routes))assert.ok(modes.every(k=>q[k]));
      entries.push({seed,seconds,team,scatter,pattern,start,names:ids.map(nameOf),routes});
    }
  }finally{lab.close()}
  console.log(title,entries.length,'starts',modes.join('/'));
  sets.push({title,n,modes,entries});
}
const variants=JSON.parse(await readFile(join(folder,'formation-record.json'),'utf8'));
assert.ok(variants.edit&&variants.n===4&&variants.entries.length===12);
assert.equal(new Set(variants.modes).size,24);
for(const scene of variants.entries){
  assert.ok(variants.modes.includes(scene.mixed));
  assert.equal(scene.names.length,4);assert.equal(scene.start.length,10);
  for(const g of [0,1]){
    const table=scene.routes[g];
    assert.equal(Object.keys(table).length,24);
    for(const code of variants.modes){
      const row=table[code];
      assert.equal(row.roles.map(j=>'afbc'[j]).join(''),code);
      assert.equal(new Set(row.roles).size,4);
      assert.equal(row.xy.length,scene.seconds*50);
    }
  }
  delete scene.formation;
}
sets.push(variants);
const singles=JSON.parse(await readFile(join(folder,'one-edit-record.json'),'utf8'));
const sourceRows=JSON.parse(await readFile(new URL('../../evidence/hunt/edit.json',import.meta.url),'utf8'));
assert.equal(singles.entries.length,26);assert.equal(sourceRows.rows.length,416);
verifyScenes(singles,selectScenes(sourceRows.rows));
sets.push(singles);
const choices=JSON.parse(await readFile(join(folder,'closing-record.json'),'utf8'));
const checked=JSON.parse(await readFile(new URL('../../evidence/hunt/closing/test.json',import.meta.url),'utf8'));
verifyReplay(choices,checked.rows,checked.selection);
sets.push(choices);
const pace=JSON.parse(await readFile(join(folder,'cut-record.json'),'utf8'));
const splitTest=JSON.parse(await readFile(new URL('../../evidence/hunt/cut/test.json',import.meta.url),'utf8'));
assert.equal(choices.split,undefined);assert.equal(pace.split,true);
verifyReplay(pace,splitTest.rows,splitTest.selection);
sets.push(pace);
const charges=JSON.parse(await readFile(join(folder,'surge-record.json'),'utf8'));
verifySurges(charges,await fetchStudy());
sets.push(charges);
const decisions=JSON.parse(await readFile(join(folder,'window-record.json'),'utf8'));
const windows=await fetchWindows();
verifyWindows(windows);
verifyRecords(decisions,windows);
sets.push(decisions);
const data={sets,obstacles,hx:HX,hy:HY};
const raw=JSON.stringify(data).replaceAll('<','\\u003c');
const source=await readFile(new URL('./hunt-replay.html',import.meta.url),'utf8');
assert.equal(source.split('/*TRIALS*/').length,2);
await writeFile(dest,source.replace('/*TRIALS*/',()=>raw));
console.log('Saved',dest,raw.length,'bytes of solver data');
