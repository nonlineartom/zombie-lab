// A/B contact tests. No seeded choreography, only initial conditions, player
// commands and measurements made through the same Pack used by the lab.
import assert from 'node:assert/strict';
import {experiment} from '../training/interaction-rollout.mjs';
import {interactionWeights,interactionSize} from '../src/interaction.ts';

assert.equal(interactionWeights.length,interactionSize);
const lab=await experiment();
const ids=[0,2,5,7,8];
const tallies={hands:0,mouths:0,holds:0,parries:0,shoves:0,blocked:0,space:0,matched:0};
try{
  for(const who of ids)for(let j=0;j<4;j++){
    const options={who,seed:900000+who+j*51,weights:interactionWeights,seconds:3.6,trace:true};
    const active=lab.run(options),guard=lab.run({...options,defense:'parry'});
    const shove=lab.run({...options,defense:'shove'});
    for(const r of [active,guard,shove]){
      assert.ok(r.maxForce<=650.00001);
      assert.ok(r.hands<=r.handContacts&&r.mouths<=r.mouthContacts);
      assert.ok(!r.latches||(r.maxHold>=.059&&r.gripPull>.24));
      assert.ok(r.parries+r.shoves<=1);
      for(const f of r.events){
        assert.equal(f.i,0);
        assert.ok([f.x,f.y,f.z,f.t].every(Number.isFinite));
        assert.equal(f.damage>0,f.kind==='hand'||f.kind==='mouth');
      }
    }
    tallies.hands+=active.hands;tallies.mouths+=active.mouths;
    tallies.holds+=Number(active.latches>0);tallies.parries+=guard.parries;
    tallies.shoves+=shove.shoves;tallies.blocked+=active.damage-guard.damage;
    const event=shove.events.find(f=>f.kind==='shove');
    if(event){
      const k=Math.floor((event.t+.35)*50);
      if(k<active.frames.length){
        tallies.space+=shove.frames[k][6]-active.frames[k][6];
        tallies.matched++;
      }
    }
    if(j===0){
      const reset=lab.run(options);
      assert.deepEqual(active.events,reset.events,'The preceding defense changed replay');
      const far=lab.run({...options,far:true,seconds:.1});
      assert.equal(far.damage+far.gripPull+far.latches+far.maxForce,0);
    }
  }
}finally{lab.close()}
assert.ok(tallies.hands>0&&tallies.mouths>0&&tallies.holds>0);
assert.ok(tallies.parries>0&&tallies.shoves>0&&tallies.blocked>0);
assert.ok(tallies.space/tallies.matched>.05,'E must make measurable room in paired trials');
console.log('Contact checks passed across 20 paired starts.',tallies);
