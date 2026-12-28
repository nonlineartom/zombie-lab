// Optional verification for an unpublished take. The two public fixtures
// are separately checked in tests/incline.mjs.
import assert from 'node:assert/strict';
import {Incline} from '../src/incline.ts';
import {resources} from './evaluate.mjs';
import {palmsLab} from './palms-lab.mjs';
import {read} from './palms-pool.mjs';
const file=process.argv[2]??'teen-five';
const cfg=await read(file+'-live'),src=await read(file);
const [mj,assets]=await resources();
for(const bare of [false,true]){
 const w=new Incline(mj,assets,cfg,bare),lab=await palmsLab(src);
 const ref=lab.reset({...src,audit:true,omitArms:bare});
 try{
   w.reset();
   assert.deepEqual(w.binding(),lab.binding);
   for(let k=0;k<Math.round(cfg.seconds*50);k++){
     w.tick();ref.tick();
     const a=ref.report,{palm,pile,...frame}=w.frame();
     assert.deepEqual(w.pack.data.qpos,ref.pack.data.qpos);
     assert.deepEqual(w.pack.data.qvel,ref.pack.data.qvel);
     assert.equal(w.pack.sims[0].groundZ,ref.pack.sims[0].groundZ);
     assert.equal(palm.peak,Math.max(...a.span));
     assert.equal(palm.load,a.handNow[0]+a.handNow[1]);
     assert.equal(palm.lift,a.riseOnHand);
     assert.deepEqual(frame,ref.frame());
     assert.deepEqual(pile,{loaded:a.plants,steps:a.deckSteps,box:cfg.height,z:a.peakAltitude,
       standing:a.deckRun>0,longest:a.longest*w.spec.physics_dt,fall:a.fall});
   }
   assert.equal(ref.report.initial,0);
   assert.equal(ref.report.external,0);
   assert.ok(ref.report.excess<1e-6);
   console.log(file,bare?'bare':'full',w.ticks*4,'solver steps',w.frame().pile,w.trial.strike);
 }finally{lab.dispose();w.dispose()}
}
