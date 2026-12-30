import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {SearchNet,Search,searchSize} from '../src/search.ts';
import {SearchMap,searchInputs} from '../src/searchMap.ts';
import {searchWeights} from '../src/searchWeights.ts';
import {SwarmFlock} from '../src/swarmFlock.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {obstacles,HX,HY} from '../src/arena.ts';

const fixture=JSON.parse(await readFile(new URL('fixtures/search.json',import.meta.url)));
assert.equal(searchWeights.length,searchSize);
assert.throws(()=>new SearchNet(searchWeights.slice(1)));
assert.throws(()=>new SearchNet(searchWeights.with(33,NaN)));
const net=new SearchNet(searchWeights);
assert.throws(()=>net.predict(new Float32Array(2)));
let error=0;
for(const [k,x] of fixture.x.entries()){
  assert.equal(x.length,searchInputs);
  net.predict(Float32Array.from(x));
  assert.equal(net.cell,fixture.cells[k]);
  const actual=[net.along,net.side,net.peak];
  [...fixture.xy[k],fixture.peaks[k]].forEach((v,j)=>{error=Math.max(error,Math.abs(actual[j]-v))});
}
assert.ok(error<2e-5,'Search model mismatch '+error);

// The container hides the player from the first zombie. A second one,
// just around the corner, can relay a sighting on the next sample.
const f=new SwarmFlock(2,1327,obstacles);
const zero=()=>new Float32Array(2);
const b={x:new Float32Array([-4.4,-4]),y:new Float32Array([3.3,1.2]),yaw:zero(),
  floorHeight:zero(),vx:zero(),vy:zero(),radius:new Float32Array([.34,.34])};
const a={x:b.x[0],y:b.y[0],vx:0,vy:0,touching:false};
const search=new Search(2,obstacles,0,searchWeights),last=new Search(2,obstacles,0);
const sample=(x,y)=>{
  f.update(.2,x,y,b);
  const memory=[...f.goalX,...f.goalY,...f.age];
  search.sample(0,a,0,f);last.sample(0,a,0,f);
  assert.deepEqual([...f.goalX,...f.goalY,...f.age],memory,'predictions fed back into reports');
};
sample(-1,1.2);
assert.deepEqual([...f.seen],[0,1]);
assert.equal(search.target(0).kind,2);
sample(-1,1.2);
assert.equal(search.target(0).kind,1);assert.ok(Math.abs(f.age[0]-.2)<1e-5);
assert.equal(last.target(0).x,f.goalX[0]);
assert.notDeepEqual(search.target(0),last.target(0));
const state=new SearchMap(obstacles,HX,HY).read(0,a,0,f);
assert.deepEqual(new Set(state.slice(12)),new Set([-1,0,1]));
for(let j=0;j<33;j++)sample(-1,3);
assert.equal(search.target(0).kind,2);assert.equal(f.confidence[0],0,'expired report echoed');
sample(-3.99,2.4);
assert.equal(search.target(0),undefined);
search.guard(0,a,0,f,{x:-1,y:3,vx:3,vy:-1},.02);
assert.equal(search.target(0).kind,1,'kept tracking between samples');
search.clear(0,a,0);
assert.equal(search.target(0).kind,2);assert.equal(search.target(0).age,99);

// Same zombie and same random draws. Vary true position and velocity
// behind a barrier, once inside attack range, once outside the student
// switch. A single decision exercises routing, chase, attention and combat.
const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets,student,rush]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f)),
  asset('student.json').then(JSON.parse),asset('hunt-rush.json').then(JSON.parse)]);
const hunt=liveHunt({mix:'fast',shuffle:0,quiet:false,sight:true},rush);
assert.equal(hunt.search,searchWeights);
const h=new Horde(mj,{...assets,cast:assets.cast.slice(0,1)},83,undefined,true,0,true,[student],true,true,
  {hunt,scheduledTouch:true});
try{
  const s=h.pack.sims[0],d=h.pack.data;
  function decide(px,py,vx,vy,visible=false,sight=true){
    hunt.sight=sight;
    h.reset(313);
    h.pack.reset(px,py,[{x:-3.13,y:-3.48,yaw:0}]);
    h.traits[0].apply(s);
    d.qvel[s.pxV]=vx;d.qvel[s.pyV]=vy;
    h.sense();
    assert.ok(!h.overlapAtRest());
    h.tick({vx,vy});
    assert.equal(!!h.hunt.flock.seen[0],visible);
    const frame=h.frame().hunt;
    assert.equal(!!frame.search,sight);
    if(sight)assert.equal(frame.search[3],visible?0:2);
    return {aim:{...h.navigator.minds[0].aim},obs:s.obs.slice(),motor:s.prevAction.slice(),
      neck:h.attention.heads[0].state.slice(),student:h.student.stats().mask,
      rush:h.rush.blend[0],plan:frame.plan[0],report:frame.search};
  }
  for(const key of ['aggressive','fast','boisterous','clever']){
    hunt.mix=key;
    const close=decide(-1.54,-3.4,0,1.1);
    const far=decide(1.8,-3,-.7,.2);
    assert.deepEqual(close,far,'hidden player changed motor decisions for '+key);
    assert.equal(close.plan,-1);
  }
  assert.notDeepEqual(decide(-3.45,-2.18,0,.27,true).motor,decide(-3.69,-4.73,.25,0,true).motor);
  assert.notDeepEqual(decide(-1.54,-3.4,0,1.1,false,false).motor,decide(1.8,-3,-.7,.2,false,false).motor);
}finally{h.dispose()}
console.log('Search parity',error,'relay, expiry and concealed player motor invariance passed.');
