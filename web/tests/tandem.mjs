import assert from 'node:assert/strict';
import {Tandem,waitTicks,pairInputs} from '../src/tandem.ts';
import {experiment} from '../training/tandem-arena.mjs';
import {followers,pairs} from '../training/tandem-sample.mjs';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';

// Extra knee geometry alone does not make the one-legged soldier walk.
// Derive eligibility from the same controller and effectors as live play.
const assets=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),true);
const check=new Horde(await loadMujoco(),assets,17,undefined,true);
try{
  const expected=check.pack.sims.flatMap((s,i)=>!s.crawler&&check.fight.arms[i].some(a=>a.hand.g>=0)?[i]:[]);
  assert.deepEqual(followers,expected);
  assert.equal(new Set(pairs.flatMap(t=>t.pair)).size,26);
  assert.equal(new Set(pairs.map(t=>t.pair.slice().sort((a,b)=>a-b).join())).size,pairs.length);
}finally{check.dispose()}

// A local timing choice is never a command to stop the player's motion.
const actors=[-1.7,-1.15].map((x,i)=>({x,y:i*.74,vx:0,vy:0,up:true,crawler:false,touching:false}));
const data={qpos:[0,0,-1.7,0,1],qvel:new Float64Array(10),xpos:[0,0,0],geom_xpos:[-.5,.2,1,-.5,-.2,1]};
const s={data,playerBody:0,groundZ:0,pxQ:0,pyQ:1,rootQ:2,pxV:0,pyV:1,rootV:2,standingPelvis:1,
  standingHead:1.8,totalMass:70,crawler:false,ctx:new Float32Array(8),out:0,pelvisR:()=>[1,0,0,0,1,0,0,0,1]};
const arms=actors.map(()=>[0,1].map(g=>({hand:{g,r:.07},last:-1})));
const step=t=>t.wait(0,[s,s],arms,2,.8,1.7);
let calls=0;
const timed=new Tandem(actors,[],(x,i)=>{
  calls++;assert.equal(i,0);assert.equal(x.length,pairInputs);assert.ok(x.every(Number.isFinite));
  assert.equal(x[34],1);assert.equal(x[48],+actors[1].touching);
  return 2;
});
for(let j=0;j<50;j++)assert.equal(step(timed),j<waitTicks[2]);
assert.equal(calls,1);
const hidden=new Tandem(actors,[{x:-1.4,y:.4,w:.1,d:1.2}],()=>assert.fail('Waited through cover'));
assert.equal(step(hidden),false);
for(const change of [{x:-1.7,y:0},{up:false},{x:-3.9},{x:1.62,y:0}]){
  timed.clear(0);
  const old=actors[1];actors[1]={...old,...change};
  assert.equal(step(timed),false);actors[1]=old;
}
timed.clear(0);actors[0].crawler=true;assert.equal(step(timed),false);actors[0].crawler=false;
timed.clear(0);arms[0][1].grip={};assert.equal(step(timed),false);delete arms[0][1].grip;
timed.clear(0);actors[0].touching=true;assert.equal(step(timed),false);actors[0].touching=false;
assert.equal(calls,1);
assert.throws(()=>step(new Tandem(actors,[],()=>4)),/Unknown reach/);
assert.throws(()=>step(new Tandem(actors,[],()=>1.3)),/Unknown reach/);
timed.clear(0);assert.equal(step(timed),true);assert.equal(timed.remaining[0],15);
actors[0].touching=true;assert.equal(step(timed),false);actors[0].touching=false;
assert.equal(step(timed),false);assert.equal(timed.remaining[0],0);
timed.clear(0);assert.equal(step(timed),true);
assert.equal(timed.wait(0,[s,s],arms,0,0,.87),false);
assert.equal(step(timed),false);

const lab=await experiment();
try{
  let active=0,changed=0;
  for(let j=0;j<9;j++){
    const job={pair:[0,1],seed:90310623+j,move:['cross','back','cut','hold','dodge','flee'][Math.floor(j/2)],guard:!!(j%2)};
    const base=lab.run(job,undefined,true);
    const instant=lab.run(job,()=>0,true);
    assert.deepEqual({...instant,decision:null},base);
    const r=lab.match(job);
    if(!r)continue;
    active++;
    assert.equal(r.y.length,waitTicks.length);
    changed+=+r.y.slice(1).some(v=>v.some((a,k)=>a!==r.y[0][k]));
    assert.deepEqual(lab.match(job),r);
  }
  assert.ok(active>=2&&changed>0);
  console.log('Tandem limits, exact approach, immediate replay and matched timing outcomes passed',active,changed);
}finally{lab.close()}
