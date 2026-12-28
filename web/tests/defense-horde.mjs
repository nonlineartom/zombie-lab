// Check the optional browser hook, including a human holding Q past
// cooldown and handing the controller back while the key is released.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {DefensePolicy} from '../src/defense.ts';

const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const h=new Horde(mj,assets,2,undefined,true,0,false,undefined,false,false,{autoDefense:true});
const policy=h.defense;
assert.ok(policy instanceof DefensePolicy);
let calls=0;
try{
  h.reset(2);
  h.defense={choose(a){calls++;return policy.choose(a)}};
  h.tick({vx:.25,vy:.45});
  assert.equal(calls,0);
  for(let i=0;i<32;i++)h.tick({vx:0,vy:0,assist:true,parry:true});
  assert.equal(h.fight.stats().ready,0);
  assert.equal(h.fight.buttonHeld,true);
  h.tick();
  assert.equal(calls,0);
  assert.equal(h.fight.buttonHeld,false);
  h.tick();
  assert.equal(calls,1);
  h.tick({vx:0,vy:0,assist:true,shove:true});
  assert.equal(calls,1);
  assert.ok(h.fight.stats().push>0);
  // Compare the real hook with direct manual equivalent input. Reusing
  // one world also detects an accidental state carryover on reset.
  const run=(hook)=>{
    h.reset(7);
    h.defense=hook?policy:undefined;
    const issued=[];
    for(let i=0;i<650;i++){
      h.tick(hook?null:policy.choose(h.actors));
      if(h.fight.buttonHeld)issued.push([h.time,h.fight.stats().guard>0?'Q':'E']);
    }
    assert.equal(h.pack.sims[0].warningCount(),0);
    return {issued, ...h.fight.measure, player:{...h.player}};
  };
  const auto=run(true),manual=run(false);
  assert.deepEqual(auto,manual);
  console.log('Manual override, release edge and automation parity passed',auto.issued);
}finally{h.dispose()}
