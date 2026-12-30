import assert from 'node:assert/strict';
import {RushWindow,windowSteps,windowInputs} from '../src/rushWindow.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {surgeArena,layout} from '../training/surge-arena.mjs';
import {features,roll,initialGates} from '../training/window-sample.mjs';

const body={id:'runner',up:true,crawler:false,touching:false,x:0,y:0,vx:.4,vy:0,supported:false};
const actors=[body],sims=[{out:0,totalMass:64,standingHead:1.67,groundZ:0}];
const traits=[{ranges:{speed:[.5,1.25]}}],p={x:4,y:0};
const m={roles:[1],risk:[.02],heard:[.1],flock:{density:[.05],seen:[1]},pulse:{sin:[.6],cos:[.8],pace:[.54]}};
const scale=new Float32Array(1);
let picks=0;
const policy=new RushWindow(1,[],10,10,(i,id,x)=>{
  assert.equal(id,'runner');assert.equal(i,0);
  assert.equal(x.length,windowInputs);assert.equal(x[45],1);
  assert.ok(x.every(Number.isFinite));picks++;return 1;
});
policy.view.read=()=>new Float32Array(48);
function step(level=-.4){
  scale[0]=level;policy.apply(m,actors,sims,traits,p,scale);return scale[0];
}
for(let k=0;k<5;k++)assert.ok(step()===0);
assert.equal(picks,0);
assert.ok(Math.abs(step()+.224)<1e-6);
assert.ok(Math.abs(step(.45)-.45)<1e-6);
body.touching=true;assert.ok(step()===0);body.touching=false;
for(let k=3;k<windowSteps;k++)assert.ok(step()===0);
assert.equal(picks,1);assert.ok(step()<0);
m.flock.seen[0]=0;assert.ok(step()===0);
policy.reset();assert.equal(policy.remaining[0],0);
for(let k=0;k<30;k++)assert.ok(step()===0);
assert.equal(picks,2);
m.flock.seen[0]=1;
for(const key of ['crawler','touching']){
  body[key]=true;assert.ok(step()===0);body[key]=false;
}
body.up=false;assert.ok(step()===0);body.up=true;
sims[0].out=1;assert.ok(step()===0);sims[0].out=0;
p.x=1.95;assert.ok(step()===0);
assert.equal(picks,2);

const lab=await surgeArena(),weights=await initialGates();
const task=layout(2,799115853,6);
try{
  const base=lab.run(task);
  let seen=0;
  const quiet=new RushWindow(26,obstacles,HX,HY,()=>{seen++;return 0});
  const steady=lab.run({...task,weights,window:quiet});
  assert.ok(seen>=10);
  for(const k of ['stats','initial','startXY'])assert.deepEqual(steady[k],base[k]);
  assert.deepEqual(steady.r.route,base.r.route);assert.deepEqual(steady.r.events,base.r.events);
  const first=roll(lab,task,weights);
  assert.equal(first.rows.length%features,0);
  const count=[0,0,0];
  for(let k=0;k<first.rows.length;k+=features){
    const [id,action,fall,down,rise,linked,advance,reach,touch]=first.rows.slice(k+windowInputs,k+features);
    assert.ok(first.roster[id]&&Number.isInteger(action)&&action>=0&&action<3);
    count[action]++;
    assert.ok([fall,rise,linked,reach,touch].every(a=>a===0||a===1));
    assert.ok(down>=0&&down<=fall&&linked<=rise&&Number.isFinite(advance));
  }
  assert.ok(count.every(Boolean));assert.deepEqual(lab.run(task).stats,base.stats);
  assert.deepEqual(roll(lab,task,weights),first);
  console.log('Verified all three rush choices, repeatability, ordinary pace and withdrawal on loss of sight or contact.');
}finally{lab.close()}
