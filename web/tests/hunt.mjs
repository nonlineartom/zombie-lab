import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Rally,rallySize} from '../src/rally.ts';
import {rallyWeights as rally} from '../src/rallyWeights.ts';
import {HuntNet, huntSize} from '../src/huntNet.ts';
import {Hunt} from '../src/hunt.ts';
import {SwarmFlock} from '../src/swarmFlock.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {persona} from '../src/persona.ts';
import {district} from '../src/district.ts';

const seq = JSON.parse(await readFile(new URL('fixtures/hunt.json',import.meta.url)));
const net = new HuntNet(2,steering);
assert.equal(steering.length,huntSize);
assert.throws(()=>new HuntNet(2,steering.slice(1)));
assert.throws(()=>new HuntNet(2,steering.with(0,NaN)));
let maxError = 0;
for (const [t,row] of seq.entries()) {
  if (t === 14) net.clear(1);
  row.x.forEach((features,i)=>{
    net.obs.set(features);
    net.run(i).forEach((v,j)=>{maxError=Math.max(maxError,Math.abs(v-row.y[i][j]))});
  });
}
assert.ok(maxError < 1e-5, 'PyTorch disagrees with browser '+maxError);

const n = 4, seed = 709;
const hunt = new Hunt(n,{steering});
const f = new SwarmFlock(n,seed,[{x:0,y:0,w:.10,d:1}]);
const make = x=>new Float32Array(n).fill(x);
const b = {x:Float32Array.of(-1,-2,1,-5),y:make(0),vx:make(0),vy:make(0),
  radius:make(.31),yaw:make(0),floorHeight:make(0),hunt};
hunt.reset(seed);
hunt.call[0]=1;
f.update(.2,-1.5,2,b);
assert.equal(hunt.heard[0],0,'self echo');
assert.ok(hunt.heard[1]>.88);
assert.equal(hunt.heard[2],0,'signal through container');
assert.equal(hunt.heard[3],0,'out of earshot');
for(let i=0;i<n;i++)hunt.decide(i,b,f,1.23);
assert.equal(hunt.heard[3],0,'same-tick relay');
hunt.rest(0);
assert.equal(hunt.call[0]+hunt.heard[0]+hunt.angle[0],0);
hunt.replace(0,201);
assert.equal(hunt.roles[0],persona(seed,201));
hunt.reset(seed);
assert.equal(hunt.roles[0],persona(seed,0));

// A call must cross the simulation boundary in either direction, only
// within range and on the same side of a container. A downed sender stops.
const other=new Hunt(n,{steering},n);
const far={...b,hunt:other,floorHeight:make(0),x:Float32Array.of(-1.5,2,1.6,-7)};
other.reset(seed);hunt.call[0]=.75;other.call[0]=1;
f.exchange(b,far);
other.begin(0);hunt.begin(0);
assert.ok(Math.abs(other.heard[0]-.75*(1-.25/9))<1e-6);
assert.ok(Math.abs(hunt.heard[0]-(1-.25/9))<1e-6);
assert.equal(hunt.outside[2],0,'external signal through wall');
assert.equal(hunt.outside[3],0,'external signal past range');
other.replace(0,151);
assert.equal(other.outside[0],0);
other.call[0]=1;far.floorHeight[0]=1;
f.exchange(b,far);
assert.equal(hunt.outside[1],0,'downed external caller');
far.floorHeight[0]=0;
other.config.quiet=true;other.begin(0);
assert.equal(other.heard[0],0);
const create = options => new CrowdFlow(165,seed,district,true,true,true,true,50,undefined,options,23);
const flow = create({steering}), old = create(), muted = create({steering,quiet:true});
assert.deepEqual(flow.x,old.x);
assert.deepEqual(flow.y,old.y);
assert.deepEqual(flow.rig,old.rig);
assert.deepEqual(flow.hunt.roles,Uint8Array.from(flow.rig,(_,i)=>persona(seed,i+23)));
function run(world){
  for(let k=0;k<240;k++)world.step(.02,k*.009,Math.sin(k*.015),[]);
  for(const a of [world.x,world.y,world.hunt.effort,world.hunt.heard,world.hunt.angle])
    assert.ok(a.every(Number.isFinite));
  return [world.x.slice(),world.y.slice(),world.hunt.snapshot()];
}
const first=run(flow);
assert.ok(Math.max(...flow.hunt.call)>.5);
assert.ok(Math.max(...flow.hunt.heard)>.2);
assert.notDeepEqual(first[0],run(muted)[0],'signals should affect motion');
assert.equal(Math.max(...muted.hunt.heard),0);
flow.reset(seed+1);run(flow);flow.reset(seed);
assert.deepEqual(first,run(flow),'reset should forget all previous orders and impulses');
assert.equal(rally.length,rallySize);
assert.throws(()=>new Rally(2,rally.slice(1)));
assert.throws(()=>new Rally(2,rally.with(6,Infinity)));
const active=create({steering,rally}), silent=create({steering,rally,quiet:true});
const recorded=run(active);
assert.ok(Math.max(...active.hunt.rally.ready)>.5);
assert.notDeepEqual(first[0],recorded[0],'rally gate should change the old slow alert');
assert.notDeepEqual(run(silent)[0],recorded[0]);
assert.equal(Math.max(...silent.hunt.heard),0);
active.hunt.replace(1,99);
assert.equal(active.hunt.rally.ready[1],0);
active.reset(seed);
assert.equal(Math.max(...active.hunt.rally.ready),0);
assert.deepEqual(recorded,run(active));
console.log('Hunt parity and local signals passed, maximum network error',maxError);
