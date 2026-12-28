// Explicit geometry probes for the two contact layers. These controlled
// starts exercise the solver separately from the chance of losing balance.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {canStep,canStepNear} from '../src/crowdContacts.ts';
import {Knockdowns} from '../src/knockdowns.ts';
const dt=1/30;
function scene(rig=5,base=0,z=.35,fast=true){
  const f=new CrowdFlow(2,58,[],true,fast);
  f.rig[0]=rig;f.rig[1]=base;
  f.adopt(0,-1.4,0,.94,0,0,.33);
  f.adopt(1,0,0,0,0,0,.6);
  f.mobility[1]=0; f.knockdown[1]=1.3; f.knockYaw[1]=Math.PI/2;
  f.floorHeight[1]=z;
  return f;
}
function run(f){
 let best=0,min=Infinity,before=0,across=0,n=0,standing=0,left=0,right=0;
 for(let k=0;k<150;k++){
  const prev=f.x[0];f.step(dt,3,0);
  assert.equal(f.x[1],0);assert.equal(f.y[1],0);
  const range=Math.hypot(f.x[0],f.y[0]);
  min=Math.min(min,range);
  if(f.stepOver[0]===1){
    best=Math.max(best,f.stepLoad[0]);across+=(f.x[0]-prev)/dt;n++;
    assert.ok(f.stepHeight[0]>0&&f.stepLoad[0]<=1);
    left=Math.max(left,f.steps.stepLeft[0]);right=Math.max(right,f.steps.stepRight[0]);
  }else if(f.x[0]<-.85){
    before+=(f.x[0]-prev)/dt;standing++;
  }
 }
 return {x:f.x[0],y:f.y[0],best,min,before:before/standing,across:across/Math.max(1,n),n,left,right};
}
const crossing=run(scene());
assert.deepEqual(crossing,run(scene(5,0,.35,false)));
assert.ok(crossing.x>1&&crossing.best>.75&&crossing.across<crossing.before);
assert.ok(crossing.left>.16&&crossing.right>.16);
const blocked=run(scene(5,10,.57));
assert.equal(blocked.n,0);assert.ok(blocked.min>.8);
const crawler=run(scene(4,2,.2));
assert.equal(crawler.n,0);
const high=scene(8,1,.45);
assert.ok(canStep(high,0,1));high.rig[0]=0;assert.ok(!canStep(high,0,1));
// A player or near-physics root crossing the floor must delay recovery
// without displacing the low body, even if a stale push velocity is present.
const pinned=scene();
pinned.pushX[1]=2;pinned.pushY[1]=-1;pinned.recovering[1]=1;
pinned.adopt(0,-4,0,0,0,0,.2);
for(let i=0;i<18;i++){
  pinned.step(dt,i<9?0:3,0,[{x:i<9?3:0,y:0,radius:.65}]);
  assert.equal(pinned.occupied[1],1);assert.equal(pinned.occupiedNear[1],1);
  assert.equal(pinned.x[1],0);assert.equal(pinned.y[1],0);
}
pinned.step(dt,3,0);assert.equal(pinned.occupied[1],0);assert.equal(pinned.occupiedNear[1],0);
// A fresh fall and repeated impulse cannot punt a previously settled body.
const impact=scene();impact.adopt(0,-.46,.12,0,0,0,.5);
impact.knockdown[0]=.3;impact.mobility[0]=0;impact.pushX[0]=1;
for(let i=0;i<40;i++){
  if(i===10)impact.floorHeight[0]=.3;
  impact.step(dt,3,0);
  assert.equal(impact.x[1],0);assert.equal(impact.y[1],0);
  assert.ok(Math.hypot(impact.x[0],impact.y[0])>=impact.radius[0]+impact.radius[1]-.001);
}
// A direct collapse over another body should bear on it vertically. Use
// the normal timing, clearance and recovery observer after the initial fall.
const layered=scene();layered.adopt(0,-.15,.12,0,0,0,.5);
layered.knockdown[0]=.001;layered.mobility[0]=0;layered.pushX[0]=1;
new Knockdowns(layered);
let loaded=0,peakLift=0,peakHeight=0,baseClear=false;
for(let n=0;n<140;n++){
  layered.step(dt,3,0);
  if(layered.supportBase[0]===1){
    assert.equal(layered.x[1],0);assert.equal(layered.y[1],0);
    assert.ok(layered.floorHeight[1]>0&&layered.recovering[1]!==2);
    peakLift=Math.max(peakLift,layered.z[0]);
    peakHeight=Math.max(peakHeight,layered.floorHeight[0]);
    if(layered.z[0]>.02)loaded++;
  }else if(loaded)baseClear=true;
}
assert.ok(loaded>12&&peakLift>.15&&peakHeight>.48&&baseClear);
assert.equal(layered.z[0],0);assert.equal(layered.supportBase[0],-1);
assert.equal(layered.knockdown[0],-1);
const clear=scene();clear.adopt(0,-.01,0,1,0,0,.3);clear.recovering[1]=1;
let checked=0;
for(let i=0;i<140;i++){clear.step(dt,3,0);if(clear.occupied[1])checked++}
assert.ok(checked>0&&checked<140);
clear.adopt(1,4,0,1,0,0,.15);assert.equal(clear.floorHeight[1],0);assert.equal(clear.recovering[1],0);
clear.reset(58);assert.ok(clear.stepOver.every(j=>j===-1));
// A grounded full-physics rig supplies its current tread. Its root remains
// untouched and short walkers still treat high torsos as obstacles.
function fullGround(top,custom,fast=true){
  const f=new CrowdFlow(1,58,[],true,fast);
  f.rig[0]=5;f.adopt(0,-1.4,0,.94,0,0,.33);
  let calls=0,left=0,right=0,contacts=0,min=Infinity,load=0;
  const ground={ax:0,ay:-.6,bx:0,by:.6,r:.22,top};
  if(custom)ground.height=function(x,y,c,s,span,width,margin){
    calls++;return Math.abs(x)<this.r+span&&Math.abs(y)<.55+width?.23:0;
  };
  const near=[Object.freeze({x:0,y:0,radius:.4,ground:Object.freeze(ground)})];
  for(let k=0;k<150;k++){
    f.step(dt,3,0,near);min=Math.min(min,Math.hypot(f.x[0],f.y[0]));
    if(f.stepNear[0]===0){
      contacts++;assert.equal(f.stepOver[0],-1);load=Math.max(load,f.stepLoad[0]);
    }
    left=Math.max(left,f.steps.stepLeft[0]);right=Math.max(right,f.steps.stepRight[0]);
  }
  return {x:f.x[0],min,calls,left,right,contacts,load};
}
const full=fullGround(.35,true),capsule=fullGround(.35,false),tall=fullGround(.54,true);
assert.deepEqual(full,fullGround(.35,true,false));
assert.ok(full.x>1&&full.load>.9&&full.calls>10&&full.left>.15&&full.right>.15);
assert.ok(capsule.x>1&&capsule.left>full.left&&capsule.right>full.right);
assert.ok(tall.min>.71&&!tall.calls&&!tall.contacts&&!tall.left&&!tall.right);
// A physical torso rises just as a foot arrives above the centre. Existing
// contact should end smoothly without allowing a fresh step at this height.
function stepOff(rig,top,fast=true){
  const f=new CrowdFlow(1,58,[],true,fast);
  f.rig[0]=rig;f.adopt(0,-1.4,0,.94,0,0,.33);
  const ground={ax:0,ay:-.6,bx:0,by:.6,r:.22,top:.34};
  const near=[{x:0,y:0,radius:.4,ground}];
  let active=false,continued=0,peak=0;
  for(let k=0;k<110;k++){
    const x=f.x[0],y=f.y[0];
    if(!active&&x>-.1&&f.stepNear[0]===0){active=true;ground.top=top}
    f.step(dt,3,0,near);
    if(!active)continue;
    peak=Math.max(peak,Math.hypot(x-f.x[0],y-f.y[0]));
    if(f.stepNear[0]===0){
      assert.equal(f.priorNear[0],0);continued++;
      assert.equal(canStepNear(f,0,{...ground}),false);
    }else{
      assert.ok(Math.hypot(f.x[0],f.y[0])>=f.radius[0]+.4-.001);
    }
  }
  assert.ok(peak<.11001&&continued>0&&continued<20);
  assert.equal(f.stepNear[0],-1);assert.equal(f.priorNear[0],-1);
  assert.equal(canStepNear(f,0,ground),false);
  f.priorNear[0]=0;f.adopt(0,0,0,0,0,0,0);assert.equal(f.priorNear[0],-1);
  f.priorNear[0]=0;f.reset(1);assert.equal(f.priorNear[0],-1);
  return {rig,top,continued,peak};
}
// Both feet can straddle two different bodies. A higher second surface
// takes the load just as the first torso begins to rise. Reversing the
// owners must leave the same exit open. Expose no high step to a new rig.
function straddle(reverse){
  const f=new CrowdFlow(1,58,[],true,true);
  f.rig[0]=7;f.adopt(0,.05,0,.78,0,0,.50);
  const low={ax:0,ay:-.53,bx:0,by:.53,r:.21,top:.39};
  const other={...low,ax:.36,bx:.36,r:.30,top:.45};
  const near=[{x:0,y:0,radius:.4,ground:low},{x:.36,y:0,radius:.4,ground:other}];
  if(reverse)near.reverse();
  f.step(dt,3,0,near);
  assert.equal(near[f.stepNear[0]].ground,other);
  low.top=.51;low.forecast=.57;
  let peak=0;
  for(let n=0;n<45;n++){
    const x=f.x[0],y=f.y[0];f.step(dt,3,0,near);
    peak=Math.max(peak,Math.hypot(x-f.x[0],y-f.y[0]));
    if(!n){
      assert.ok(canStepNear(f,0,low));
      assert.equal(near[f.priorNear[0]].ground,low);
      assert.ok(!canStepNear(f,0,{...low}));
    }
  }
  assert.ok(peak<=.111&&f.x[0]>.76);
  assert.ok(!canStepNear(f,0,low));
  low.top=.38;f.adopt(0,.05,0,0,0,0,.5);f.step(dt,3,0,near);
  f.adopt(0,2,0,0,0,0,.5);low.top=.51;
  f.treads.begin(f);assert.ok(!canStepNear(f,0,low));
  return peak;
}
// When both midfeet release in a packed step the rising surface can
// still load the heel or toe, but a hole below the feet must unload it.
{
  const f=new CrowdFlow(1,58,[],true,true);
  f.rig[0]=8;f.adopt(0,.02,0,.6,0,0,.1);
  let height=.45;
  const ground={ax:-.6,bx:.6,ay:0,by:0,r:.21,top:height,height:()=>height};
  f.step(dt,3,0,[{x:0,y:0,radius:.4,ground}]);
  assert.equal(f.stepNear[0],0);
  const s=f.steps;
  s.leftPlant.clear(0);s.rightPlant.clear(0);
  s.stepHip[0]=.29;s.stepLeft[0]=.499;s.stepRight[0]=.49;
  ground.top=height=.512;
  let bearing=0;
  for(let k=0;k<24;k++){f.phase[0]=k/24;bearing=Math.max(bearing,s.bodyWeight(f,0))}
  assert.ok(bearing>.55&&bearing<=1);
  height=.29;assert.equal(s.bodyWeight(f,0),0);
  height=0;assert.equal(s.bodyWeight(f,0),0);
}
const straddlePeak=straddle(false);
assert.equal(straddlePeak,straddle(true));
const shortExit=stepOff(5,.446),highExit=stepOff(6,.511);
const lastExit=stepOff(7,.578);
assert.deepEqual(lastExit,stepOff(7,.578,false));
assert.deepEqual(shortExit,stepOff(5,.446,false));
assert.deepEqual(highExit,stepOff(6,.511,false));
console.log(JSON.stringify({crossing,blocked,crawler,clearTicks:checked,full,capsule,tall,
  layered:{loaded,peakLift,peakHeight,baseClear},shortExit,highExit,lastExit,straddlePeak}));
