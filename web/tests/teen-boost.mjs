// A reach must coincide with real foot load in the same 5 ms solver step.
// Check the replay from the launch floor, plus the matched control evidence.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resources} from '../training/evaluate.mjs';
import {BodyRamp,rampStart} from '../src/bodyRamp.ts';
import {ledgeLab,read} from '../training/ledge.mjs';
import {handFeatures} from '../src/handSupport.ts';

const source=await read('teen205'),audit=await read('teen205-audit');
const asset=async path=>JSON.parse(await readFile(new URL('../public/'+path+'.json',import.meta.url)));
const {base205,boost}=await asset('ramps'),{weights:pressure}=await asset('pressure');
const {cfg,gate,range,weights}=source;
assert.equal(cfg.active,5);
assert.deepEqual(cfg,base205);
assert.deepEqual(boost,{...cfg,hands:{weights,gate,range}});
assert.equal(audit.seconds,8);
const [mj,assets]=await resources();
const modes=['trained','original','armsOff','bare','floorReach','firstOnly','secondOnly'];
assert.deepEqual(audit.rows.map(x=>x.mode),modes);
for(const row of audit.rows){
  const {mode}=row,bare=mode==='bare'||mode==='floorReach';
  const w=weights.map((v,i)=>mode==='original'||mode==='armsOff'&&i<4*handFeatures?0:v);
  const fixture={...cfg};
  if(mode==='firstOnly')fixture.layout=cfg.layout.slice(0,1);
  if(mode==='secondOnly')fixture.layout=cfg.layout.slice(1);
  const paired={...fixture};
  const g=mode==='floorReach'?-1:gate;
  if(mode!=='original')paired.hands={weights:w,gate:g,range};
  const live=new BodyRamp(mj,assets,paired,bare,{pressure});
  const ref=await ledgeLab({...source,cfg:fixture,bare,gate:g,weights:w,trackReach:true,audit:true});
  try{
    assert.equal(live.cast[0].id,'hoodie_teen');
    assert.deepEqual(live.cast.slice(1).map(a=>a.id),row.supporters);
    assert.equal(row.seed,cfg.seed);
    assert.deepEqual(row.start,rampStart(cfg,cfg.seed));
    ref.reset();live.reset();
    for(let i=0;i<400;i++){
      ref.h.tick();live.tick();
      for(const k of ['qpos','qvel','ctrl'])assert.deepEqual(live.pack.data[k],ref.h.pack.data[k],mode+' '+i+' '+k);
    }
    const a=ref.result(),v=a.reach,f=live.frame();
    assert.equal(v.steps,1600);
    assert.equal(a.external+a.peakMotor+a.passive,0);
    assert.equal(live.pack.sims[0].warningCount(),0);
    assert.deepEqual(a.hit,row.hits);
    assert.deepEqual(f.trial.strike,row.hits);
    assert.deepEqual(v.contacts,row.trace);
    assert.deepEqual(v.loads,row.loads);
    assert.equal(v.impulse,row.impulse);
    assert.deepEqual(a.loaded,row.loaded);
    if(mode!=='trained'){
      assert.equal(a.hit,null);
      assert.equal(v.total,0);
      continue;
    }
    assert.deepEqual(a.loaded,[2,1]);
    assert.ok(v.loads[1].impulse>100&&v.loads[2].impulse>100);
    assert.equal(a.hit.part,'l_hand');
    assert.ok(Math.abs(a.hit.t-4.98)<1e-8&&a.hit.z>2.19);
    assert.equal(a.hit.t,v.first.t);
    assert.ok(v.first.up>.6&&v.first.foot==='r_foot'&&v.first.feetZ>.15);
    assert.ok(v.contacts.length>=13&&v.contacts.every(c=>c.active&&c.part==='l_hand'&&c.deep<.01));
    assert.ok(v.impulse>4&&v.accepted>.06&&v.longest>.049&&v.maxN>100);
    assert.ok(a.standing&&!a.stun&&!a.fall&&a.peak<25&&row.peak20ms<16);
    assert.equal(a.held,0); // He reaches the player from below.
    console.log('Teenager',v.contacts.length,'loaded substeps,',v.impulse.toFixed(3),'N.s,',v.longest.toFixed(3),'s continuous');
  }finally{ref.h.dispose();live.dispose()}
}
// Shards comprise paired, previously unseen N-button starts. The reported
// count includes every failed approach, even those that never touch a body.
const launches=new Map();
for(let j=0;j<6;j++){
  const p=await read('teen205-new-'+j);
  assert.equal(p.count,96);assert.equal(p.every,6);assert.equal(p.from,j);
  assert.equal(p.seed,1849007461);assert.equal(p.seconds,8);assert.equal(p.ticks,p.rows.length*1600);
  for(const row of p.rows){
    assert.equal(row.hits,null);
    assert.equal(row.supported,0);
    assert.equal(row.warningCount+row.external+row.passive+row.motorExcess,0);
    assert.deepEqual(row.start,rampStart(cfg,row.seed));
    const m=launches.get(row.seed)??new Map();
    assert.ok(!m.has(row.mode));
    m.set(row.mode,row);
    launches.set(row.seed,m);
  }
}
assert.equal(launches.size,96);
let seed=1849007461,two=0;
for(let i=0;i<96;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const l=launches.get(seed);
  assert.deepEqual([...l.keys()],['trained','original','floorReach']);
  if(l.get('trained').loaded.length===2)two++;
}
assert.equal(two,77);
console.log('Verified six controls and',launches.size,'fresh paired trials,',two,'used both supports, no additional hits.');
