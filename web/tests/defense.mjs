// Run from web/ with node --no-wasm-tier-up tests/defense.mjs.
import assert from 'node:assert/strict';
import {DefensePolicy,defenseSize,defenseWeights} from '../src/defense.ts';
import {laboratory,summarize} from '../training/defense-lab.mjs';

assert.equal(defenseWeights.length,defenseSize);
assert.ok(defenseWeights.every(Number.isFinite));
assert.throws(()=>new DefensePolicy(null,[]),/Invalid defense/);
assert.throws(()=>new DefensePolicy(null,Array(defenseSize).fill(NaN)),/Invalid defense/);
const lab=await laboratory();
try{
  const rows=[];
  for(let k=0;k<33;k++){
    const s={seed:910000+k,who:k%11,seconds:3.2,trace:true};
    const learned=lab.run(s),plain=lab.run({...s,mode:'none'});
    if(k%6===0){
      const zero=lab.run({...s,weights:Array(defenseSize).fill(0)});
      assert.deepEqual(zero.events,plain.events);
      assert.equal(zero.damage,plain.damage);
      assert.equal(zero.q+zero.e,0);
      assert.deepEqual(lab.run(s),learned,'Trial reset leaked controller state');
    }
    for(const r of [learned,plain]){
      assert.ok(r.maxForce<=650.00001);
      assert.ok(r.handContacts>=r.hands&&r.mouthContacts>=r.mouths);
      assert.equal(r.actions.length,r.q+r.e);
      assert.ok(r.misses>=0);
      for(const ev of r.events){
        if(ev.kind!=='parry'&&ev.kind!=='shove')continue;
        const q=ev.kind==='parry',duration=q?.22:.24;
        const a=r.actions.findLast(a=>a.t<=ev.t+1e-6);
        assert.ok(a&&a.key===(q?'Q':'E')&&ev.t-a.t<=duration+1e-6);
      }
    }
    rows.push({learned,plain});
  }
  const a=summarize(rows.map(r=>r.learned)),b=summarize(rows.map(r=>r.plain));
  assert.ok(a.damage<b.damage&&a.cost<b.cost);
  assert.ok(a.shoves>0&&a.parries>0);
  assert.ok(a.success>.75);
  console.log('Defense regression', {damage:a.damage,plain:b.damage,q:a.q,e:a.e,misses:a.misses});
}finally{lab.dispose()}
