import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {district} from '../src/district.ts';
import {SwarmHearing} from '../src/swarmHearing.ts';
import {cells,strains,readStrain,readyStrain,signalGain} from '../src/wildCrowd.ts';
import {wildWeights} from '../src/wildWeights.ts';
import {feverWeights} from '../src/feverWeights.ts';
import {swarmSize} from '../src/swarmNet.ts';

for(const w of [...wildWeights,feverWeights]){
  assert.equal(w.length,swarmSize);assert.ok(w.every(Number.isFinite)&&w.some(v=>v!==0));
}
assert.equal(new Set(wildWeights.map(w=>String(w))).size,4);
assert.equal(readStrain('unknown'),undefined);
assert.deepEqual([null,'','foo','1.4','0','-8','4'].map(signalGain),[1,1,1,1.4,0,0,1.5]);

// Listening only to a report cannot create a new source. A source in a
// partially covered cell still has a hard world-space reach.
{
  const h=new SwarmHearing(),f={count:12,x:new Float32Array(12).fill(.1),y:new Float32Array(12).fill(.1),
    speed:new Float32Array(12).fill(1.5),knockdown:new Int8Array(12).fill(-1)};
  const s={confidence:new Float32Array(12)};
  h.update(.2,f,s);assert.equal(h.find(9,0),0);
  s.confidence.fill(1);h.update(.2,f,s);assert.ok(h.find(22,.1)>0);
  assert.equal(h.find(24.8,.1),0);
  s.confidence.fill(0);h.update(.2,f,s);assert.equal(h.find(9,.1),0);
  h.reset();assert.equal(h.find(3,5),0);
}

// A wall blocks both the ordinary and the adaptive local signal.
for(const wall of [true,false]){
  const f=new CrowdFlow(2,17,wall?[{x:0,y:0,w:.06,d:4}]:[],true,true,true,true,50,'fever');
  const p=f.wild;
  f.adopt(0,-.435,0,0,0,0,0);f.adopt(1,.435,0,0,0,Math.PI,0);
  p.call[1]=.91;
  f.swarm.flock.update(.20,-28,0,f);
  assert.equal(p.chorus[0]>0,!wall);assert.equal(p.fever.strength[0]>0,!wall);
  p.anchor[0]=1;f.adopt(1,2,0,0,0,0,0);
  assert.equal(p.anchor[0],-1);assert.equal(p.call[1],0);
}

const number=333,seed=177593;
const build=k=>{
  const f=new CrowdFlow(number,seed,district,true,true,true,true,50,k);
  const down=new Knockdowns(f);
  return {f,down};
};
const main=build(undefined);
const run=(f,frames=180)=>{
  for(let i=0;i<frames;i++)f.step(1/30,i/61,Math.sin(i*.012));
  return [f.x,f.y,f.phase,f.knockdown,f.waves.run,f.swarm.flock.confidence].map(a=>a.slice());
};
const basic=build('echo');
basic.f.wild.nets[0].weights.fill(0);
assert.deepEqual(run(main.f),run(basic.f),'zero residual must recover Packs exactly');

const trajectories=new Set();
for(const kind of [...strains,'mix','fever']){
  assert.equal(readStrain(kind),kind);assert.ok(readyStrain(kind));
  const {f,down}=build(kind),p=f.wild;
  assert.deepEqual(f.x,build(undefined).f.x);
  if(kind==='mix'||kind==='fever')assert.equal(new Set(p.type).size,4);
  else assert.ok(p.type.every(x=>x===strains.indexOf(kind)));
  const a=run(f),snapshot=[p.call.slice(),p.brace.slice(),p.fever?.weights.slice()];
  trajectories.add(JSON.stringify([a[0][2],a[1][24],a[1][77]]));
  for(const v of [p.brace,p.call,p.adaptation,p.spin,p.hand,p.turn,p.bond])
    assert.ok(v.every(x=>Math.abs(x)<=1),kind);
  if(p.fever){
    let mixed=0;
    for(let j=0;j<number;j++){
      const w=p.fever.weights.subarray(4*j,4*j+4);
      assert.ok(w.every(q=>q>=0&&q<=1));
      assert.ok(Math.abs(w.reduce((s,x)=>s+x,0)-1)<.00001);
      mixed+=+(Math.max(...w)<.90);
    }
    assert.ok(mixed>0,'no mixed controllers after actual encounters');
  }
  f.reset(seed);down.reset();
  assert.deepEqual(run(f),a,kind+' replay');
  assert.deepEqual([p.call,p.brace,p.fever?.weights],snapshot);
}
assert.equal(trajectories.size,6);

const control=build('mix'),locked=build('fever');
locked.f.wild.fever.net.weights.fill(0);
assert.deepEqual(run(control.f),run(locked.f),'a zero gate must be fixed mix');
const draw=build('draw');
const drawn=draw.f.wild;
assert.equal(drawn.nets.length,cells.length);
assert.equal(new Set(drawn.nets.map(n=>String(n.weights))).size,cells.length);
assert.equal(readStrain('cell-1'),undefined);
assert.equal(readStrain('cell999'),undefined);
assert.equal(new Set(drawn.colours).size,4);
const first=drawn.type.slice(),expected=run(draw.f);
assert.ok(new Set(first).size>=7);
draw.f.reset(seed);draw.down.reset();
assert.deepEqual(drawn.type,first);assert.deepEqual(run(draw.f),expected);
draw.f.reset(seed+1);assert.notDeepEqual(drawn.type,first);
for(const [i,{id,group}] of cells.entries()){
  assert.equal(readStrain(id),id);assert.ok(readyStrain(id));
  const {f}=build(id);
  assert.equal(f.wild.nets.length,1);
  assert.ok(f.wild.type.every(x=>!x));assert.equal(f.wild.colours[0],group);
  assert.deepEqual(f.wild.nets[0].weights,drawn.nets[i].weights);
  run(f,11);assert.ok(f.x.every(Number.isFinite));
}
console.log('Six repeatable wildcard runs and '+cells.length+' evolved variants. Neutral controls matched. Draw replay, occlusion, bounded influence, handoff and hearing passed.');
