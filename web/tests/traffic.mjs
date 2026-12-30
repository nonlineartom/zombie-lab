import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {TrafficNet,trafficSize} from '../src/trafficNet.ts';
import {ownWidth,peerWidth,routes,trafficInputs,adjust,extent} from '../src/trafficSense.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {PackTraffic} from '../src/packTraffic.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {laboratory} from '../training/hunt-yard.mjs';

const [dir]=process.argv.slice(2);
const seed={mix:'mixed',quiet:false,shuffle:0};
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const publicJson=f=>load(new URL('../public/'+f+'.json',import.meta.url));
const [rush,dash]=await Promise.all(['hunt-rush','hunt-dash'].map(publicJson));
const cast=liveHunt(seed,rush,dash,'cast');
for(const arena of ['yard','ambush','district'])assert.equal(liveHunt(seed,rush,dash,arena).traffic,undefined);
const weights=dir?(await load(join(dir,'weights.json'))).weights:cast.traffic?.weights;
const profile=cast.traffic?.profile??{risk:9,margin:.025,gain:.84,push:.06};
const w=weights??Array.from({length:trafficSize},(_,j)=>Math.cos(j*1.23)*.22);
const net=new TrafficNet(w);
assert.equal(w.length,trafficSize);
assert.throws(()=>new TrafficNet(w.slice(1)));
assert.throws(()=>new TrafficNet(w.with(12,NaN)));
assert.throws(()=>net.predict(new Float32Array(3)));
const x=Float32Array.from({length:trafficInputs},(_,i)=>Math.sin(.77*i));
for(let i=ownWidth;i<x.length;i+=peerWidth)x[i]=1;
const reference=net.predict(x).slice();
assert.ok(reference.every(Number.isFinite));
const shuffled=x.slice();
for(let i=0;i<4;i++)shuffled.set(x.subarray(ownWidth+i*peerWidth,ownWidth+(i+1)*peerWidth),
  ownWidth+(3-i)*peerWidth);
assert.ok(net.predict(shuffled).every((v,i)=>Math.abs(v-reference[i])<1e-5),'peer ordering changed output');
let error=0;
if(weights){
  const f=await load(dir?join(dir,'traffic.json'):new URL('fixtures/traffic.json',import.meta.url));
  for(const [i,state] of f.x.entries()){
    const y=net.predict(Float32Array.from(state));
    const expected=f.y[i].flat();
    assert.equal(expected.length,routes.length*5);
    expected.forEach((v,k)=>{error=Math.max(error,Math.abs(v-y[k]))});
  }
  assert.ok(error<2e-5,'Traffic prediction mismatch '+error);
}
const model={profile,weights:w};
const t=new PackTraffic(1,obstacles,HX,HY,model);
for(const v of [-1,NaN,1.01])assert.throws(()=>t.use({...profile,gain:v}));
const m={angle:Float32Array.of(.24),flock:{seen:[1]}};
const p={x:0,y:0},z={x:.4,y:.3,up:true,crawler:false,touching:false},s={out:0};
assert.equal(extent(0,z,s,p,m),0);
assert.equal(extent(0,{...z,x:4},s,p,m),1);
for(const a of [{up:false},{touching:true},{crawler:true}])assert.equal(extent(0,{...z,x:5,...a},s,p,m),0);
m.flock.seen[0]=0;
assert.equal(extent(0,z,s,p,m),extent(0,{...z,x:6},s,p,m),'hidden distance leaked');
assert.equal(adjust(m,0,1,1),.63);assert.equal(m.angle[0],Math.fround(.24));
t.choice[0]=6;t.throttle[0]=.66;t.danger[0]=.8;t.clear(0);
assert.deepEqual([t.choice[0],t.throttle[0],t.danger[0]],[0,1,0]);

// A zero intervention must reproduce all poses and all hit decisions.
const lab=await laboratory({...cast,all:true,traffic:model,clearScatter:true});
try{
  const job={seed:5538039,seconds:3,trace:true};
  const base=lab.run({...job,mode:'unadapted'});
  assert.throws(()=>lab.run({...job,mode:'unadapted',rhythm:true}),/No physical surge/);
  const neutral=lab.run({...job,caution:{...profile,gain:0}});
  assert.deepEqual(neutral.pose,base.pose);
  const {choices,...neutralRow}=neutral.row;
  assert.equal(choices.length,routes.length);
  assert.deepEqual(neutralRow,{...base.row,mode:'hunt'});
  const trial=lab.run({...job,caution:profile});
  // Keeping the current route for all three seconds is legal. In that
  // case even the calibrated controller must match the untreated pose.
  if(!trial.row.choices.slice(1).some(Boolean))assert.deepEqual(trial.pose,base.pose);
  if(weights){
    // Ask the same network to value forward movement with no action cost.
    const probe=lab.run({...job,caution:{risk:0,margin:0,gain:1,push:0}});
    assert.ok(probe.row.choices.slice(1).some(Boolean),'No traffic decision');
    assert.notDeepEqual(probe.pose,base.pose);
  }
  assert.deepEqual(trial.row,lab.run({...job,caution:profile}).row);
}finally{lab.close()}
console.log('Traffic model checked. Permutation, disappearance, neutral replay and shape passed. Error',error);
