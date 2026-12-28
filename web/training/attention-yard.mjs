// Actual 11-rig planner runs, with and without the optional attention policy.
import loadMujoco from '@mujoco/mujoco';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {attentionWeights} from '../src/attention.ts';
const [seeds='7,8,27,81',seconds='15',path='-']=process.argv.slice(2);
const weights=path==='-'?attentionWeights:JSON.parse(await readFile(path,'utf8')).weights;
if(!weights.length)throw Error('No neck policy loaded');
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const ticks=Math.round(Number(seconds)*50);
for(const fight of [false,true]){
 const h=new Horde(mj,assets,0,undefined,fight,0,true);
 if(!h.attention)throw Error('Needs live attention hook');
 const feat=h.attention;
 for(const seed of seeds.split(',').map(Number))for(const learned of [false,true]){
   h.reset(seed,false);feat.reset(learned?weights:[]);
   const records=feat.heads.map(()=>({up:0,visible:0,err:0,pitch:0,pitch2:0,roll:0,roll2:0,arrived:0,speed:0,low:false,falls:0,stood:0}));
   let travel=0;
   for(let k=0;k<ticks;k++){
     const {x,y}=h.player;
     h.tick();travel+=Math.hypot(x-h.player.x,y-h.player.y);
     for(let i=0;i<records.length;i++){
       const head=feat.heads[i],a=h.actors[i],r=records[i];
       head.sense();
       if(a.up){
         r.up++;
         if(r.low)r.stood++;
         r.low=false;
         const p=Math.asin(head.up),el=p/(p>0?.541:.575),az=Math.atan2(head.side,head.forward)/.733;
         if((a.id==='hoodie_premium'?Math.max(Math.abs(az),Math.abs(el)):Math.hypot(el,az))<=1)r.visible++;
         r.err+=Math.acos(Math.max(-1,Math.min(1,head.forward)));
         r.pitch+=head.pitch;r.pitch2+=head.pitch*head.pitch;
         r.roll+=head.roll;r.roll2+=head.roll*head.roll;
       }else if(!r.low){r.low=true;r.falls++}
       if(a.touching)r.arrived++;
       r.speed+=Math.hypot(a.vx,a.vy);
     }
   }
   assert.equal(h.pack.sims[0].warningCount(),0);
   assert.ok(h.pack.data.qpos.every(Number.isFinite)&&h.pack.data.qvel.every(Number.isFinite));
   const actors=records.map((r,i)=>{
     const sd=(a,b)=>Math.sqrt(Math.max(0,b/Math.max(1,r.up)-(a/Math.max(1,r.up))**2));
     return {id:h.actors[i].id,up:r.up/ticks,visible:r.visible/ticks,angle:r.err/Math.max(1,r.up)*180/Math.PI,
       speed:r.speed/ticks,arrived:r.arrived>0,falls:r.falls,stood:r.stood,roll:sd(r.roll,r.roll2),nod:sd(r.pitch,r.pitch2)};
   });
   const avg=k=>actors.reduce((s,r)=>s+r[k],0)/actors.length;
   console.log(JSON.stringify({fight,seed,learned,actors,travel,reached:h.reached.size,ramp:h.crossedRamp.size,climbs:h.climbs.length,
     visible:avg('visible'),up:avg('up'),angle:avg('angle'),speed:avg('speed'),nod:avg('nod'),roll:avg('roll'),
     falls:avg('falls')*actors.length,stood:avg('stood')*actors.length,...h.fight?.measure},(k,v)=>typeof v==='number'?+v.toFixed(5):v));
 }
 h.dispose();
}
