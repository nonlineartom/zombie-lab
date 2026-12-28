// Reproduce selected held-out launches, paired arm ablations and fresh
// starts in the same reused live world. No trajectory or warm start is used.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Incline,inclineStart} from '../src/incline.ts';
import {resources} from '../training/evaluate.mjs';
import {palmsLab} from '../training/palms-lab.mjs';
import {read} from '../training/palms-pool.mjs';
import {toLive} from '../training/palms-export.mjs';

const extra=Number(process.argv[2]??3);
assert.ok(Number.isInteger(extra)&&extra>0);
const [mj,assets]=await resources();
const cases=[['transfer','choice1-holdout','switch',17],['transfer-rise','choice1-holdout','banks',80],
 ['transfer-load','load2-holdout','launch',52],['transfer-brace','load2-holdout','banks',19]];
for(const [file,source,group,index] of cases){
 const suite=await read(source);
 assert.equal(suite.pilot,false);
 const row=suite.suites[group].rows[index],scene=await read(file);
 const src=JSON.parse(await readFile(new URL('../public/'+file+'.json',import.meta.url),'utf8'));
 assert.equal(JSON.stringify(src),JSON.stringify(toLive(scene)),'Public and measured fixture differ');
 assert.deepEqual(src.route,suite.policies.learned.route);
 assert.deepEqual(src.push,suite.policies.learned.push);
 assert.equal(src.seed,row.start.seed);
 assert.ok(src.seed>=2**31);
 assert.equal(src.id,5);
 assert.equal(assets.cast[src.id].id,'hoodie_teen');
 const seeds=[src.seed];
 let seed=src.seed;
 for(let j=0;j<extra;j++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   seeds.push(seed);
 }
 seeds.push(src.seed); // Return to the original approach after other trials.
 for(const bare of [false,true]){
   const lab=await palmsLab(scene),live=new Incline(mj,assets,src,bare);
   // For the pressure trial, compare the selected launch once more with
   // only that response removed, leaving the same selector and arm policy.
   const withoutPressure=src.push&&!bare?await palmsLab(scene):null;
   try{
     const {data,sims:[s]}=live.pack,record=bare?row.originalArms:row.learned;
     let stable=0,steps=0;
     const start=live.pack.step.bind(live.pack);
     live.pack.step=(...args)=>{
       start(...args);steps++;
       assert.ok(data.qfrc_applied.every(v=>v===0)&&data.xfrc_applied.every(v=>v===0));
     };
     assert.deepEqual(live.binding(),lab.binding);
     for(const launch of seeds){
       const pose=inclineStart(src,launch);
       const ref=lab.reset({...scene,...pose,seed:launch,omitArms:bare,audit:true});
       const prior=withoutPressure&&!steps?withoutPressure.reset({...scene,push:undefined,audit:true}):null;
       let triggered=false;
       live.reset(launch);
       assert.equal(data.qpos[s.rootQ],pose.x);
       assert.equal(data.qpos[s.rootQ+1],pose.y);
       assert.equal(live.frame().palm.peak,0);
       assert.equal(live.frame().pile.loaded,0);
       assert.equal(live.trial.strike,null);
       assert.equal(live.choice,-1);
       assert.equal(live.push.trace,0);
       for(let k=0;k<src.seconds*50;k++){
         if(prior){
           triggered ||= live.load.palm[0]+live.load.palm[1]>src.push[320];
           prior.tick();
         }
         live.tick();ref.tick();
         if(prior&&!triggered){
           assert.equal(live.push.trace,0);
           assert.deepEqual(data.qpos,prior.pack.data.qpos);
           assert.deepEqual(data.qvel,prior.pack.data.qvel);
         }
         assert.deepEqual(data.qpos,ref.pack.data.qpos);
         assert.deepEqual(data.qvel,ref.pack.data.qvel);
         assert.equal(s.groundZ,ref.pack.sims[0].groundZ);
         const {palm,pile,...frame}=live.frame(),t=ref.report;
         assert.deepEqual(frame,ref.frame());
         assert.equal(live.choice,t.pick??-1);
         assert.equal(palm.load,t.handNow[0]+t.handNow[1]);
         assert.equal(palm.peak,Math.max(...t.span));
         assert.equal(palm.lift,t.riseOnHand);
         assert.equal(pile.steps,t.deckSteps);
         assert.equal(pile.standing,t.deckRun>0);
         assert.equal(pile.loaded,t.plants);
         assert.equal(pile.longest,t.longest*s.dt);
         assert.equal(pile.fall,t.fall);
       }
       const t=ref.report;
       if(prior){
         assert.ok(triggered);
         assert.equal(prior.report.pick,t.pick);
         const x=prior.report;
         assert.equal(x.firstDeck,row.choice1.first);
         if(file==='transfer-brace'){
           assert.equal(x.beforeDeck,undefined);
           assert.equal(x.deck,0);
           assert.deepEqual({plant:x.motorPlant,seconds:x.motor,impulse:x.motorImpulse,work:x.motorWork,
             stride:x.motorStride,rise:x.motorRise,recovery:x.motorReturn,
             travel:x.motorTravel,lift:x.motorLift},row.choice1.before);
           assert.ok(x.motorRise<.01);
         }else{
           assert.deepEqual(x.beforeDeck,row.choice1.before);
           assert.ok(x.beforeDeck.rise<.001);
         }
         assert.notDeepEqual(data.qpos,prior.pack.data.qpos);
       }
       assert.equal(s.warningCount(),0);
       assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
       assert.equal(t.initial,0);assert.equal(t.external,0);assert.ok(t.excess<1e-6);
       const deck=t.deck>=.4&&s.posture().up;
       if(deck)stable++;
       if(launch!==src.seed)continue;
       assert.equal(t.pick,record.pick);
       assert.equal(t.firstDeck,record.first);
       assert.equal(t.deck,record.standing);
       assert.equal(live.trial.strike?.t,record.hitTime);
       assert.equal(live.trial.strike?.part,record.part);
       assert.equal(deck,record.deck);
       if(!bare){
         assert.deepEqual(t.beforeDeck,record.before);
         assert.ok(t.beforeDeck.plant>=.15&&t.beforeDeck.impulse>30&&t.beforeDeck.work>4);
         assert.ok(deck);
         if(file==='transfer-brace'){
           assert.equal(live.trial.strike,null);
           assert.ok(!t.stunTime&&t.beforeDeck.seconds>=1.38&&t.beforeDeck.impulse>160);
           assert.ok(t.beforeDeck.rise>.045&&t.beforeDeck.stride>.029&&t.beforeDeck.plant>=.27);
           assert.ok(!row.originalArms.deck&&!row.raw.deck&&!row.choice1.deck);
           continue;
         }
         assert.ok(live.trial.strike);
         if(group==='launch'){
           assert.ok(!t.stunTime&&t.beforeDeck.rise>.033&&t.beforeDeck.lift>.03);
           assert.ok(t.beforeDeck.stride>.065&&t.beforeDeck.plant>=.19);
           assert.equal(row.choice1.rising,false);
           assert.equal(row.originalArms.powered,false);
         }else if(group==='switch')assert.ok(!t.stunTime&&t.beforeDeck.recovery>.03);
         else assert.ok(t.beforeDeck.rise>.025&&t.beforeDeck.stride>.035);
       }else if(group==='banks')assert.ok(!deck);
     }
     assert.equal(steps,seeds.length*src.seconds*200);
     console.log(file,bare?'original arms':'learned',seeds.length,'runs including repeat,',steps,'solver steps,',stable,'upright completions');
   }finally{live.dispose();lab.dispose();withoutPressure?.dispose()}
 }
}
