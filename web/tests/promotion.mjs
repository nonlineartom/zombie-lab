// Run in web/ with node tests/promotion.mjs [count=1000] [seconds=20] [seed=7] [forward|eyes|close|outclose|none] [delay=0] [batch=1]
// Uses the production controller, student, integrator and disk simulator. A
// moving THREE camera provides the renderer's actual sphere/frustum test.
// This measures CPU worker and packet costs only. No GPU, browser or network.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import loadMujoco from '@mujoco/mujoco';
import * as T from 'three';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {Promotion,applyPromotionFrame} from '../src/promotion.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {walkLocal} from '../src/promotionWalk.ts';
import {district} from '../src/district.ts';

const root=new URL('../public/',import.meta.url);
const [mj,assets,raw,student]=await Promise.all([loadMujoco(),
  loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),readFile(new URL('promotion.bin',root)),
  readFile(new URL('student.json',root),'utf8').then(JSON.parse)]);
const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
const crowd=Number(process.argv[2]??1000),seconds=Number(process.argv[3]??20),seed=Number(process.argv[4]??7);
const view=process.argv[5]??'forward',delay=Number(process.argv[6]??0),batch=Number(process.argv[7]??1);
assert.ok(delay>=0&&Number.isInteger(delay)&&batch>=1&&Number.isInteger(batch));
const combined=process.env.COMBINED==='1',defense=process.env.DEFENSE,late=process.env.AFTER_SWAP==='1';
const options={treads:true,near:Number(process.env.NEAR??11),travel:process.env.TRAVEL==='1',autoDefense:process.env.GUARD==='1'};
const h=new Horde(mj,assets,seed,undefined,combined,crowd,combined,student,combined,false,options),bind=h.binding();
const physical=bind.rigs.length;
assert.equal(physical,options.near);
assert.equal(h.student.stats().eligible,physical-5);
assert.equal(new Set(h.actors.map(a=>a.id)).size,physical);
const initialRig=id=>id<physical?h.cast.findIndex(r=>r.id===h.cast[id].id):(id-physical)%h.templates;
const init=performance.now(),p=new Promotion(h,bank),initMs=performance.now()-init;
const draw=new CrowdFlow(crowd-physical,seed,district,options.travel);
const {sims,data}=h.pack,dt=h.spec.control_dt;
h.reset(seed);p.reset(seed);
if(options.travel)assert.equal(h.navigator.flow,p.flow);
const initialContacts=data.contact;
for(let k=0;k<data.ncon;k++){
  const c=initialContacts.get(k),s=sims[0];
  const a=s.bodyRoot[s.geomBody[c.geom1]],b=s.bodyRoot[s.geomBody[c.geom2]];
  if(a>1&&b>1&&a!==b)assert.ok(c.dist>=-.0001,'Spawn overlap between bodies');
  c.delete();
}
initialContacts.delete();
const camera=new T.PerspectiveCamera(view.endsWith('close')?41:69,16/9,.035,350),matrix=new T.Matrix4();
const focus=new T.Vector3(),eye=new T.Vector3(),desired=new T.Vector3(),group=new T.Vector3();
const facing=new T.Vector3(1,0,0);
function cameraFor(frame,instant) {
  if(view==='none')return;
  const j=bind.player*3,at=frame.pos;
  eye.set(at[j],at[j+2]+1.62,-at[j+1]);
  group.setScalar(0);
  let sum=0;
  for(const rig of bind.rigs){
    const k=rig.root*3,x=at[k],y=at[k+1],z=at[k+2];
    const weight=1/(1+(Math.hypot(x-eye.x,y+eye.z)/5)**4);
    sum+=weight;group.addScaledVector(desired.set(x,z,-y),weight);
  }
  group.divideScalar(sum);
  if(view.startsWith('forward')){
    if(Math.hypot(frame.vx,frame.vy)>.25)facing.lerp(desired.set(frame.vx,0,-frame.vy).normalize(),1-Math.exp(-dt*3.5));
    const heading=desired.copy(facing).normalize();
    focus.copy(eye).addScaledVector(heading,3);focus.y-=.55;
    camera.position.copy(eye);
    if(view.endsWith('close')){camera.position.addScaledVector(heading,-3.5);camera.position.y+=1.25}
  }else if(view.endsWith('close')){
    const gap=Math.hypot(group.x-eye.x,group.z-eye.z);
    desired.copy(eye);desired.y-=.78;desired.lerp(group,Math.min(.33,1.35/Math.max(.01,gap)));
    focus.lerp(desired,instant?1:1-Math.exp(-dt*4));
    const reach=Math.cos(.29)*4.9;
    camera.position.copy(focus).add(desired.set(Math.sin(.43)*reach,Math.sin(.29)*4.9,Math.cos(.43)*reach));
  }else{
    desired.copy(group);desired.y+=.14;
    focus.lerp(desired,instant?1:1-Math.exp(-dt*2.85));
    camera.position.copy(eye);
  }
  camera.lookAt(focus);camera.updateMatrixWorld();
  return {clip:matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(),follow:-1};
}
const frustum=new T.Frustum(),sphere=new T.Sphere(new T.Vector3(),1.34);
function visible(x,y) {
  sphere.center.set(x,.9,-y);return frustum.intersectsSphere(sphere);
}
// Reconstruct a pelvis from the disk's actual shader phase and the two
// adjacent recorded offsets. Compare both directions of each transfer.
function proxyPosition(flow,i){
  const poses=p.loops[flow.rig[i]].poses;
  const turns=flow.phase[i]*poses.length,k=Math.floor(turns),u=turns-k;
  const a=poses[k%poses.length].q,b=poses[(k+1)%poses.length].q;
  const [dx,dy]=walkLocal(flow.rig[i],a[0]*(1-u)+b[0]*u,a[1]*(1-u)+b[1]*u);
  const yaw=flow.yaw[i],s=Math.sin(yaw),c=Math.cos(yaw);
  return {x:flow.x[i]+dx*c-dy*s,y:flow.y[i]+dx*s+dy*c};
}
function clearance(x,y,r,i,j){
  const f=p.flow;
  let gap=Infinity;
  for(let n=0;n<f.count;n++)if(n!==j)
    gap=Math.min(gap,Math.hypot(x-f.x[n],y-f.y[n])-f.radius[n]-r);
  for(let n=0;n<h.actors.length;n++)if(n!==i)
    gap=Math.min(gap,Math.hypot(x-h.actors[n].x,y-h.actors[n].y)-p.near[n].radius-r);
  return gap;
}
const control=[],handoff=[],snapshot=[],drawCost=[],swaps=[],events=[],clipHistory=[];
const hits=[];
let previousHit;
if(combined){
  const replace=h.replace.bind(h);
  h.replace=(i,id)=>{
    const combat=h.fight,fight=structuredClone(combat.stats()),metrics=structuredClone(combat.measure);
    const peers=()=>structuredClone(h.actors.flatMap((_,j)=>j===i?[]:[{
      arms:combat.arms[j],temperament:combat.temperament[j],mouthNext:combat.mouthNext[j],
      mouthLast:combat.mouthLast[j],holdoff:combat.holdoff[j],locked:combat.locked[j],
      attention:h.attention.heads[j].state,footing:h.footing.legs[j],pressure:h.footing.pressure[j],
    }]));
    const before=peers();
    assert.equal(combat.occupied(i),false);assert.equal(h.footing.occupied(i),false);
    replace(i,id);
    assert.deepEqual(peers(),before);assert.deepEqual(combat.measure,metrics);assert.deepEqual(combat.stats(),fight);
    assert.ok(h.attention.heads[i].state.every(x=>x===0));
    assert.ok(h.footing.legs[i].every(l=>l.out.every(x=>x===0)));
    assert.equal(h.footing.pressure[i],0);
    assert.ok(combat.arms[i].every(a=>!a.grip&&a.last===-1&&a.next===0&&a.signal.every(x=>x===0)));
    assert.equal(combat.mouthLast[i],-1);assert.equal(combat.occupied(i),false);
    let v=(seed^0xd17655c3)>>>0;
    for(let j=0;j<=id;j++)v=(Math.imul(v,1664525)+1013904223)>>>0;
    assert.equal(combat.temperament[i],v/4294967296*2-1);
  };
}
let previous=h.frame(),nearest=0,within=0,arriving;
const adopt=p.flow.adopt.bind(p.flow);
p.flow.adopt=(j,...args)=>{
  arriving=proxyPosition(p.flow,j);
  adopt(j,...args);
};
const before=performance.now();
for(let k=1;k<=Math.round(seconds/dt);k++){
  const lens=cameraFor(previous,k===1);
  clipHistory.push(lens);
  if(clipHistory.length>delay+1)clipHistory.shift();
  if((k-1)%batch===0)p.camera(clipHistory.length>delay?clipHistory[0]:undefined);
  frustum.setFromProjectionMatrix(matrix);
  const t=performance.now();
  const drive=view.startsWith('out')?{vx:2.3,vy:.2}:null;
  const ready=combined&&defense&&(!late||p.count>0)&&h.fight.stats().ready<=0&&h.fight.contacts.length>0;
  h.tick(ready?{...drive??{vx:0,vy:0,assist:true},[defense]:true}:drive);
  const u=performance.now();
  const q=data.qpos.slice(),v=data.qvel.slice();
  if(combined){
    const fight=h.fight,hit=fight.stats().event;
    if(hit&&hit!==previousHit){hits.push({...hit,id:p.ids[hit.i]});previousHit=hit}
    for(const c of fight.contacts)assert.ok(fight.occupied(c.i));
    for(let j=0;j<fight.arms.length;j++)for(const a of fight.arms[j]){
      if(a.grip)assert.ok(fight.occupied(j));
    }
  }
  const start=performance.now();
  p.step();
  const now=performance.now();
  previous=h.frame();const packet=p.frame();
  const next=performance.now();
  applyPromotionFrame(draw,packet);
  const end=performance.now();
  if(k>50){
    control.push(u-t);handoff.push(now-start);snapshot.push(next-now);drawCost.push(end-next);
  }
  if(p.event){
    const e={...p.event},{slot:i,proxy:j}=e,s=sims[i];
    swaps.push(now-start);events.push(e);
    assert.equal(initialRig(i),initialRig(e.inId));assert.equal(initialRig(i),initialRig(e.outId));assert.equal(packet.ids[i],e.inId);
    assert.equal(draw.rig[j],initialRig(i));
    assert.equal(new Set([...p.ids,...p.proxyIds]).size,crowd);
    assert.ok(e.approaching<=e.receding-2.1);assert.ok(e.margin>=1.8);
    assert.ok(e.floor>=-.015&&e.floor<=.005);
    assert.ok(h.actors[i].up&&!h.actors[i].touching&&!h.actors[i].supported);
    assert.ok(Math.hypot(h.actors[i].x-e.inX,h.actors[i].y-e.inY)<1e-6);
    const leaving=proxyPosition(draw,j);
    e.inError=Math.hypot(arriving.x-e.inX,arriving.y-e.inY);
    e.outError=Math.hypot(leaving.x-e.outX,leaving.y-e.outY);
    e.clearance=Math.min(clearance(e.inX,e.inY,p.near[i].radius,i,j),
      clearance(draw.x[j],draw.y[j],draw.radius[j],i,j));
    e.since=0;e.visibleIn=null;e.upAtOneSecond=null;
    assert.ok(e.inError<1e-5&&e.outError<1e-5);
    assert.ok(e.clearance>=0);
    for(const [x,y] of [[e.outX,e.outY],[e.inX,e.inY],[draw.x[j],draw.y[j]]])
      assert.equal(visible(x,y),false,'A visible zombie changed representation at '+h.time);
    // Every other joint and both the player's position and velocity must be
    // bit-exact, including free joints and passive wrist/ankle coordinates.
    q.set(data.qpos.subarray(s.rootQ,sims[i+1]?.rootQ??q.length),s.rootQ);
    v.set(data.qvel.subarray(s.rootV,sims[i+1]?.rootV??v.length),s.rootV);
  }
  for(const e of events)if(h.time-e.at>1e-5&&h.time-e.at<1.0001){
    const a=h.actors[e.slot],j=e.proxy;
    e.since+=1;
    if(e.visibleIn===null&&(visible(a.x,a.y)||visible(draw.x[j],draw.y[j])))e.visibleIn=h.time-e.at;
    if(e.since===1)e.firstStep=Math.hypot(a.x-e.inX,a.y-e.inY);
    if(e.since===50)e.upAtOneSecond=a.up;
  }
  assert.deepEqual(data.qpos,q);assert.deepEqual(data.qvel,v);
  assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
  const dist=h.actors.map(a=>Math.hypot(a.x-h.player.x,a.y-h.player.y));
  nearest+=Math.min(...dist);within+=dist.filter(d=>d<6).length;
}
const elapsed=performance.now()-before;
const summary=a=>a.length?{mean:a.reduce((sum,x)=>sum+x,0)/a.length,p95:[...a].sort((x,y)=>x-y)[Math.floor(.95*a.length)],max:Math.max(...a)}:null;
const report={crowd,physical,seed,seconds,view,delay,batch,events,position:h.player,contacts:h.contacts,
  combat:combined?{defense:defense??'none',afterSwap:late,hits,stats:h.fight.stats(),totals:h.fight.measure}:undefined,
  within6m:within*dt/seconds,nearest:nearest*dt/seconds,warnings:sims[0].warningCount(),
  steps:p.steps,transferBytes:p.frame().packed.byteLength+p.frame().ids.byteLength,
  scratch:{arena:Number(p.check.data.narena),peak:Number(p.check.data.maxuse_arena),
    model:Number(p.check.model.nbuffer),data:Number(p.check.data.nbuffer),warnings:p.check.sims[0].warningCount()},
  per20ms:{horde:summary(control),flowAndHandoffs:summary(handoff),packBoth:summary(snapshot),copyDisplay:summary(drawCost),swapFrames:summary(swaps)},
  initMs,elapsed,student:h.student.stats()};
assert.equal(report.warnings,0);assert.equal(report.scratch.warnings,0);
assert.equal(report.student.decisions,physical*h.ticks);
assert.ok(!report.student.failed&&report.student.compact>0);
if(view==='none')assert.equal(events.length,0);
if(process.env.EXPECT_SWAP)assert.ok(events.length>0,'Expected at least one real handoff');
console.log(JSON.stringify(report,null,2));
p.dispose();h.dispose();
