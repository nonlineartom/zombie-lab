import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {ambushTeams,ambushCast,ambushTeam,ambushLayout} from '../src/ambush.ts';
import {parity} from './formation.mjs';
import {formation,deals} from '../src/formation.ts';
import {FormationNet} from '../src/formationNet.ts';
import {formationModel} from '../src/formationWeights.ts';
import {ambushWeights} from '../src/ambushWeights.ts';
import {ambushMask} from '../src/ambushRoles.ts';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {huntRandom} from '../src/huntRandom.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {ambushShuffle,persona,roleSeed,lineup,reassign} from '../src/persona.ts';
import {huntLink} from '../src/huntLink.ts';
import {ambushHunt,yardHunt} from '../src/huntScenes.ts';
const file=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets,student,rush]=await Promise.all([loadMujoco(),loadCast(f=>file('lab/'+f)),
  file('student.json').then(JSON.parse),file('hunt-rush.json').then(JSON.parse)]);
// The original roster can also graze an obstacle at the edge of a
// scattered footprint. Both contenders must redraw the same initial pose.
const pair=[undefined,liveHunt({mix:'mixed',shuffle:0,quiet:false},rush)].map(hunt=>
  new Horde(mj,assets,42,undefined,true,0,true,student,true,true,{hunt,clearScatter:true}));
try{
  for(let j=0;j<512;j++){
    for(const h of pair){
      h.reset(9231931+37*j,true);
      assert.ok(!h.overlapAtRest());
    }
    assert.deepEqual(pair[0].pack.data.qpos,pair[1].pack.data.qpos);
  }
  for(const h of pair){h.reset(9250283,true);assert.ok(h.startDraws>1,'known corner case must redraw')}
}finally{pair.forEach(h=>h.dispose())}
parity(formationModel,JSON.parse(await readFile(new URL('./fixtures/formation.json',import.meta.url),'utf8')));
const adaptive=new URLSearchParams('team=2&hunt=adaptive');
assert.equal(new URLSearchParams(huntLink(ambushHunt,adaptive).query).get('hunt'),'adaptive');
assert.equal(new URLSearchParams(huntLink(yardHunt,adaptive).query).get('hunt'),'mixed');
const q=new URLSearchParams('team=2&hunt=mostly-fast&shuffle=5&cast=all&crowd=6000');
assert.equal(ambushTeam(q),undefined);
const link=huntLink(ambushHunt,q),clean=new URLSearchParams(link.query);
assert.equal(clean.get('hunt'),'mixed');
assert.equal(ambushTeam(clean),2);
assert.deepEqual(huntLink(ambushHunt,new URLSearchParams(link.suffix)),link);
assert.ok(!new URLSearchParams(huntLink(yardHunt,q).query).has('team'));
assert.throws(()=>ambushCast(assets.cast,3),/Unknown ambush/);
for(let k=0;k<1024;k++){
  const seed=k*999731,current=k===0?0xffffffff:k;
  const next=ambushShuffle(seed,current);
  for(let i=0;i<4;i++)assert.notEqual(persona(roleSeed(seed,current),i),persona(roleSeed(seed,next),i));
}
for(const invalid of ['afbaaa','afb','🐕','-1','aqqc','<bc>','afbcx']){
  const q=new URLSearchParams({roles:invalid});
  assert.ok(!new URLSearchParams(huntLink(ambushHunt,q).query).has('roles'));
}
assert.equal(lineup(new URLSearchParams('cast=ambush&roles=AFBC')),'afbc');
assert.equal(lineup(new URLSearchParams('crowd=1000&roles=afbcafbcafc')),undefined);
assert.equal(reassign([0,1,2,3],2,1),'abfc');
assert.equal(reassign([0,0,0,0],2,1),'aafa');
assert.equal(reassign([0,1,2,3,1,0,2,3,1,2,3],3,0),'afbafabcfbc');
assert.throws(()=>reassign([0,1],0,4));
assert.throws(()=>reassign([0,1],4,0));
assert.throws(()=>reassign([0,-1],0,1));
assert.ok(Number.isInteger(ambushShuffle(17892,25,[1,1,1,1])));
let draws=0,turnSamples=0;
for(const [team,ids] of ambushTeams.entries()){
  const hunt=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,undefined,'ambush');
  assert.equal(hunt.pincer,ambushWeights);
  assert.equal(hunt.flankers,ambushMask);
  for(const arena of ['yard','district','cast'])
    assert.equal(liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,undefined,arena).flankers,undefined);
  const opts={hunt,autoDefense:true,scheduledTouch:true};
  const build=(assets,options)=>new Horde(mj,assets,27882999,undefined,true,0,true,student,true,true,options);
  const h=build(assets,{...opts,ambush:team});
  const lab=build({...assets,cast:ambushCast(assets.cast,team)},opts);
  try{
    assert.deepEqual(h.cast.map(z=>z.id),ids);
    for(let j=0;j<192;j++){
      const seed=9231931+37*j;
      h.reset(seed);assert.ok(!h.overlapAtRest());
      assert.equal(new Set(h.hunt.roles).size,4);
      draws=Math.max(draws,h.startDraws);
      h.reset(seed,true);assert.ok(!h.overlapAtRest());
    }
    const seed=27882999+team;
    h.reset(seed);
    // Reproduce the training reset, including the private gait streams.
    lab.reset(seed);
    ambushLayout(huntRandom(seed^0x53637b),(x,y,slots)=>{
      lab.pack.reset(x,y,slots);return !lab.overlapAtRest();
    });
    lab.traits.forEach((t,i)=>t.apply(lab.pack.sims[i]));lab.sense();
    const draw=h.hunt.roles.slice(),initial=h.pack.data.qpos.slice();
    assert.deepEqual(lab.pack.data.qpos,initial);
    for(let k=0;k<205;k++){
      lab.tick();h.tick();
      const p=h.hunt.pincer;
      turnSamples+=+!!p?.turn.some(t=>Math.abs(t)>.02);
      if(p)for(let i=0;i<4;i++){
        if(ambushMask&(1<<h.hunt.roles[i]))continue;
        assert.equal(p.turn[i],0);assert.equal(p.drive[i],0);
      }
    }
    assert.deepEqual(h.pack.data.qpos,lab.pack.data.qpos,'play and training diverged');
    assert.deepEqual(h.fight.measure,lab.fight.measure);
    assert.equal(h.pack.sims[0].warningCount(),0);
    hunt.lineup='cbfa';
    h.reset(seed);
    assert.deepEqual(h.pack.data.qpos,initial);
    assert.deepEqual([...h.hunt.roles],[3,2,1,0]);
    const next=ambushShuffle(seed,0,h.hunt.roles);
    assert.ok(h.hunt.roles.every((v,j)=>v!==persona(roleSeed(seed,next),j)));
    h.tick();
    hunt.lineup=undefined;
    h.reset(seed);
    assert.deepEqual(h.hunt.roles,draw);
    hunt.shuffle=ambushShuffle(seed,0);
    h.reset(seed);
    assert.deepEqual(h.pack.data.qpos,initial);
    assert.ok(draw.every((v,i)=>v!==h.hunt.roles[i]));
    assert.ok(h.hunt.pincer?.turn.every(v=>!v)??true);
    assert.equal(h.frame().hunt.nextDraw,undefined);
    const director=new FormationNet(formationModel);
    const options=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,undefined,'ambush');
    const manual=build(assets,{...opts,hunt:options,ambush:team});
    try{
      hunt.mix='adaptive';
      for(let j=0;j<64;j++){
        const number=142330123+41*(j*3+team);
        hunt.shuffle=j?j===1?0xffffffff:j:0;
        h.reset(number);
        const read=formation(h.actors,h.pack.sims,h.traits,h.rush?.capable,h.player,number,hunt.shuffle);
        const roles=deals[director.pick(read,number,hunt.shuffle)];
        assert.deepEqual([...h.hunt.roles],roles);
        assert.equal(new Set(roles).size,4);
        const {nextDraw}=h.frame().hunt;
        assert.ok(Number.isInteger(nextDraw));
        options.shuffle=hunt.shuffle;manual.reset(number);manual.hunt.roles.set(roles);
        assert.deepEqual(h.pack.data.qpos,manual.pack.data.qpos);
        if(j===0){
          for(let i=0;i<500;i++){h.tick();manual.tick()}
          assert.deepEqual(h.pack.data.qpos,manual.pack.data.qpos);
          assert.deepEqual(h.fight.measure,manual.fight.measure);
          assert.equal(h.frame().hunt.nextDraw,nextDraw);
        }
        h.reset(number);
        assert.deepEqual([...h.hunt.roles],roles);
        hunt.shuffle=nextDraw;h.reset(number);
        assert.ok(roles.every((r,i)=>r!==h.hunt.roles[i]));
        hunt.lineup='cbfa';h.reset(number);assert.deepEqual([...h.hunt.roles],[3,2,1,0]);
        hunt.shuffle=h.frame().hunt.nextDraw;hunt.lineup=undefined;h.reset(number);
        assert.ok(h.hunt.roles.every((r,i)=>r!==3-i));
      }
    }finally{manual.dispose()}
  }finally{h.dispose();lab.dispose()}
}
if(ambushWeights&&ambushMask)assert.ok(turnSamples>0);else assert.equal(turnSamples,0);
console.log('Four roles, three teams, 1152 starts and matching training poses passed. Max draws',draws);
