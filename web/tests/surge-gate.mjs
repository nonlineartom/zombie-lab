import assert from 'node:assert/strict';
import {SurgeGate,surgeSize} from '../src/surgeGate.ts';
import {SurgeTrace} from '../src/surgeTrace.ts';
import {start,transfer,layout} from '../training/surge-arena.mjs';

assert.equal(start.length,surgeSize);
assert.throws(()=>new SurgeGate(1,[1]),/Invalid/);
assert.throws(()=>new SurgeGate(1,start.map(()=>NaN)),/Invalid/);
const gate=new SurgeGate(1,transfer);
const person={x:4,y:0};
const walker=(x,y)=>({x,y,vx:.2,vy:0,up:true,touching:false,crawler:false});
const actor=walker(0,0),sim={out:0,pelvisR:()=>[1,0,0,0,1,0,0,0,1]};
const traits={ranges:{speed:[.5,1.5]},values:{speed:.8}};
const model={
  flock:{seen:[1],density:[.1],pressure:[0]},risk:[.01],heard:[.5],roles:[0],
  traffic:{throttle:[1]},pulse:{pace:[1.7],sin:[.4]},
  pace:()=>{assert.equal(gate.enabled,false);return .8},
};
function pace(){
  gate.update(model,[actor],[sim],[traits],person);
  return gate.pace(0,.8);
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' '+b);
near(pace(),.8+.7*(1.5-.8));
model.pulse.pace[0]=.45;
near(pace(),.8*.45);
model.pulse.pace[0]=1.8;
model.traffic.throttle[0]=.8;
assert.ok(pace()<=1.2&&pace()>.8);
model.traffic.throttle[0]=1;
for(const [v,k,bad] of [[actor,'up',false],[actor,'touching',true],[actor,'crawler',true],
  [sim,'out',1],[person,'x',1.92],[model.risk,0,.5],[model.flock.seen,0,0],[model.traffic.throttle,0,.41]]){
  const before=v[k];v[k]=bad;
  assert.equal(pace(),.8);assert.equal(gate.scale[0],0);v[k]=before;
  assert.ok(pace()>.8);
}
gate.weights.fill(0);gate.weights[13]=5;
const initial=()=>{gate.reset();return pace()};
const first=initial();
assert.ok(pace()>first);
near(initial(),first);gate.clear(0);assert.equal(gate.pace(0,.8),.8);
const pulse=model.pulse;model.pulse=undefined;assert.equal(pace(),.8);model.pulse=pulse;

function track({barrier=false,reverse=false,gap=-1,stopped=false,side=false}={}){
  const trace=new SurgeTrace(3,barrier?[{x:.25,y:.5,w:2,d:.15}]:[]);
  const group=[walker(0,0),walker(0,1),walker(0,4.2)];
  const sims=group.map(()=>sim);
  const target={x:reverse?-7:7,y:0};
  function run(){
    for(let j=0;j<9;j++){
      for(const a of group){
        const move=j<=4?j*.05:.2+(j-4)*.18;
        if(side)a.y=(a.base??=a.y)+move;
        else a.x=stopped?0:move;
      }
      group[0].touching=j===gap;
      if(stopped)target.x-=.22;
      trace.sample(group,sims,target);
      if(j<8)assert.equal(trace.rising[0],0);
    }
    return [...trace.eligible,...trace.rising,...trace.near];
  }
  const score=run();trace.reset();
  assert.ok(!trace.rising.some(Boolean));assert.equal(trace.near[0],-1);
  if(!side)assert.deepEqual(run(),score);
  return score;
}
assert.deepEqual(track(),[1,1,1,1,1,1,1,0,-1]);
assert.deepEqual(track({gap:3}),[0,1,1,0,1,1,-1,-1,-1]);
assert.deepEqual(track({barrier:true}).slice(6),[-1,-1,-1]);
for(const trial of [{reverse:true},{stopped:true},{side:true}]){
  assert.equal(track(trial)[3],0);
}
const tasks=Array.from({length:100},(_,i)=>layout(i,72901));
for(const {mode,scatter} of tasks.slice(0,4)){
  const rows=tasks.filter(t=>t.mode===mode&&t.scatter===scatter);
  assert.equal(rows.length,25);
  assert.equal(rows.filter(t=>!t.guard).length,5);
  assert.equal(new Set(rows.filter(t=>t.pattern).map(t=>t.pattern)).size,5);
  assert.equal(rows.filter(t=>t.pattern&&!t.guard).length,1);
}
console.log('Surge memory, transfer, traffic ceilings, real acceleration, visible peers and draws passed.');
