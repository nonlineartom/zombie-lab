import assert from 'node:assert/strict';
import {Lunge,lungeSize} from '../src/lunge.ts';
import {experiment} from '../training/interaction-rollout.mjs';
import {cases} from '../training/lunge-learn.mjs';
import {liveHunt} from '../src/huntPolicy.ts';

const weights=Array(lungeSize).fill(0);
assert.throws(()=>new Lunge(null,weights.slice(1)),/Invalid lunge/);
assert.throws(()=>new Lunge(null,weights.with(3,NaN)),/Invalid lunge/);
const {strike,lunges}=liveHunt({mix:'mixed',quiet:false,shuffle:0});
assert.deepEqual(Object.keys(lunges).sort(),['armless','ball','half_crawler','legless','one_leg']);
const lab=await experiment(true);
try{
  for(const who of [20,22,19,4,21]){
    for(const scene of cases(who,4,15548231,strike)){
      const base=lab.run(scene);
      const empty=lab.run({...scene,lunge:weights});
      assert.deepEqual(empty,base,'a zero residual changed the fight');
      assert.equal(lunges[base.id].length,lungeSize);
      const on={...scene,lunge:lunges[base.id]};
      const a=lab.run(on);
      lab.run({...on,seed:scene.seed+13});
      assert.deepEqual(lab.run(on),a);
      assert.notDeepEqual(a,base);
      assert.equal(a.id,base.id);
      assert.ok(a.hands<=a.handContacts&&a.mouths<=a.mouthContacts&&a.maxForce<650.001);
      if(base.id==='armless')assert.equal(a.hands+a.latches+a.handContacts,0);
    }
  }
}finally{lab.close()}
console.log('Lunge residuals preserve the neutral controller, real hands and repeatable poses.');
