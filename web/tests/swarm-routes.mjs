// From web/, node --no-wasm-tier-up tests/swarm-routes.mjs [--stress] [--profile]
import assert from 'node:assert/strict';
import {district} from '../src/district.ts';
import {SwarmRoutes} from '../src/swarmRoutes.ts';

const empty=new Float32Array(0);
const report=r=>[r.dx,r.dy,r.goalX,r.goalY,r.visible,r.clearance,r.density];
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,'Expected '+b+', saw '+a);
const walls=[{x:0,y:0,w:2,d:10}];
const r=new SwarmRoutes(walls);
assert.equal(r.clear(-7,5.3,7,5.3,.32),false);
assert.equal(r.clear(-7,5.4,7,5.4,.32),true);
assert.equal(r.clear(-7,5.4,7,5.4,.645),false);
assert.equal(r.clear(4,9,50,9,.32),false);
r.guide(4,0,.32,0,0,-3,0);
near(r.clearance,3);assert.ok(!r.visible);
r.guide(4,0,.32,.9,.8,4,0,1,-.1);
assert.deepEqual(report(r),[0,0,4,0,true,3,0]);

// Mirror the approach about the axis of travel. A flank leads to a
// distinct point in open space, tapering to direct pursuit for contact.
const free=new SwarmRoutes([]);
for(const d of [1.5,2,8.5,15,23]){
  free.guide(-d,0,.31,1,1,0,0,1,0);
  const {goalX,goalY,dx,dy}=free;
  const shell=Math.max(0,Math.min(1,(d-2)/13));
  near(goalX,7*shell);near(goalY,12*shell);
  free.guide(-d,0,.31,-1,1,0,0,1,0);
  near(goalX,free.goalX);near(-goalY,free.goalY);near(dx,free.dx);near(-dy,free.dy);
}
// A predicted intercept clipped by a fence or a wall stays on free ground.
r.guide(-18,2,.645,0,1,-4,0,1.6,0);
assert.ok(r.goalX< -1.7&&r.goalX> -4&&r.clear(-4,0,r.goalX,r.goalY,.645));
r.guide(30,2,.645,0,1,47,0,1.6,0);
assert.ok(r.goalX<49.36&&r.goalX>47);

// Perceived positions can drift into a solid container. Reach a free
// point on the perimeter, and never report visibility through the wall.
for(const pair of [[-9,0],[9,0],[0,10],[0,-10]]){
  let [ax,ay]=pair;
  for(let k=0;k<400;k++){
    r.guide(ax,ay,.32,.86,.8,0,0,.12,.08);
    assert.ok(!r.visible&&r.clear(r.goalX,r.goalY,r.goalX,r.goalY,.32));
    if(Math.hypot(ax-r.goalX,ay-r.goalY)<.2)break;
    ax+=.15*r.dx;ay+=.15*r.dy;
    assert.ok(Math.abs(ax)>=1.32||Math.abs(ay)>=5.32);
  }
  assert.ok(Math.hypot(ax-r.goalX,ay-r.goalY)<.2);
}

// No live player data can change a perceived location, even when the
// walker did not observe the velocity of the target and the pilot turns.
const stale=()=>{
  r.guide(-14,2,.32,-.46,.88,8,2);
  const q=report(r);
  r.guide(-14,2,.32,-.46,.88,8,2,.38,.18);
  return [q,report(r)];
};
const old=stale();
for(let i=0;i<50;i++){
  r.update(.02,4-.02*i,3+.04*i,empty,empty,empty);
  assert.deepEqual(stale(),old);
}
r.guide(-14,2,.32,0,0);
near(r.goalX,3.02);near(r.goalY,4.96);

// The short southern route gets blocked by bodies. Long-lived congestion
// must reopen the northern detour. After the jam clears, costs decay with
// a short memory. Fallen bodies don't contribute to stationary roadblocks.
const x=new Float32Array(75),y=new Float32Array(75),z=new Float32Array(75);
for(let i=0;i<x.length;i++){
  x[i]=((i%15)-7)*.68;y[i]=-5.6-Math.floor(i/15)*.68;
}
const turn=()=>{
  r.guide(-8,-.5,.32,0,0,8,.25);
  assert.equal(r.visible,false);
  return r.dy;
};
r.reset();const before=turn();assert.ok(before<-.5);
r.update(.02,0,0,x,y,z);const jam=turn();assert.ok(jam>.5);
r.guide(0,-7,.32,0,0,-8,0);assert.ok(r.density>.5&&r.density<=1);
z.fill(.26);
r.update(.02,0,0,x,y,z);near(turn(),jam);
for(let i=0;i<8;i++)r.update(.25,0,0,x,y,z);
near(turn(),before);
r.reset();near(turn(),before);
r.update(.02,0,0,x,y,z);near(turn(),before);

// Sample the district with a repeatable pressure map. Only the initial
// states come from this sampler. No corner, lane or entrance is selected.
const f=new SwarmRoutes(district),count=5977;
let state=2236;
const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)*2**-32);
const point=radius=>{
  for(;;){
    const x=95*(random()-.5),y=95*(random()-.5);
    if(f.clear(x,y,x,y,radius))return [x,y];
  }
};
const X=new Float32Array(count),Y=new Float32Array(count),Z=new Float32Array(count);
for(let i=0;i<count;i++)[X[i],Y[i]]=point(.345);
f.update(.02,15,3,X,Y,Z);
const trials=process.argv.includes('--stress')?25000:1200;
let blocked=0,total=0;
const transit=(ax,ay,bx,by,radius,flank,lead,u,v)=>{
  if(!f.clear(ax,ay,bx,by,radius))blocked++;
  for(let k=0;k<1350;k++){
    if(Math.hypot(ax-bx,ay-by)<.35)return;
    // Swarm callers include a 5 cm buffer on the radius.
    f.guide(ax,ay,radius+.05,flank,lead,bx,by,u,v);
    near(f.dx*f.dx+f.dy*f.dy,1);
    for(let j=0;j<2;j++){
      ax+=.105*f.dx;ay+=.105*f.dy;
      if(Math.max(Math.abs(ax),Math.abs(ay))>50-radius)assert.fail('fence');
      for(const wall of district){
        const dx=Math.abs(ax-wall.x)-wall.w/2,dy=Math.abs(ay-wall.y)-wall.d/2;
        if(Math.max(dx,dy)<radius-1e-5)assert.fail('wall');
      }
    }
    total++;
  }
  assert.fail('stuck at '+[ax,ay,bx,by,flank,lead,u,v]);
};
// Regression for a projection toggling between two faces of the thin wall.
transit(-2.71,-17.02,-11.11334,-11.90877,.32,-.78,.6,.79,.37);
for(let i=0;i<trials;i++){
  const r=i%4===0?.645:.32,[a,b]=point(r+.001),[gx,gy]=point(r+.001);
  transit(a,b,gx,gy,r,random()*2-1,random(),(random()-.5)*3,(random()-.5)*3);
}
assert.ok(blocked>trials*.25);
console.log((trials+1)+' arrivals, '+blocked+' obstructed starts, '+total+' route queries, no wall incursions');

if(process.argv.includes('--profile')){
  const samples=[];
  let sum=0;
  // Include the shared heat updates, route pricing and recurrent 5 Hz
  // selection spread across fifty steering ticks per second.
  for(let k=0;k<1200;k++){
    const t=performance.now();
    f.update(.02,.01*k,.005*k,X,Y,Z);
    for(let i=k%10;i<count;i+=10){
      f.guide(X[i],Y[i],.37,.9-.2*(i%11),.6,.01*k,.005*k,.5,.25);
      sum+=f.dx+f.dy;
    }
    if(k>=200)samples.push(performance.now()-t);
  }
  samples.sort((a,b)=>a-b);
  console.log({actors:count,hz:5,ticks:samples.length,
    meanMs:samples.reduce((n,t)=>n+t,0)/samples.length,p95Ms:samples[950],p99Ms:samples[990],sum});
}
