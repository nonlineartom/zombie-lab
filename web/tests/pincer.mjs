import assert from 'node:assert/strict';
import {Pincer,pincerSize} from '../src/pincer.ts';
import {Stride,strideSize} from '../src/stride.ts';
import {PhysicalHunt} from '../src/huntPhysical.ts';
import {pincerWeights} from '../src/pincerWeights.ts';
import {liveHunt} from '../src/huntPolicy.ts';

const current=liveHunt({mix:'mixed',quiet:false,shuffle:0});
assert.equal(current.pincer,pincerWeights);
for(const arena of ['cast','district']){
  assert.equal(liveHunt({mix:'mixed',quiet:false,shuffle:0},undefined,undefined,arena).pincer,undefined);
}
const values=n=>Array.from({length:n},(_,i)=>.52*Math.sin(i*7.173));
const stride=current.stride??values(strideSize),pincer=current.pincer??values(pincerSize);
for(const [W,weights] of [[Pincer,pincer],[Stride,stride]]){
  assert.throws(()=>new W(1,weights.slice(1)));
  assert.throws(()=>new W(1,weights.with(0,NaN)));
}
assert.throws(()=>new PhysicalHunt(1,{...current,pincer,approach:undefined},[],0),/forecast/);
const m=new PhysicalHunt(3,{...current,stride,pincer},[],0);
m.reset(731);m.heard[0]=.34;m.risk[0]=.021;
const o=Float32Array.from(values(48),v=>Math.abs(v));
o[0]=1;
function run(p,x,angle=.31,r=2.64){
  m.angle[0]=angle;p.sense(0,x,m,r);
  return [m.angle[0],p.drive[0],p.turn[0]];
}
const neutral=new Pincer(1,Array(pincerSize).fill(0));
assert.deepEqual(run(neutral,o),[Math.fround(.31),0,0]);
const p=m.pincer;
const [angle,drive,turn]=run(p,o);
assert.ok(turn!==0&&drive!==0&&Math.abs(drive)<=1&&Math.abs(turn)<=.78);
const mirror=o.slice();
for(const k of [3,5,7,23])mirror[k]*=-1;
for(const j of [24,32,40])for(let k=0;k<8;k++)mirror[j+k]=o[j+(8-k)%8];
assert.deepEqual(run(p,mirror,-.31),[-angle,drive,-turn]);
for(const r of [.94,1.27,5.9,7])assert.deepEqual(run(p,o,0,r),[0,0,0]);
assert.deepEqual(run(p,o.with(0,0),0),[0,0,0]);
m.heard[0]=0;
assert.deepEqual(run(p,o.slice().fill(0,40),0),[0,0,0],'solo');
m.flock.density[0]=.2;
run(p,o);
const s={standingHead:1.7,totalMass:65};
for(const invalid of [-1,16,1.5,NaN])assert.throws(()=>p.setRoles(invalid));
for(let mask=0;mask<16;mask++){
  p.setRoles(mask);
  for(let role=0;role<4;role++){
    m.roles[0]=role;
    const [angle,drive,turn]=run(p,o);
    if(mask&(1<<role))assert.ok(turn!==0||drive!==0);
    else assert.deepEqual([angle,drive,turn],[Math.fround(.31),0,0]);
  }
}
p.setRoles(15);
const zeroStride=new Stride(1,Array(strideSize).fill(0));
m.angle[0]=0;zeroStride.sense(0,s,o,m);
assert.equal(m.angle[0],0);
m.stride.sense(0,s,o,m);
assert.ok(Math.abs(m.stride.drive[0])>0);
m.replace(0,765);
assert.deepEqual([p.turn[0],p.drive[0],m.stride.drive[0],m.stride.space[0]],[0,0,0,0]);
console.log('Mirror, solo, occlusion, final contact, replacement and neutral gait gates passed.');
