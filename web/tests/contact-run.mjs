import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {approach,comparison,motions} from '../src/contactRun.mjs';
import leadModel from '../../evidence/hunt/lead-neural.json' with {type:'json'};
import evidence from '../../evidence/hunt/lead.json' with {type:'json'};
import {liveHunt} from '../src/huntPolicy.ts';
import {describe} from '../src/huntReview.ts';
import film from '../../evidence/hunt/Four_attacks.mp4.json' with {type:'json'};
import {experiment} from '../training/interaction-rollout.mjs';

const read=file=>readFile(new URL('../public/lab/'+file,import.meta.url),'utf8');
const [mj,assets,ref]=await Promise.all([loadMujoco(),loadCast(read,true),experiment(true)]);
const lab=comparison(mj,assets);
assert.ok(evidence.eligible&&!evidence.smoke);
assert.equal(evidence.winner,leadModel.type);
assert.equal(evidence.calibration.selected[evidence.winner].gain,leadModel.gain);
for(const cast of ['yard','ambush','cast','district']){
  assert.equal(liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,cast).lead,undefined);
}
const list=process.env.ALL_BODIES?assets.cast.map((_,j)=>j):[0,4,6,20,25];
try{
  for(const who of list){
    const scene={id:assets.cast[who].id,seed:911332+who,motion:motions[who%3],defend:!!(who%2)};
    const data=lab.run(scene);
    assert.equal(data.rows.length,4);
    assert.equal(data.binding.canLead,![4,6,20,21,22].includes(who));
    for(const r of data.rows){
      const x=ref.run({...approach(who,scene.seed,scene.motion,scene.defend,r.role),lead:{}});
      assert.equal(x.onset?.t??null,r.first);
      assert.deepEqual(x.sides,r.events.map(({kind,side,t,damage})=>({kind,side,t,damage})));
      assert.equal(x.damage,r.damage);assert.equal(r.frames.length,221);
      for(const f of r.frames)assert.ok(f.pos.every(Number.isFinite)&&f.rot.every(Number.isFinite));
      assert.ok(data.binding.names.includes('pelvis'+data.binding.suffix));
      assert.ok(Math.abs(r.frames.at(-1).t-4.4)<1e-8);
    }
    for(const lead of ['left','right']){
      const alt=lab.run({...scene,lead});
      if(!data.binding.canLead)assert.deepEqual(alt,data);
      else for(const r of alt.rows){
        const x=ref.run({...approach(who,scene.seed,scene.motion,scene.defend,r.role),lead:{...leadModel,side:+(lead==='right')}});
        assert.equal(x.lead,+(lead==='right'));
        assert.deepEqual(x.sides,r.events.map(({kind,side,t,damage})=>({kind,side,t,damage})));
        assert.equal(x.damage,r.damage);
        assert.deepEqual(r.frames[0].pos,data.rows[r.role].frames[0].pos);
      }
    }
    if(who===0)assert.deepEqual(data,lab.run(scene));
  }
  const clip=lab.run(film.settings);
  assert.equal(clip.rows.length,film.rows.length);
  for(const {role,damage,events} of clip.rows){
    assert.equal(damage,film.rows[role].damage);
    assert.deepEqual(events.map(e=>({ms:Math.round(e.t*1000),kind:e.kind,side:e.side,
      damage:e.damage,label:describe(e)})),film.rows[role].events);
  }
  for(const m of film.moments){
    if(m.role<0)continue;
    assert.ok(film.rows[m.role].events.some(e=>m.ms===e.ms));
    assert.ok(m.frame+m.frames<=film.frames);
  }
  assert.throws(()=>lab.run({id:'bad_id'}));
  assert.throws(()=>lab.run({id:'runner',lead:'bad_side'}),/Unknown lead/);
  assert.throws(()=>lab.run({id:'nurse',seed:1,motion:'bad_input'}));
  console.log('Compared every hit and approach with the training solver on',list.length,'bodies.');
}finally{lab.close();ref.close()}
