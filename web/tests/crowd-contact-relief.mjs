// Focused reproductions of rare heavy-traffic failures. Stage each case at
// the solver boundary where it first became invalid, without a full replay.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {groundedHeight} from '../src/groundPose.ts';
import {knockTiming} from '../src/knockPose.ts';
import {canStep} from '../src/crowdContacts.ts';

const result={};
const dt=1/30;
const empty={a:new Int32Array(0),b:new Int32Array(0),count:0};
const setup=(rig,base,walker)=>{
  const f=new CrowdFlow(3,79,[],true,true);
  new Knockdowns(f);
  f.rig.set([rig,base,walker]);
  f.adopt(0,0,0,0,0,0,0);
  f.adopt(1,.26,-.25,0,0,0,0);
  f.adopt(2,-.46,0,0,0,0,0);
  f.knockdown.set([1.3666667,1.92999,-1]);
  f.supportBase[0]=1;f.mobility[0]=f.mobility[1]=0;
  f.recovering[1]=1;
  return [f,f.constraints.relief];
};
const attach=(f,relief)=>{
  const [age,base]=f.knockdown;
  f.floorHeight[1]=groundedHeight(f.rig[1],f.knockSide[1]);
  f.z[0]=relief.clearance(f,0,1);
  f.floorHeight[0]=groundedHeight(f.rig[0],f.knockSide[0])+f.z[0];
  relief.stack.set(0,{base:1,x:f.x[0],y:f.y[0],upper:age,lower:base});
};
const finish=(f,relief,x=f.x.slice(),y=f.y.slice(),wasLow=Uint8Array.of(1,1,0))=>{
  relief.finish(f,dt,x,y,wasLow,new Float64Array(),new Float64Array(),.004,empty,empty,empty);
};

// Reproduce a partial .072 m arc correction at the edge of a crate.
// Repeat on both sides of each axis with the same contact configuration.
for(let flip=0;flip<=1;flip++)for(const u of [-1,1])for(const v of [-1,1]){
  const move=(a,b)=>flip?[v*b,u*a]:[u*a,v*b];
  const [x,y]=move(19,12),[w,d]=flip?[2.4,3]:[3,2.4];
  const f=new CrowdFlow(1,8,[{x,y,w,d}],true,true),c=f.constraints;
  [f.x[0],f.y[0]]=move(20.0933,10.46999);
  const ox=f.x[0],oy=f.y[0];
  c.owner=Float64Array.of(...move(20.719643,12.25602),.224,0,0,
    ...move(19.770133,9.814),.404,0,0,...move(21.27,12.2),.404,0,0);
  c.fixed.add(0,5);
  assert.ok(c.untangle(f),'expected a legal arc');
  const wall=Math.min(w*.5+f.radius[0]-Math.abs(f.x[0]-x),d*.5+f.radius[0]-Math.abs(f.y[0]-y));
  const movement=Math.hypot(f.x[0]-ox,f.y[0]-oy);
  const owner=Math.hypot(f.x[0]-c.owner[5],f.y[0]-c.owner[6])-f.radius[0]-c.owner[7];
  assert.ok(wall<=0 && movement>0 && movement<=.07201 && owner>=0,JSON.stringify({wall,movement,owner}));
  result.wall??={cases:0,slideMm:movement*1e3,ownerGapMm:owner*1e3};
  result.wall.cases++;
}

// A falling actor briefly occupies an upright neighbor's origin during
// projection. Its own position can be restored by loading the low support.
for(const a of [0,1]){
  const b=1-a,[f,r]=setup(5,5,5);
  f.x[a]=0;f.x[b]=.766;f.x[2]=.91;f.y.fill(0);
  f.knockdown[a]=-1;f.knockdown[b]=dt;f.knockdown[2]=1.2;
  f.knockSide.fill(0);f.knockYaw.fill(0);f.supportBase.fill(-1);f.recovering.fill(0);
  f.floorHeight[2]=groundedHeight(5,0);
  const ox=f.x.slice(),oy=f.y.slice();
  f.x[a]=-.835;f.x[b]=0;
  finish(f,r,ox,oy,Uint8Array.of(0,0,1));
  const step=Math.hypot(f.x[a],f.y[a]);
  assert.ok(step<.10,'excessive move '+step);
  assert.equal(f.supportBase[b],2);
  assert.equal(f.x[2],ox[2]);assert.equal(f.y[2],oy[2]);
  assert.ok(Math.hypot(f.x[a]-f.x[b],f.y[a]-f.y[b])>=f.radius[a]+f.radius[b]);
  result['order'+a]={stepMm:step*1e3};
}
assert.deepEqual(result.order0,result.order1);

// The landing height enters the first contact rebuild before any walkers
// decide whether they can step across the newly settled upper body.
{
  const [f,r]=setup(6,8,6);
  f.knockdown[0]=knockTiming(6).fall;
  f.knockYaw.set([22*Math.PI/12,13*Math.PI/12,0]);
  attach(f,r);
  const measured=f.floorHeight[0];
  f.z[0]=0;f.floorHeight[0]=groundedHeight(6,0);
  assert.ok(f.floorHeight[0]<measured);
  r.landing(f,Uint8Array.of(0,1,0));
  assert.ok(Math.abs(f.floorHeight[0]-measured)<1e-6);
  result.landingMm=measured*1e3;
}

// Contact relief can find a new base *after* the initial solve, so the
// upper body that used to be walkable may suddenly be a solid obstacle.
{
  const [f,r]=setup(0,5,6);
  f.x.set([0,.25,-.535]);f.y.fill(0);f.supportBase.fill(-1);
  f.knockdown[0]=.8;f.floorHeight.set([.42,.42,0]);
  f.knockYaw.fill(0);f.knockSide.fill(0);
  const x=f.x.slice(),y=f.y.slice();
  assert.ok(canStep(f,2,0));
  f.x[0]+=.1;
  finish(f,r,x,y,Uint8Array.of(0,1,0));
  assert.equal(f.x[1],x[1]);assert.equal(f.y[1],y[1]);
  assert.equal(f.supportBase[0],1);
  assert.ok(!canStep(f,2,0)&&f.floorHeight[0]>.48);
  const gap=Math.hypot(f.x[0]-f.x[2],f.y[0]-f.y[2])-f.radius[0]-f.radius[2];
  assert.ok(gap>=0);
  result.newBaseGapMm=gap*1e3;
}

// A settled pair's breathing loop crosses the 48 cm threshold while
// a walker is in contact. Hold only while loaded, then resume the loop.
{
  const [f,r]=setup(6,8,6);
  f.knockSide.fill(0);f.knockYaw.set([22*Math.PI/12,13*Math.PI/12,0]);
  attach(f,r);
  const h=f.floorHeight[0],age=f.knockdown[0];
  assert.ok(canStep(f,2,0));
  f.knockdown[0]+=dt;
  const next=groundedHeight(6,0)+r.clearance(f,0,1);
  assert.ok(next>.48);
  finish(f,r);
  assert.ok(canStep(f,2,0));
  assert.equal(f.knockdown[0],age);
  assert.ok(f.z[0]+.00001>=r.clearance(f,0,1));
  f.x[2]=-2;f.knockdown[0]+=dt;
  finish(f,r);
  assert.ok(f.knockdown[0]>age && !canStep(f,2,0));
  result.stack={loadedMm:h*1e3,unloadedMm:f.floorHeight[0]*1e3};
}

// When a walker with a 40 cm step is on a 42 cm support, dismount
// before standing. Float32 rounding at the edge must not freeze recovery.
{
  const [f,r]=setup(3,1,6);
  f.x.set([.16,0,-3]);f.y.fill(0);f.knockSide.fill(0);f.knockSide[1]=2;
  f.knockYaw.fill(0);
  const {fall,rest,rise}=knockTiming(3);
  f.knockdown.set([fall+rest+rise-.8,1.91999,-1]);
  attach(f,r);f.floorHeight[0]=0;
  let max=0,i=0;
  for(;i<75&&f.supportBase[0]>=0;i++){
    const x=f.x[0],y=f.y[0];
    f.step(dt,10,10);
    max=Math.max(max,Math.hypot(f.x[0]-x,f.y[0]-y));
    assert.equal(f.x[1],0);assert.equal(f.y[1],0);
  }
  assert.ok(i<75 && max<.10,JSON.stringify({i,max}));
  assert.equal(f.knockdown[0],-1);
  assert.ok(Math.hypot(f.x[0],f.y[0])>=f.radius[0]+f.radius[1]);
  result.dismount={ticks:i,maxStepMm:max*1e3};
}

// A landing inside a three-body pocket can still overlap two anchors at
// the end of projection. Recover the newcomer before locking the footprint.
for(const reverse of [false,true]){
  const f=new CrowdFlow(4,7,[],true,true),r=f.constraints.relief;
  const pocket=[[0,0,0,.8],[9,.693125,.099639,2.12999],[7,-.228194,.72549,2.00999],[1,-.494142,-.482092,1.91999]];
  for(const [i,[rig,x,y,age]] of pocket.entries()){
    f.rig[i]=rig;f.adopt(i,x,y,0,0,0,0);
    f.knockdown[i]=age;f.floorHeight[i]=groundedHeight(rig,0);
  }
  const x=f.x.slice(),y=f.y.slice(),radius=f.radius.slice(),prior=Uint8Array.of(0,1,1,1);
  const a=Int32Array.of(0,0,0),b=Int32Array.of(1,2,3);
  const pairs=reverse?{a:b,b:a,count:3}:{a,b,count:3};
  f.x[0]=.013615;f.y[0]=.008312;
  r.finish(f,dt,x,y,prior,new Float64Array(),new Float64Array(),.004,empty,pairs,empty);
  assert.deepEqual(f.radius,radius);
  assert.deepEqual(f.x.slice(1),x.slice(1));assert.deepEqual(f.y.slice(1),y.slice(1));
  const gap=Math.min(...Array.from(b,i=>Math.hypot(f.x[0]-x[i],f.y[0]-y[i])-radius[0]-radius[i]));
  assert.ok(gap>=0,'anchor intrusion '+gap);
  assert.ok(Math.hypot(f.x[0],f.y[0])<.001);
  result.landingGapMm=gap*1e3;
}

// A pair of roots can push a walker from outside the 205 mm wall halo
// into a container. Include a trailing, clear root in both sweep orders.
for(const reverse of [false,true])for(const sign of [-1,1]){
  const f=new CrowdFlow(1,8,[{x:0,y:0,w:2,d:4}],true,true),c=f.constraints;
  f.adopt(0,sign*1.56,0,0,0,0,0);
  const near={x:sign*(reverse?1.89:2.44),y:.08,radius:.4};
  c.begin(f,dt,sign*(reverse?2.44:1.89),.08,[near]);
  c.build(f);
  assert.equal(c.fixed.count,2);
  assert.equal(c.walls.count,0);
  c.sweep(f,reverse,.0004);
  const gap=sign*f.x[0]-1-f.radius[0];
  assert.ok(gap>=0&&gap<.0001,'root push crossed the wall by '+(-gap));
  assert.equal(c.walls.count,0,'keep temporary contacts local to the sweep');
  result.rootGapMm=gap*1e3;
}

// A falling office worker is squeezed between a low articulated
// support, two moving torsos and a resting walker (6,000, start 81).
// The first contact iteration has already tried the 17.2 cm envelope.
{
  const f=new CrowdFlow(2,81,[],true,true),c=f.constraints;
  f.adopt(0,0,0,0,0,0,0);f.adopt(1,.177705,.505758,0,0,0,0);
  f.radius[0]=.182333;f.knockdown.set([.467,1.7]);f.floorHeight[1]=.42;
  f.mobility.fill(0);
  const x=f.x.slice(),y=f.y.slice();
  f.nearBodies=[[-.497870,.001314],[-.055648,-.650018],[.468168,-.114924]]
    .map(([x,y])=>({x,y,radius:.4,trunk:.324}));
  f.nearBodies[0].ground={top:.44958};
  const fixed={count:1,a:Int32Array.of(0),b:Int32Array.of(5)};
  c.begin(f,dt,4,4,f.nearBodies);
  f.x[0]=-.116933;f.y[0]=-.008318;
  c.relief.finish(f,dt,x,y,c.wasLow,c.owner,c.hardRadius,.004,empty,empty,fixed);
  assert.equal(f.x[1],x[1]);assert.equal(f.y[1],y[1]);
  assert.ok(f.radius[0]>=.15&&f.radius[0]<.172);
  for(const a of f.nearBodies){
    assert.ok(a.radius>=a.trunk);
    assert.ok(Math.hypot(f.x[0]-a.x,f.y[0]-a.y)+.00001>=f.radius[0]+a.radius);
  }
  assert.ok(Math.hypot(f.x[0]-f.x[1],f.y[0]-f.y[1])>=f.radius[0]+f.radius[1]);
  result.fallingRadiusMm=f.radius[0]*1000;
}
console.log(JSON.stringify(result));
