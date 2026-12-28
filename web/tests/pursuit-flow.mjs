// Fast pilot checks. Run from web/ with node tests/pursuit-flow.mjs.
import assert from 'node:assert/strict';
import {Pursuit} from '../src/pursuit.ts';
import {district} from '../src/district.ts';

const point=(x,y)=>({x,y,vx:0,vy:0});
const actor=(id,x,y)=>({...point(x,y),id,up:true,crawler:false,touching:false,supported:false});
const disks=rows=>{
  const col=(n,fallback)=>Float32Array.from(rows,r=>r[n]??fallback);
  return {x:col(0,0),y:col(1,0),radius:col(2,.26),yaw:col(3,0),speed:col(4,0)};
};
function walk(steps,attached,seed=7){
  const route=new Pursuit(seed,district,50),p=point(0,0);
  const zs=[actor('nurse',-1,0),actor('farmer',-3,.17)];
  if(attached)route.flow=attached;
  let last;
  for(let i=0;i<steps;i++){
    zs[0].touching=i===35;
    const {vx,vy,aims}=route.step(.02,p,zs);
    p.vx=vx;p.vy=vy;p.x+=.02*vx;p.y+=.02*vy;
    last=aims[1];
  }
  return {...p,...{aim:last}};
}
const legacy=walk(300);
// Recorded in the original district navigator before adding proxy sensing.
const BASELINE={x:3.3788577394412673,y:.5351584919976329,vx:.385209874657224,vy:.06101125040506919,
  aim:{x:3.572610651922659,y:.561124831340964,speed:1.15}};
assert.deepEqual(legacy,BASELINE);
assert.deepEqual(walk(300,disks([])),legacy);
assert.deepEqual(walk(300,disks([[36,33]])),legacy);
const wall=disks(Array.from({length:11},(_,i)=>[1.55,(i-5)*.56]));
const snapshot=structuredClone(wall),open=walk(130),tangent=walk(130,wall);
assert.deepEqual(wall,snapshot);
assert.deepEqual(tangent,walk(130,wall));
console.log({open,tangent});
assert.ok(open.x>1.5&&tangent.x<.95,'steer around, not across, an occupied corridor');
assert.ok(Math.abs(tangent.y)>.55,'keep moving along the open flank');

// A ring of disks can slow progress but cannot invent a contact sprint.
const ring=disks(Array.from({length:12},(_,i)=>[.75*Math.cos(i*Math.PI/6),.75*Math.sin(i*Math.PI/6)]));
const trapped=new Pursuit(45,district,50),observer=Object.freeze(point(0,0));
trapped.flow=ring;
const far=Object.freeze([Object.freeze(actor('office_worker',-6,0))]);
for(let i=0;i<250;i++){
  const {vx,vy}=trapped.step(.02,observer,far);
  assert.ok(Number.isFinite(vx+vy)&&Math.hypot(vx,vy)<.35);
}
assert.equal(trapped.novelty,0);
assert.equal(trapped.escaping,false);

// Each decision sees the live buffers at the existing 10 Hz cadence.
let scans=0;
const original=trapped.traffic.scan.bind(trapped.traffic);
trapped.traffic.scan=(...args)=>{scans++;return original(...args)};
ring.x.fill(18);ring.y.fill(-17);
let request;
for(let k=0;k<50;k++)request=trapped.step(.02,observer,far);
assert.equal(scans,10);
assert.ok(Math.hypot(request.vx,request.vy)>.34);
console.log('District legacy parity, flank route, contact isolation and 10 Hz sensing passed.');
