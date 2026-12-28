// Display-only interpolation between immutable solver snapshots.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {applyPromotionFrame} from '../src/promotion.ts';
import {CrowdBlend} from '../src/crowdBlend.ts';
import {StepWatch} from '../src/stepWatch.ts';
const f=new CrowdFlow(3,7),view=new CrowdBlend(f);
f.rig.set([5,2,4]);
const pose=(steps,down=[],stepping=[])=>({
  steps,ids:Uint32Array.of(9,12),count:1,down:down.length,stepping:stepping.length,
  packed:Float32Array.from([steps,1,2, 0,0,0, steps%2?-3.12:3.12,0,0,
    steps%2?.02:.98,.4,.7,...down.flatMap(row=>row.length===5?[...row,-1]:row),
    ...stepping.flatMap(row=>row.length===8?[...row,-1]:row)])
});
const drop=[1,.5,1.34,-1,.21,0],sole=[0,.25,0,.07,.09,-.02,0,0,1];
const a=pose(6,[drop],[sole]),b=pose(7,[[1,.53,1.34,-1,.31]],[[0,.15,.18,.15,.01,0,-.04,-.01]]);
const next=pose(8),stored=structuredClone([a,b,next]);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
for(let k=0;k<2;k++){
  view.sample(f,6.5/30,a,b);
  close(f.x[0],6.5);close(Math.abs(f.yaw[0]),Math.PI);
  assert.ok(f.phase[0]<.0001||f.phase[0]>.9999);
  close(f.knockdown[1],.515);close(f.z[1],.26);
  close(f.steps.stepLeft[0],.20);close(f.steps.stepRight[0],.09);close(f.steps.stepHip[0],.11);
  close(f.steps.stepLX[0],.05);close(f.steps.stepLY[0],-.01);close(f.steps.stepRX[0],-.02);
  assert.equal(f.steps.active,1);
  assert.equal(f.stepOver[0],1);assert.equal(f.supportBase[1],0);
}
view.sample(f,6.5/30,a,a,[{handoff:a},{handoff:b}]);close(f.x[0],6.5);
view.sample(f,7.3/30,a,b,[{handoff:b},{handoff:next}]);close(f.x[0],7.3);
close(f.steps.stepLeft[0],.105);close(f.z[1],.217);
view.sample(f,7.4/30,a,b);close(f.x[0],7); // no extrapolation
view.sample(f,6.9/30,a);close(f.x[0],6);close(f.z[1],.21);
for(const cut of [next,{...b,ids:Uint32Array.of(9,7)},{...b,count:2}]){
  view.sample(f,6.9/30,a,cut);close(f.x[0],6);
}
view.sample(f,8/30,b,next);
assert.equal(f.steps.active,0);assert.equal(f.z[1],0);assert.equal(f.knockdown[1],-1);
assert.deepEqual([a,b,next],stored);
for(const packet of [
  {...a,down:-1},{...a,stepping:4},{...a,stepping:1.2},{...a,stepping:0},
  pose(1,[[1,.5,1.34,-1,.21,1]]),pose(1,[drop,drop]),pose(1,[],[sole,sole]),
  pose(1,[[2,.2,1,0,0]]),pose(1,[[0,0,0,3,0]]),pose(1,[[0,0,0,1,-.01]]),
  pose(1,[[0,NaN,0,1,0]]),pose(1,[[0,0,0,1,Infinity]]),
  ...[[0,-1],[0,3],[0,.5],[1,-.01],[1,0],[2,.76],[3,NaN],[4,Infinity],[7,-.18],[8,0],[8,4],[8,NaN]].map(([k,v])=>{
    const q=sole.slice();q[k]=v;if(k===1&&v===0)q[3]=0;return pose(8,[],[q]);
  })
])assert.throws(()=>applyPromotionFrame(f,packet),/Bad|Wrong/);
const lens=new StepWatch();
const support=pose(12,[[1,1.12,2,-1,0,-1]],[sole]);
support.packed[0]=.78;support.packed[4]=.24;
applyPromotionFrame(f,support);
assert.equal(lens.observe(.40,f),false);
lens.enabled=true;
assert.equal(lens.observe(.40,f),true);
assert.deepEqual([lens.walker,lens.base],[0,1]);
lens.isolate=true;
assert.equal(lens.observe(.40,f),false);
assert.equal(lens.drift,0);
assert.equal(f.x[1],1);assert.equal(f.steps.stepLeft[0],.25);
f.stepOver[0]=-1;f.x[0]=1.25;
lens.observe(.71,f);
assert.ok(lens.active);
lens.observe(1.37,f);
assert.ok(!lens.active);
lens.reset();assert.ok(!lens.active);
console.log('Passed packet validation, foot and stack interpolation, cuts, queue underruns and step camera');
