import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {canStepNear} from '../src/crowdContacts.ts';
import {verticalGap} from '../src/nearFalls.ts';
import {minimumGap} from './fall-geometry.mjs';

// Crossing segments reach their peak in the interior. Parallel segments,
// a vertical capsule and a sphere exercise the endpoint cases.
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' != '));
close(verticalGap(-.5,-.5,.2,1,0,0,0,1,0,.2),.4);
close(verticalGap(-.5,0,.2,1,0,0,1,0,0,.2),.4);
close(verticalGap(0,0,.1,0,0,.2,0,0,0,.2),.5);
close(verticalGap(1,0,.4,0,0,0,0,0,0,.2),0);

const dt=1/30,f=new CrowdFlow(1,7,[],true,true);
new Knockdowns(f);
f.rig[0]=2;f.adopt(0,0,0,0,0,0,0);
function bar(y,top){
  const r=.17;
  const ground={ax:-.45,ay:y,bx:.45,by:y,top,r,
    capsules:Float64Array.of(-.45,y,top-r,.9,0,0,r,1/.81),
    height:(a,b,c,s,w,d)=>Math.abs(b-y)<d+r&&Math.abs(a)<w+.45?top:0};
  return {x:0,y,radius:.4,ground};
}
const left=bar(-.055,.36),right=bar(.18,.42),away=bar(1.2,.3);
f.nearBodies=[left,right,away];
f.stepNear[0]=1;f.treads.record(0,right.ground);f.treads.begin(f);
f.steps.stepHip[0]=.29;f.steps.stepLeft[0]=.40;f.steps.stepRight[0]=.37;
f.knockdown[0]=0;f.knockYaw[0]=.43;f.knockSide[0]=1;f.mobility[0]=0;
f.nearFalls.start(f,0);
assert.equal(f.nearFalls.get(0).surfaces.length,2);
assert.ok(!f.nearFalls.on(0,away.ground));
let gap=Infinity,peak=0,shift=0;
for(let n=0;n<45;n++){
  f.step(dt,10,10,[left,right,away]);
  assert.ok(!canStepNear(f,0,left.ground)&&!canStepNear(f,0,right.ground));
  for(const b of [left,right])gap=Math.min(gap,minimumGap(f,0,b.ground));
  shift=Math.max(shift,Math.hypot(f.x[0],f.y[0]));
  peak=Math.max(peak,f.z[0]);
}
assert.ok(gap>0&&shift<.001&&peak>.25&&peak<.7);
assert.ok(f.floorHeight[0]>.5);
const old=right.ground;
right.ground=undefined;
f.step(dt,10,10,[left,right,away]);
assert.ok(!f.nearFalls.on(0,old)&&f.nearFalls.on(0,left.ground));
for(let n=0;n<10;n++)f.step(dt,10,10,[]);
assert.equal(f.z[0],0);
assert.equal(f.nearFalls.size,0);
console.log({minimumGapMm:gap*1000,peakLiftMm:peak*1000,maxStepMm:shift*1000});
