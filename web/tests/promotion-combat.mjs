// Run in web/ with node tests/promotion-combat.mjs.
// Live paired solver trials. The player's Q/E equivalents are reactive input
// only. The attacker, its approach, grips, impulses and contact points emerge
// from the same physics as in the browser. No state is injected into a rig.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';

function run(seed,seconds,view,defense='',travel=false){
  const args=['--no-wasm-tier-up','tests/promotion.mjs','1000',String(seconds),String(seed),view,'2','3'];
  const output=execFileSync(process.execPath,args,{encoding:'utf8',env:{
    ...process.env,COMBINED:'1',TRAVEL:travel?'1':'0',DEFENSE:defense,AFTER_SWAP:'1',EXPECT_SWAP:view==='none'?'':'1'
  }});
  const r=JSON.parse(output),{hits,stats}=r.combat;
  const transferred=hits.filter(e=>e.id>=11);
  for(const e of transferred)assert.ok(r.events.some(x=>x.inId===e.id&&x.at<e.t));
  assert.equal(stats.hp,Math.max(0,100-stats.damage));
  assert.equal(r.scratch.warnings+r.warnings,0);
  assert.ok(r.events.every(e=>e.upAtOneSecond!==false));
  console.log(seed,view,defense||'no defense',r.events.length,'transfers',stats.damage,'damage',
    transferred.map(h=>[h.id,h.kind,+h.t.toFixed(3),h.damage]));
  return r;
}
// Keep the seed-16 paired check for a repeatable handoff. Collision timing
// can shift the next blow onto a different player input or a second attacker.
// Evaluate damage and transfer coverage on a fixed panel of starting states.
const pairs=[8,16,24,32].map(seed=>{
  const plain=run(seed,8,'outclose'),parry=run(seed,8,'outclose','parry'),shove=run(seed,8,'outclose','shove');
  for(const r of [parry,shove]){
    assert.deepEqual(r.events[0],plain.events[0]);
    const first=r.combat.hits.findIndex(e=>e.kind===r.combat.defense);
    // A button is only issued after a swap and physical contact. All
    // preceding hit identities, timing, positions and damage must match.
    if(first>=0)assert.deepEqual(r.combat.hits.slice(0,first),plain.combat.hits.slice(0,first));
    else assert.deepEqual(r.combat.hits,plain.combat.hits);
  }
  return {plain,parry,shove};
});
const total=mode=>pairs.reduce((sum,p)=>sum+p[mode].combat.stats.damage,0);
const plainDamage=total('plain');
for(const key of ['parry','shove']){
  const defenses=pairs.flatMap(p=>p[key].combat.hits).filter(e=>e.kind===key&&e.id>=11);
  assert.ok(defenses.length>0,'No transferred attacker physically intercepted with '+key);
  assert.ok(total(key)<plainDamage,'No aggregate damage reduction from '+key);
}
const passive=pairs.flatMap(p=>p.plain.combat.hits).filter(e=>e.id>=11);
for(const kind of ['hand','mouth'])assert.ok(passive.some(e=>e.kind===kind&&e.damage>0),'No transferred '+kind+' impact');
console.log('Paired damage',{plain:plainDamage,parry:total('parry'),shove:total('shove')});
const {plain,parry,shove}=pairs[1];
// Keep the original forward handoff as a delayed-camera control. The
// unattended travel case also exercises an actual promoted grip under
// the navigator used in the horde lab. Neither case injects a strike.
function autopilot(seed,travel){
  const trial=run(seed,24,'forward','',travel),fixed=run(seed,6,'none','',travel);
  assert.equal(fixed.events.length,0);
  assert.ok(trial.events[0].at>fixed.seconds);
  assert.deepEqual(trial.combat.hits.filter(e=>e.t<=fixed.seconds),fixed.combat.hits);
  return {trial,fixed};
}
const legacy=autopilot(42,false);
const {trial:autonomous,fixed}=autopilot(29,true);
const hasGrip=trial=>trial.combat.hits.some(g=>g.id>=11&&g.kind==='grip'&&
  trial.combat.hits.some(h=>h.id===g.id&&h.kind==='hand'&&h.damage>0&&h.t<=g.t));
assert.ok(hasGrip(autonomous),'Navigator did not sustain a promoted hand grip');
assert.ok(pairs.some(p=>hasGrip(p.plain)),'No promoted grip during passive paired runs');
writeFileSync('../evidence/promotion/combat.json',JSON.stringify({plain,parry,shove,autonomous,fixed,pairs,legacy},null,2)+'\n');
