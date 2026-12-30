import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {persona} from '../src/persona.ts';

const file=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets,student,rush,dash]=await Promise.all([loadMujoco(),loadCast(f=>file('lab/'+f),true),
  file('student.json').then(JSON.parse),file('hunt-rush.json').then(JSON.parse),file('hunt-dash.json').then(JSON.parse)]);
const h=new Horde(mj,assets,81,undefined,true,0,true,student,true,true,{
  hunt:liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,dash,'cast'),autoDefense:true,scheduledTouch:true
});
const {sims,data,model}=h.pack;
try{
  assert.equal(sims.length,26);
  assert.equal(new Set(h.actors.map(b=>b.id)).size,26);
  assert.equal(sims.filter(z=>z.ground).length,15);
  for(const [i,s] of sims.entries()){
    const {id,policy:p}=assets.cast[i];
    assert.ok(p.bodies.includes(id)&&s.obsDim===p.bundle.obs_dim&&s.nAct===p.bundle.act_dim);
    for(const name of ['head','head2','l_hand','r_hand']){
      const g=mj.mj_name2id(model,5,name+s.suffix);
      if(g>=0)assert.equal(h.fight.side[g],name.startsWith('head')?2:+name.startsWith('r_'));
    }
    const hands=h.fight.arms[i].filter(a=>a.hand.g>=0);
    if(id==='armless')assert.equal(hands.length,0);
    if(id==='half_crawler'||id==='one_arm')assert.equal(hands.length,1);
  }
  let draws=0;
  for(let k=0;k<128;k++){
    h.reset(41871+k*177,k%2===1);
    assert.ok(!h.overlapAtRest());
    draws=Math.max(draws,h.startDraws);
  }
  function chase(seed,ticks){
    h.reset(seed);
    const poses=data.qpos.slice(),snap=h.frame();
    assert.deepEqual(snap.hunt.roles,Uint8Array.from(sims,(_,i)=>persona(seed,i,h.hunt.config.mix)));
    assert.ok(snap.hunt.call.every(v=>v===0)&&snap.hunt.heard.every(v=>v===0));
    assert.ok(snap.hunt.aim.every(x=>x===0)&&snap.hunt.plan.every(v=>v===-1));
    let height=false,burst=0,terrainBurst=0,aimed=0;
    for(let k=0;k<ticks;k++){
      h.tick();
      for(const [i,gate] of h.rush.blend.entries()){
        if(!gate)continue;
        const terrain=!!sims[i].ground;
        if(terrain)terrainBurst++;else burst++;
        assert.equal(h.hunt.roles[i],1);
        assert.ok(gate>0&&gate<=1&&(terrain?dash:rush).bodies.includes(h.cast[i].id));
      }
      if(k%10===0){
        assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
        height ||= sims.some(s=>s.ground&&s.felt.some(v=>Math.abs(v)>.1));
        assert.ok(h.hunt.risk.every(Number.isFinite));
        assert.ok(h.hunt.aim.every(Number.isFinite));
        for(const i of sims.keys()){
          const seconds=h.hunt.aim[3*i+2];
          if(!seconds)continue;
          assert.ok(seconds>.79&&seconds<2.41);
          assert.equal(h.hunt.roles[i],3);
          assert.ok(h.hunt.flock.seen[i]&&!sims[i].crawler);
          aimed++;
        }
        assert.ok(data.xfrc_applied.every(v=>v===0)&&data.qfrc_applied.every(v=>v===0));
        assert.equal(sims[0].warningCount(),0);
      }
    }
    assert.ok(height,'second cast failed to sense yard geometry');
    assert.ok(snap.hunt.call.every(v=>v===0),'pose packet changed after a tick');
    assert.equal(h.student.stats().failed,false);
    const f=h.fight.measure;
    assert.ok(f.hands<=f.handContacts&&f.mouths<=f.mouthContacts&&f.maxForce<=650.001);
    assert.ok(snap.hunt.aim.every(x=>x===0)&&snap.hunt.plan.every(v=>v===-1));
    return {burst,terrainBurst,aimed,poses,final:data.qpos.slice(),motion:data.qvel.slice(),scores:{...f}};
  }
  assert.equal(h.rush.capable.reduce((a,b)=>a+b,0),11);
  h.hunt.config.mix='fast';
  const fast=chase(434,180);
  assert.ok(fast.burst>0&&fast.terrainBurst>0,'both gait policies must engage on live approaches');
  h.hunt.config.mix='mixed';
  const a=chase(81,240);
  assert.ok(a.aimed>0,'no visible clever pursuit');
  chase(972,45);
  assert.deepEqual(chase(81,240),a,'full-cast chase diverged after reset');
  console.log('26 powered bodies, 128 clear placements, sensing and replay passed. Max draws',draws);
}finally{h.dispose()}
