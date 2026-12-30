import assert from 'node:assert/strict';
import {PackReach,reachSize} from '../src/packReach.ts';
import {readFile} from 'node:fs/promises';
import {huntRandom} from '../src/huntRandom.ts';
import {experiment} from '../training/tandem-arena.mjs';
import {measure,neutral,scenarios} from '../training/reach-learn.mjs';
const random=huntRandom(311),weights=Array.from({length:reachSize},()=>random()-.5);
function scene(mirror=1,blocks=[],order=[0,1,2]){
  const actor=(x,y)=>({x,y:y*mirror,vx:-.12,vy:.17*mirror,up:true,touching:x>0});
  const actors=[actor(-1,0),actor(.46,.6),actor(-.23,-1.2)];
  const arm=(g,grip=false)=>({hand:{g,r:.075},grip});
  const hands=actors.map((_,i)=>[arm(2*i,i===1),arm(2*i+1)]);
  const points=actors.flatMap((a,j)=>hands[j].flatMap((_,i)=>[.6*a.x,.7*a.y+mirror*(i?.25:-.25),1+i*.12]));
  const data={qpos:Float64Array.of(0,0,-1,0),geom_xpos:Float64Array.from(points)};
  const sims=actors.map(()=>({data,pxQ:0,pyQ:1,rootQ:2,rootV:0,out:0}));
  const bodies=order.map(j=>actors[j]),arms=order.map(j=>hands[j]);
  if(mirror<0)for(const pair of arms)pair.reverse();
  const net=new PackReach(bodies,blocks,weights);
  const read=()=>{
    const out=net.sense(0,+(mirror<0),sims,arms,2,[1,.4,0,.5,0,0,-.6,.7,-1],.23,.1,1.4,-.2,false,.04);
    return out?[...out]:null;
  };
  return {read,net,actors,arms,sims};
}
assert.throws(()=>new PackReach([],[],[1]));
assert.throws(()=>new PackReach([],[],weights.with(2,Infinity)));
const a=scene(),b=scene(-1),c=scene(1,[],[0,2,1]),first=a.read();
assert.equal(first.length,9);
assert.ok(first.every(x=>Number.isFinite(x)&&Math.abs(x)<=1.8));
assert.deepEqual(first,b.read());assert.deepEqual(first,c.read());
const moving=a.read();
assert.notDeepEqual(first,moving);assert.deepEqual(moving,b.read());
a.net.clear(0);assert.deepEqual(a.read(),first);
a.net.gain=0;assert.equal(a.read(),null);
a.net.gain=.5;assert.deepEqual(a.read(),first.map(x=>x*.5));
assert.equal(scene(1,[{x:-.68,y:0,w:.1,d:3}]).read(),null);
const d=scene();d.actors[1].up=false;d.sims[2].out=2;
assert.equal(d.read(),null);assert.equal(d.net.active[0],0);
d.actors[1].crawler=true;d.arms[1].forEach(a=>a.hand.g=-1);
assert.ok(d.read().every(Number.isFinite));
const e=scene();e.arms[1][0].grip=false;assert.notDeepEqual(e.read(),first);
const f=scene(),g=scene();f.net.detail=g.net.detail=false;
g.actors[1].y*=-1;g.arms[1][0].grip=false;
assert.deepEqual(f.read(),g.read());
// Load both archived checkpoints. Hidden neighbour details cannot
// affect the independently trained proximity-only response.
const archive=await Promise.all(['shared','presence'].map(async name=>{
  const p=JSON.parse(await readFile(new URL('../../evidence/hunt/reach-'+name+'.json',import.meta.url),'utf8'));
  assert.equal(p.detail,name==='shared');
  assert.equal(p.weights.length,reachSize);
  assert.ok(p.weights.every(Number.isFinite));
  const a=scene(),b=scene();
  for(const {net} of [a,b]){net.weights.set(p.weights);net.detail=p.detail}
  b.arms[1][0].grip=false;b.arms[1][1].grip=false;
  if(p.detail)assert.notDeepEqual(a.read(),b.read());else assert.deepEqual(a.read(),b.read());
  return p;
}));
const validation=scenarios(true,0,528);
const held=new Set(validation.map(r=>r.pair.slice().sort().join()));
assert.equal(held.size,22);
for(let i=1;i<=144;i++)for(const t of scenarios(false,i,24))assert.ok(!held.has(t.pair.slice().sort().join()));
const lab=await experiment();
try{
  let changed=0;
  for(const t of scenarios(false,13,6)){
    const play=shared=>lab.run({...t,shared},undefined,true);
    const x=play(),z=play(neutral),y=play(weights);
    assert.deepEqual(x,{...z,social:0});
    assert.deepEqual(y,play(weights));
    assert.ok(Object.values(measure(y)).every(Number.isFinite));
    if(t.seed%3===0)for(const {weights,detail} of archive){
      const archived=()=>lab.run({...t,shared:weights,detail},undefined,true);
      assert.deepEqual(archived(),archived());
    }
    changed+=+(y.damage!==x.damage||y.first!==x.first||y.low!==x.low);
  }
  assert.ok(changed>0);
}finally{lab.close()}
console.log('Shared reach passed. Mirror, permutation, occlusion, grip, neutral and replay checked.');
