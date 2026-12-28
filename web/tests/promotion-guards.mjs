// Discover the first naturally occurring seed-16 opportunity and replay it.
// The probes only veto a valid exchange. No artificial poses are committed.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import loadMujoco from '@mujoco/mujoco';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {Promotion,applyPromotionFrame} from '../src/promotion.ts';
import {Interaction} from '../src/interaction.ts';
import {Footing} from '../src/footing.ts';

const root=new URL('../public/',import.meta.url);
const [mj,assets,raw,student]=await Promise.all([loadMujoco(),
  loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),readFile(new URL('promotion.bin',root)),
  readFile(new URL('student.json',root),'utf8').then(JSON.parse)]);
const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
const seed=Number(process.argv[2]??16),h=new Horde(mj,assets,seed,undefined,true,1000,true,student,true,false,{treads:true}),bind=h.binding();
for(const options of [{crowd:0},{crowd:0,fight:{}},{trial:{}}]){
  assert.throws(()=>new Promotion({...h,...options},bank),/large-crowd/);
}
assert.throws(()=>new Promotion(h,new ArrayBuffer(8)),/Rebuild/);
const p=new Promotion(h,bank),f=p.flow;
let opportunity;
assert.throws(()=>applyPromotionFrame(f,{packed:new Float32Array(5)}),/count/);
const cam=new T.PerspectiveCamera(69,16/9,.035,350),matrix=new T.Matrix4();
const point=new T.Vector3(),facing=new T.Vector3();
const packet=()=>{
  cam.updateMatrixWorld();
  return {clip:matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(),follow:-1};
};
const checked=[];
function probe({slot:i,proxy:j}){
  const s=h.pack.sims[i],a=h.actors[i],mobility=f.mobility.slice();
  f.mobility.fill(0);f.mobility[j]=mobility[j];
  const count=p.count,q=h.pack.data.qpos.slice(),v=h.pack.data.qvel.slice(),packed=p.frame().packed;
  const check=(name)=>{
    p.consider();
    assert.equal(p.count,count,name);assert.equal(p.event,undefined,name);
    assert.deepEqual(h.pack.data.qpos,q,name);assert.deepEqual(h.pack.data.qvel,v,name);
    checked.push(name);
  };
  // Isolate the known opportunity from all other slots.
  const hold=p.hold.slice();p.hold.fill(Infinity);p.hold[i]=hold[i];
  const follow=p.follow,view=p.view;
  p.follow=i;check('following this rig');p.follow=follow;
  cam.lookAt(a.x,.9,-a.y);p.camera(packet());check('visible leaving body');p.view=view;
  cam.lookAt(f.x[j],.9,-f.y[j]);p.camera(packet());check('visible entering disk');p.view=view;
  a.touching=true;check('touching player');a.touching=false;
  a.supported=true;check('standing on another body');a.supported=false;
  a.up=false;check('fallen');a.up=true;
  s.out=1;check('stunned');s.out=0;
  s.stirring=true;check('recovering');s.stirring=false;
  p.hold[i]=h.time+.4;check('cooldown');p.hold[i]=hold[i];
  const k=(j+1)%f.count,x=f.x[k],y=f.y[k],rig=f.rig[j];
  f.x[k]=f.x[j];f.y[k]=f.y[j];check('disk in crowd');f.x[k]=x;f.y[k]=y;
  f.rig[j]=(rig+1)%11;check('rig mismatch');f.rig[j]=rig;
  f.knockdown[j]=.32;check('falling');f.knockdown[j]=-1;
  f.stepOver[j]=k;check('crossing a grounded body');f.stepOver[j]=-1;
  f.stepNear[j]=0;check('crossing a physical body');f.stepNear[j]=-1;
  f.steps.stepHip[j]=.031;check('unsettled foot placement');f.steps.stepHip[j]=0;
  const yaw=f.yaw[j];f.yaw[j]+=Math.PI;check('moving away');f.yaw[j]=yaw;
  // Attach inactive layers only for these veto probes. No extra solver tick
  // occurs. Every probe starts at the same otherwise valid opportunity.
  const liveFight=h.fight,liveFooting=h.footing;
  const fight=h.fight=new Interaction(h.pack),footing=h.footing=new Footing(h.pack);
  const t=h.pack.data.time;
  function veto(name,setup){
    fight.reset(seed);
    setup(fight.arms[i][0]);
    assert.ok(fight.occupied(i),name);
    assert.throws(()=>fight.replace(i,j+11,seed),/engaged/,name);
    check(name);
  }
  try{
    veto('lunge signal',arm=>arm.signal[0]=.2);
    veto('active grip',arm=>arm.grip={i,bearing:true});
    veto('last-step contact',()=>fight.contacts=[{i}]);
    veto('recent hand impact',arm=>arm.last=t-.1);
    veto('recent mouth impact',()=>fight.mouthLast[i]=t-.1);
    veto('grip recovery',arm=>arm.next=t+.1);
    veto('hand cooldown',()=>fight.locked[i]=t+.1);
    veto('mouth cooldown',()=>fight.mouthNext[i]=t+.1);
    veto('defense cooldown',()=>fight.holdoff[i]=t+.1);
    veto('parry target',()=>{fight.guard=t+.1;fight.defended=i});
    veto('shove target',()=>{fight.push=t+.1;fight.defended=i});
    veto('loaded palm',()=>fight.press={i});
    veto('hit being shown',()=>fight.event={i,t:t-.75});
    fight.reset(seed);
    footing.legs[i][0].out[0]=.1;check('climb response');footing.replace(i);
    footing.pressure[i]=.15;check('remembered foot load');footing.replace(i);
    // A second character can be mid-attack while a free slot changes owner.
    // Its grips, damage, input cooldown and defense must be untouched.
    const other=i===2?1:2;
    fight.arms[other][0].grip={i:other,bearing:true};fight.loaded=fight.hands=1;
    fight.measure.damage=12;fight.measure.latches=1;fight.guard=t+.1;fight.cooldown=t+.3;
    fight.defended=other;fight.event={kind:'hand',i:other,t,damage:12};
    const otherState=()=>structuredClone({arms:fight.arms[other],stats:fight.stats(),defended:fight.defended});
    const peer=otherState(),temperament=fight.temperament[i];
    fight.replace(i,j+11,seed);assert.deepEqual(otherState(),peer);
    fight.replace(i,i,seed);assert.equal(fight.temperament[i],temperament);
    assert.deepEqual(otherState(),peer);checked.push('unrelated active grip and defense preserved');
  }finally{fight.dispose();h.fight=liveFight;h.footing=liveFooting;}
  // Check wall and player collision on the scratch copy only.
  const test=p.check,trial=test.data.qpos;
  for(const [name,x,y] of [['player cylinder',h.player.x,h.player.y],['container',-12,5]]){
    trial.set(q);trial[s.rootQ]=x;trial[s.rootQ+1]=y;
    mj.mj_fwdPosition(test.model,test.data);
    assert.equal(p.support(test.data,i),-Infinity,name);checked.push(name);
  }
  p.hold.set(hold);f.mobility.set(mobility);
  assert.deepEqual(p.frame().packed,packed);
  assert.deepEqual(h.pack.data.qpos,q);assert.deepEqual(h.pack.data.qvel,v);
}
const consider=p.consider.bind(p);
let probing=false;
p.consider=()=>{
  if(!probing&&!checked.length&&opportunity&&h.ticks===opportunity.tick){
    probing=true;probe(opportunity.event);probing=false;
  }
  consider();
};
function run(){
  h.reset(seed);p.reset(seed);facing.set(1,0,0);
  assert.equal(p.frame().count,0);assert.deepEqual([...p.frame().ids],h.actors.map((a,k)=>k));
  for(let k=0;k<1250&&!p.count;k++){
    const frame=h.frame(),b=bind.player*3,dt=h.spec.control_dt;
    if(Math.hypot(frame.vx,frame.vy)>.25)facing.lerp(point.set(frame.vx,0,-frame.vy).normalize(),1-Math.exp(-dt*3.5));
    cam.position.set(frame.pos[b],frame.pos[b+2]+1.62,-frame.pos[b+1]);
    const target=point.copy(facing).normalize().multiplyScalar(3).add(cam.position);target.y-=.55;
    cam.lookAt(target);
    p.camera(packet());h.tick();p.step();
  }
  assert.equal(p.count,1);assert.equal(h.pack.sims[0].warningCount(),0);
  return {tick:h.ticks,event:p.event,ids:p.frame().ids,packed:p.frame().packed,q:h.pack.data.qpos.slice(),v:h.pack.data.qvel.slice()};
}
const first=opportunity=run(),second=run();
assert.ok(checked.length>=30);
assert.deepEqual(first,second,'Reset, rejected proposals or probe changed replay');
console.log(JSON.stringify({checked,deterministic:true,staleBankRejected:true,classicModesBlocked:true,event:first.event},null,2));
p.dispose();h.dispose();
