import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {approach,comparison,motions} from '../src/contactRun.mjs';
import {experiment} from '../training/interaction-rollout.mjs';

const read=file=>readFile(new URL('../public/lab/'+file,import.meta.url),'utf8');
const [mj,assets,ref]=await Promise.all([loadMujoco(),loadCast(read,true),experiment(true)]);
const lab=comparison(mj,assets);
const list=process.env.ALL_BODIES?assets.cast.map((_,j)=>j):[0,4,6,20,25];
try{
  for(const who of list){
    const scene={id:assets.cast[who].id,seed:911332+who,motion:motions[who%3],defend:!!(who%2)};
    const data=lab.run(scene);
    assert.equal(data.rows.length,4);
    for(const r of data.rows){
      const x=ref.run({...approach(who,scene.seed,scene.motion,scene.defend,r.role),lead:{}});
      assert.equal(x.onset?.t??null,r.first);
      assert.deepEqual(x.sides,r.events.map(({kind,side,t,damage})=>({kind,side,t,damage})));
      assert.equal(x.damage,r.damage);assert.equal(r.frames.length,221);
      for(const f of r.frames)assert.ok(f.pos.every(Number.isFinite)&&f.rot.every(Number.isFinite));
      assert.ok(data.binding.names.includes('pelvis'+data.binding.suffix));
      assert.ok(Math.abs(r.frames.at(-1).t-4.4)<1e-8);
    }
    if(who===0)assert.deepEqual(data,lab.run(scene));
  }
  assert.throws(()=>lab.run({id:'bad_id'}));
  assert.throws(()=>lab.run({id:'nurse',seed:1,motion:'bad_input'}));
  console.log('Compared every hit and approach with the training solver on',list.length,'bodies.');
}finally{lab.close();ref.close()}
