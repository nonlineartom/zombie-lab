// The original M6 Node solver provides the fixtures. In particular,
// left-of-centre spawns and nearly horizontal roots can change contact
// with the ground after a difference of one unit in the last place.
import assert from 'node:assert/strict';
import {yardBearing,yawSin,yawCos,escapeHeading,escapeBlend} from '../src/spawnTrig.ts';

for(const [dy,dx,angle] of [
  [-2.7,-.43,-1.7287292545215482],[1.384,-1.03,2.210587737790046],
  [.001,-.5,3.1395926562564536],[4,-1.2e-15,1.570796326794897],
  [0,-3,Math.PI],[-0,-3,-Math.PI],[.7,0,Math.PI/2],[-0,3,-0],
]){
  assert.equal(yardBearing(dy,dx),angle);
  assert.equal(yardBearing(-dy,dx),-angle);
}
for(const [x,s,c] of [
  [0,0,1],[1.9,.9463000876874145,-.32328956686350335],
  [Math.PI/2,1,6.123233995736766e-17],
  [Math.PI/2+1e-9,1,-1.000000021508031e-9],
  [1.570795977038374,.9999999999999388,3.4975652269414097e-7],
]){
  assert.equal(yawSin(x),s);assert.equal(yawSin(-x),-s);
  assert.equal(yawCos(x),c);assert.equal(yawCos(-x),c);
}
assert.deepEqual(escapeHeading(23),[-.8910065241883679,-.4539904997395467]);
assert.deepEqual(escapeHeading(30),[-1.8369701987210297e-16,-1]);
assert.equal(escapeBlend(.1,false),.3623718483782268);
for(let k=0;k<40;k++){
  const a=k*Math.PI/20,[c,s]=escapeHeading(k);
  assert.ok(Math.abs(c-Math.cos(a))<=2e-16&&Math.abs(s-Math.sin(a))<=2e-16);
}
for(const dt of [.02,.1,.073])for(const fast of [true,false]){
  const expected=1-Math.exp(-dt*(fast?9:4.5));
  assert.ok(Math.abs(escapeBlend(dt,fast)-expected)<=2e-16);
}
let state=67430;
const draw=()=>((state=(Math.imul(1664525,state)+1013904223)|0)>>>0)/4294967296;
const count=process.argv.includes('wide')?1000000:10000;
let different=0;
function check(value,native){
  if(value!==native)different++;
  assert.ok(Math.abs(value-native)<=5e-16);
}
for(let i=0;i<count;i++){
  const x=draw()*26-13,y=draw()*15-7.5,bearing=yardBearing(y,x);
  check(bearing,Math.atan2(y,x));
  for(const a of [(bearing+(draw()-.5)*1.2)/2,Math.PI/2+(draw()-.5)*.000002]){
    check(yawSin(a),Math.sin(a));check(yawCos(a),Math.cos(a));
  }
}
console.log('Yard start angles, 40 escape headings and pilot timing passed.',different,'native differences in',5*count,'samples.');
