// A dense contact probe for the body and foot bounds. The reference looks
// up every candidate's exact mesh height even outside the bounding box.
// Run from web with node tests/stepover-culling.mjs.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {StepOver} from '../src/stepOver.ts';
import {knockSides,knockTiming} from '../src/knockPose.ts';

const rigs=[0,1,2,3,5,6,7,8,9,10],bases=rigs.length*knockSides.length;
const n=bases*(1+rigs.length),flow=new CrowdFlow(n,7,[],true,true);
const fast=flow.steps,exact=new StepOver(n);
const state=['stepLeft','stepRight','stepHip','stepLX','stepLY','stepRX','stepRY'];
const memory=['atX','atY','base','extra','loaded','slip'];
const eq=(a,b,k)=>assert.deepEqual(a[k],b[k],k);
const probe=()=>{
  fast.update(flow,1/30);exact.update(flow,1/30);
  assert.equal(fast.active,exact.active);
  for(const k of state)eq(fast,exact,k);
  for(const foot of ['leftPlant','rightPlant'])for(const k of memory)eq(fast[foot],exact[foot],k);
};
for(let i=0;i<bases;i++){
  flow.rig[i]=rigs[i%rigs.length];
  flow.x[i]=(i%8-3.5)*9;flow.y[i]=(Math.floor(i/8)-2)*9;
  flow.knockSide[i]=knockSides[Math.floor(i/rigs.length)];
  flow.knockYaw[i]=.7*i;
  flow.floorHeight[i]=.35;flow.knockdown[i]=1.23;
}
// Allocate every surface with the walkers still out of the way.
flow.knockdown.fill(10,bases);
probe();
assert.equal(exact.pose.length,bases);
for(const surface of exact.pose)surface.covers=()=>true;
let tests=0,filtered=0,fullQueries=0,remainingQueries=0,lifted=0,peak=0;
for(const s of [fast,exact]){
  const height=s.shoe.height.bind(s.shoe);
  s.shoe.height=(...args)=>{
    if(s===fast)remainingQueries++;else fullQueries++;
    return height(...args);
  };
}
for(const surface of fast.pose){
  const check=surface.covers.bind(surface);
  surface.covers=(x,y,r)=>{
    const possible=check(x,y,r);
    tests++;if(!possible)filtered++;
    return possible;
  };
}
for(let pass=0;pass<3;pass++){
  for(let frame=0;frame<=110;frame++){
    for(let i=0;i<bases;i++){
      const {fall,rest}=knockTiming(flow.rig[i]);
      flow.knockdown[i]=fall+rest*frame/100;
      flow.knockYaw[i]=.71*i+1.43*pass;
      flow.z[i]=pass===2?.16:0;
      for(let k=0;k<rigs.length;k++){
        const j=bases+i*rigs.length+k,rig=rigs[k],theta=.73*i+1.05*k+.44*pass;
        const c=Math.cos(theta),s=Math.sin(theta),travel=(frame-55)*.042;
        const side=(pass===1?.22:.068)*((k+pass*3+i)%11-5);
        flow.rig[j]=rig;flow.knockdown[j]=-1;
        flow.yaw[j]=theta;
        flow.vx[j]=c*1.26;flow.vy[j]=s*1.26;flow.speed[j]=1.26;
        flow.phase[j]=((frame*.031+k*.09+i*.047+pass*.31)%1);
        flow.x[j]=flow.x[i]+c*travel-s*side;
        flow.y[j]=flow.y[i]+s*travel+c*side;
        flow.stepOver[j]=Math.abs(travel)<.68?i:-1;
      }
    }
    probe();
    lifted+=fast.active;
    peak=Math.max(peak,...fast.stepLeft,...fast.stepRight);
  }
}
assert.ok(lifted>10000&&peak>.25&&filtered>0&&remainingQueries<fullQueries);
console.log({tests,filtered,fullQueries,remainingQueries,lifted,peak});
