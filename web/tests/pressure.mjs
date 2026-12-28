// Rerun the production eleven-body starts. A weight-bearing step and a hit
// are separate pass conditions, and none of these three starts hits.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resources} from '../training/evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';

const read=name=>readFile(new URL('../public/'+name+'.json',import.meta.url),'utf8').then(JSON.parse);
const [[mj,assets],launch,pressure,brace]=await Promise.all([resources(),read('platform'),read('pressure'),read('brace')]);
assert.equal(pressure.weights.length,264);
assert.equal(brace.weights.length,408);
assert.deepEqual(brace.weights.slice(0,264),pressure.weights);
const starts=new Map();
function check(mode,weights,tests){
  const h=new Horde(mj,assets,0,launch,false,0,false,undefined,false,false,{scheduledTouch:true,pressure:weights});
  const {data,sims}=h.pack;
  try{
    for(const [seed,peak,bases,duration] of tests){
      h.reset(seed);
      if(!starts.has(seed))starts.set(seed,data.qpos.slice());
      else assert.deepEqual(data.qpos,starts.get(seed),'Controller changed spawn poses');
      const seen=new Set(),trial=h.trial;
      assert.equal(trial.longest,0);
      for(let k=0;k<(seed===38235177?430:255);k++){
        h.tick();
        const point=trial.bearing;
        if(!point)continue;
        assert.equal(h.cast[point.i].id,'lanky_stalker');
        assert.ok(point.lift>.085&&point.up>sims[point.i].totalMass*.981);
        seen.add(h.cast[point.on].id);
      }
      assert.deepEqual([...seen],bases);
      assert.ok(Math.abs(trial.bestLift.lift-peak)<.0001);
      assert.ok(Math.abs(trial.longest-duration)<1e-6);
      assert.equal(trial.strike,null);
      assert.equal(trial.assisted,null);
      assert.equal(sims[0].warningCount(),0);
      assert.ok(data.qpos.every(Number.isFinite));
      console.log(mode,seed,Math.round(100*peak)+' cm',bases.join(' → ')||'no lift');
    }
  }finally{h.dispose()}
}
const initial=[32389902,0,[],0],changed=[32389902,.16137,['legless','nurse'],.24];
check('original',undefined,[initial,[85318111,0,[],0]]);
check('pressure',pressure.weights,[initial,[85318111,.16671,['legless'],.46],[38235177,.11611,['builder'],.08]]);
check('brace',brace.weights,[changed,changed]);
