// A few regression inputs captured on the original ARM Node trainer.
// No dynamic target matching. Other runtimes can differ in their native
// transcendental functions while the deterministic helpers must match.
import assert from 'node:assert/strict';
import {platformBearing,yawSin,yawCos} from '../src/spawnTrig.ts';

const trainingAngles=[
  [.4834687668029219,2.4540787476981056,.19451527067606322,.09710438040407808,.9952742030748813],
  [-.40640000000000004,.33,-.8887762768593859,-.4299055269800213,.9028738770570506],
  [.04023625,1,.04021455749733529,.020105923871680812,.9997978554814299],
  [.55043225,1,.5031750121582198,.2489418012174047,.9685184456718593],
  [.7948203810218,1,.6715746484276637,.3295126250030345,.944151169020941],
  [1.447,1,.9660786738963524,.46447291497569904,.8855873255947022],
  [3.225,1,1.270119935394769,.5932257915850807,.8050361235362388],
];
for(const [y,x,a,s,c] of trainingAngles){
  assert.equal(platformBearing(y,x),a);
  assert.equal(yawSin(a/2),s);
  assert.equal(yawCos(a/2),c);
}
assert.equal(yawSin(-.42907240082593595),-.4160274673252828);
assert.equal(yawCos(-.42907240082593595),.9093520475761357);
assert.equal(yawCos(.78592625),.7067332689888234);

const samples=process.argv.includes('wide')?1000000:10000;
const report={samples,platformBearing:0,yawSin:0,yawCos:0,maxAbsolute:0};
function compare(key,stable,native){
  if(stable!==native)report[key]++;
  const d=Math.abs(stable-native);
  assert.ok(d<=5e-16);
  report.maxAbsolute=Math.max(report.maxAbsolute,d);
}
let state=81235;
const random=()=>((state=(Math.imul(1664525,state)+1013904223)|0)>>>0)/4294967296;
for(let i=0;i<samples;i++){
  const p=(i+.25)/samples;
  compare('platformBearing',platformBearing(5*p,1),Math.atan2(5*p,1));
  compare('yawSin',yawSin(p),Math.sin(p));
  compare('yawCos',yawCos(p),Math.cos(p));
  const y=random()*10.3-5.15,x=1.08+random()*8;
  const a=platformBearing(y,x),angle=(a+(random()-.5)*.43)/2;
  compare('platformBearing',a,Math.atan2(y,x));
  compare('yawSin',yawSin(angle),Math.sin(angle));
  compare('yawCos',yawCos(angle),Math.cos(angle));
}
console.log(JSON.stringify({inputCount:6*samples,nativeDifferences:report},null,2));
