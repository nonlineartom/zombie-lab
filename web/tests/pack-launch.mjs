// Control trials for sprinting straight from the regular shuffled pack.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {extraRigs} from '../src/packIntent.ts';
import {laboratory,checkStart,checkEnd} from '../training/siege.mjs';
import {paired} from '../training/surge-compare.mjs';
const read=async key=>JSON.parse(await readFile(new URL('../public/teen-'+key+'.json',import.meta.url)));
const lab=await laboratory(),seed=4420697;
const cast=[0,1,2,3,4,5,6,7,8,9,10];
const base={mode:'cell42',assembly:[...cast,...extraRigs],dense:true,policy:'platform',brace:true,senseFeet:true,climb:(await read('transfer')).layers};
const control=await lab(base);
const h=await lab({...base,reserve:true,surge:'run',reflex:(await read('drive')).weights});
const pace=await read('pace');
h.surge.net={...h.surge.net,...pace};
try{
  const same=()=>{
    assert.deepEqual(h.pack.data.qpos.slice(),control.pack.data.qpos.slice());
    assert.deepEqual(h.pack.data.qvel.slice(),control.pack.data.qvel.slice());
    assert.deepEqual(h.trial.stack.stats(),control.trial.stack.stats());
    assert.equal(h.frame().surge,undefined);
  };
  const reset=()=>{
    control.reset(seed);h.surge.enabled=false;h.reset(seed);
    assert.equal(checkStart(control),checkStart(h));
    same();
  };
  reset();
  for(let k=0;k<50;k++){h.tick();control.tick();same()}
  const root=h.pack.sims[5].rootQ,d=h.pack.data;
  const at=d.qpos[root],before=d.qpos.slice();
  h.surge.enabled=true;
  assert.deepEqual(d.qpos.slice(),before);
  h.tick();
  assert(h.frame().surge.enabled);
  assert.equal(h.frame().surge.moved,d.qpos[root]-at);
  for(let k=0;k<75;k++){h.tick();control.tick()}
  assert.notDeepEqual(d.qpos.slice(),control.pack.data.qpos.slice());
  assert(d.xfrc_applied.every(x=>!x)&&d.qfrc_applied.every(x=>!x));
  h.surge.enabled=false;
  for(let k=0;k<15;k++)h.tick();
  assert.equal(h.surge.blend,0);
  checkEnd(h);
  reset();
  for(let k=0;k<60;k++){h.tick();control.tick();same()}
  const r=paired(h,seed,10,true);
  assert(r.on.peak>2&&r.off.peak>0&&r.off.peak<1.5);
  assert(r.on.finish&&!r.on.down);
  assert.equal(r.on.passed,4);assert.equal(r.on.scatter,3);
  console.log('Mid-pack sprint controls and restart passed',r.start);
}finally{control.dispose();h.dispose()}

for(const [name,seed,mode,passed,scatter] of [['tuck',31213645,'cell42',8,4],['flow',31032001,'stampede',4,3],['steer',31274193,'cell42',5,2]]){
  const v=await lab({mode,field:true,assembly:[...cast,...extraRigs],surge:'run',reflex:(await read(name)).weights});
  v.surge.net={...v.surge.net,...pace};
  try{
    const r=paired(v,seed,9,true);
    assert(!r.on.down);assert.equal(r.on.passed,passed);assert.equal(r.on.scatter,scatter);
    assert(r.cohort.on.push>100&&r.cohort.on.push>r.cohort.off.push);
    if(name==='tuck'){
      assert.equal(r.active.dispersed,4);assert.equal(r.walker.dispersed,0);
      const a=r.impacts.find(x=>x.i===18);
      assert(a.part==='r_upper_arm'&&a.arm>45&&a.pushY< -30&&a.active.lateral<-.24);
    }
    console.log(name,seed,'passed',r.on.passed,'sideways',r.on.scatter,'out of',r.on.count);
  }finally{v.dispose()}
}
