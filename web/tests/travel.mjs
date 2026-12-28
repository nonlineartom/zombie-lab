// From web/: node tests/travel.mjs
import {strict as assert} from 'node:assert';
import {readFile,writeFile} from 'node:fs/promises';
import {travel} from '../src/travel.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
const out=new URL('../../evidence/travel/',import.meta.url);
const {rigs}=JSON.parse(await readFile(new URL('sample.json',out)));
const dt=1/30;
const base=new CrowdFlow(11,0);
assert.equal(base.learned,false);

for(const {i,pace} of rigs){
  const yaw=new Float32Array([0,Math.PI/2]),vx=new Float32Array(2),vy=new Float32Array(2);
  for(let k=0;k<720;k++){
    const a=.001*k*k+.1,u=Math.cos(a),v=Math.sin(a);
    const command=pace*(1.8+1.8*Math.sin(k*.013));
    const waypoint=(k%195)>103,h=[1/60,1/30,1/20][k%3];
    travel(i,h,u,v,command,yaw,vx,vy,0,waypoint);
    travel(i,h,-v,u,command,yaw,vx,vy,1,waypoint);
    assert.ok(Math.abs(yaw[0])<=Math.PI+1e-6);
    assert.ok(Math.hypot(vx[0],vy[0])<=1.8*pace+1e-6);
    // A quarter turn of both state and commands must rotate the prediction.
    assert.ok(Math.hypot(vx[1]+vy[0],vy[1]-vx[0])<.00005);
  }
  for(let k=0;k<450;k++)travel(i,dt,0,0,0,yaw,vx,vy,0);
  assert.ok(Math.hypot(vx[0],vy[0])<1e-6);
}
const replay=new CrowdFlow(100,751,district,true);
function run(){
  replay.reset(751);
  for(let i=0;i<150;i++)replay.step(dt,0,0);
  return [replay.x.slice(),replay.y.slice(),replay.yaw.slice(),replay.phase.slice()];
}
assert.deepEqual(run(),run());

// A full reversal gives each asymmetric gait both sides of a long wall.
// Start each leg by acquiring a target, never prescribing a path.
const legs=[];
for(const learned of [true,false]){
  for(const {i,id,pace} of rigs){
    const rows=[];
    for(let seed=0;seed<8;seed++){
      const flow=new CrowdFlow(1,seed,[{x:0,y:0,w:1,d:8}],learned);
      flow.rig[0]=i;flow.radius[0]=base.radius[i];
      flow.adopt(0,-5,0,0,0,0,0);
      for(const goal of [5,-5]){
        const max=Math.ceil((17/pace+32)/dt);
        let detour=false,k=0;
        for(;k<max;k++){
          flow.step(dt,goal,0);
          const x=flow.x[0],y=flow.y[0],r=flow.radius[0];
          if(Math.abs(x)<.5+r-.0001){
            detour=true;
            assert.ok(Math.abs(y)>4+r-.0001);
          }
          if(Math.hypot(x-goal,y)<=.8)break;
        }
        rows.push(k<max&&detour?+((k+1)*dt).toFixed(3):null);
      }
    }
    const arrived=rows.filter(t=>t!==null);
    const row={learned,id,requested:rows.length,arrived:arrived.length,
      meanSec:+(arrived.reduce((s,t)=>s+t,0)/arrived.length).toFixed(3)};
    console.log(id,learned?'learned':'reference',row.arrived+'/'+row.requested,row.meanSec+' s');
    legs.push(row);
  }
}
await writeFile(new URL('detours.json',out),JSON.stringify(legs,null,2)+'\n');
assert.ok(legs.every(r=>r.requested===r.arrived));
