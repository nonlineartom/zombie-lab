// Verify the first n launches of every stratum in a completed test set.
// Reconstruct the test fixture independently of the selector and rerun
// both the serialised worker class and the complete training environment.
import assert from 'node:assert/strict';
import {resources} from './evaluate.mjs';
import {Incline} from '../src/incline.ts';
import {palmsLab} from './palms-lab.mjs';
import {read} from './palms-pool.mjs';
const [name='choice1-holdout',number='1']=process.argv.slice(2);
const run=await read(name),[mj,a]=await resources();
const {weights,response,push,elevated,flank,route,...fixture}=await read(run.source);
let actors=0,steps=0;
for(const [kind,suite] of Object.entries(run.suites)){
 for(const row of suite.rows.slice(0,Number(number))){
  for(const key of ['learned','raw','originalArms']){
   const cfg={...fixture,...row.start,...run.policies[key]},record=row[key];
   const lab=await palmsLab(cfg),{h:height,banks,width,origin,slabs,edges}=lab.bank;
   assert.equal(edges.length,0);
   const profile=slabs.map(({x,z,dx,dz})=>({x,z,dx,dz}));
   const doc=JSON.parse(JSON.stringify({...cfg,height,banks,width,origin,profile,seconds:run.seconds}));
   const world=new Incline(mj,a,doc,!!cfg.omitArms),ref=lab.reset({...cfg,audit:true});
   try{
    world.reset();
    assert.deepEqual(world.binding(),lab.binding);
    for(let i=0;i<Math.round(run.seconds*50);i++){
      world.tick();ref.tick();
      assert.deepEqual(world.pack.data.qpos,ref.pack.data.qpos);
      assert.deepEqual(world.pack.data.qvel,ref.pack.data.qvel);
      const {palm,pile}=world.frame(),t=ref.report;
      assert.equal(palm.load,t.handNow[0]+t.handNow[1]);
      assert.equal(palm.peak,Math.max(...t.span));
      assert.equal(palm.lift,t.riseOnHand);
      assert.equal(pile.steps,t.deckSteps);
      assert.equal(pile.loaded,t.plants);
      steps+=4;
    }
    const t=ref.report,b=t.beforeDeck;
    assert.equal(world.trial.strike?.t,record.hitTime);
    assert.equal(world.trial.strike?.part,record.part);
    assert.equal(t.firstDeck,record.first);
    assert.equal(t.pick,record.pick);
    assert.equal(t.deck>=.4&&world.pack.sims[0].posture().up,record.deck);
    assert.equal(Boolean(record.deck&&b&&b.plant>=.05&&b.impulse>=8),record.assisted);
    assert.equal(t.external,0);assert.ok(t.excess<1e-6);assert.equal(t.initial,0);
    assert.equal(world.pack.sims[0].warningCount(),0);actors++;
   }finally{world.dispose();lab.dispose()}
  }
 }
 console.log(kind,actors,'paired simulations checked',steps,'live solver steps');
}
