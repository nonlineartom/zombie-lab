import assert from 'node:assert/strict';
import {FollowThrough,followInputs,followSelf} from '../src/follow.ts';
import {readStrike} from '../src/strike.ts';
import {experiment,moves} from '../training/tandem-arena.mjs';
import {branch} from '../training/follow-sample.mjs';

const actors=[-1.2,-.9].map((x,i)=>({x,y:i*.74,vx:0,vy:0,up:true,crawler:false,touching:false}));
const data={time:1,qpos:[0,0,-1.2,0,1],qvel:new Float64Array(10),xpos:[0,0,0],geom_xpos:[-.5,.2,1,-.5,-.2,1]};
const s={data,playerBody:0,groundZ:0,pxQ:0,pyQ:1,rootQ:2,pxV:0,pyV:1,rootV:2,standingPelvis:1,
  standingHead:1.8,totalMass:70,crawler:false,ctx:new Float32Array(8),out:0,pelvisR:()=>[1,0,0,0,1,0,0,0,1]};
const arms=actors.map(()=>[0,1].map(g=>({hand:{g,r:.07},last:-1,signal:new Float64Array(9)})));
const seen=[];
const choose=(x,i,prior,reason)=>{
  assert.equal(i,0);assert.equal(prior,2);assert.equal(x.length,followInputs);
  assert.ok(x.every(Number.isFinite));assert.equal(x[74],1);
  seen.push({x:x.slice(),reason});
  return 3;
};
const net=new FollowThrough(actors,[],choose);
const hidden=new FollowThrough(actors,[{x:-1.05,y:.39,w:.11,d:.8}],choose);
const start=readStrike(s,arms[0],1,.4);
const step=(n=net,d=1.01,id=2)=>n.next(0,[s,s],arms,1,.4,id,d);
net.start(0,start);
start[5]=.57;
for(let i=0;i<62;i++)assert.equal(step(),2);
assert.equal(step(),3);
assert.equal(seen.at(-1).reason,0);
assert.equal(seen.at(-1).x[36+5],0);
assert.equal(seen.at(-1).x[followSelf],1);
for(const kind of ['hand','mouth','parry','shove','grip']){
  net.observe({kind,i:0});assert.equal(step(net,1,3),3);
}
assert.equal(seen.length,1);
net.clear(0);net.observe({kind:'hand',i:0});assert.equal(step(),2);
net.start(0,start);
for(let i=0;i<100;i++)assert.equal(step(net,1.4),2);
assert.equal(step(net,1.4),3);
for(const [kind,value] of [['hand',2],['mouth',2],['parry',1],['shove',1],['grip',3]]){
  for(const n of [net,hidden]){
    n.start(0,start);
    n.observe({kind,i:1});assert.equal(step(n),2);
    n.observe({kind,i:0});
    arms[0][1].grip={};
    for(let i=0;i<120;i++)assert.equal(step(n),2);
    delete arms[0][1].grip;
    assert.equal(step(n),3);
    assert.equal(seen.at(-1).reason,value);
    assert.equal(seen.at(-1).x[followSelf],+(n===net));
  }
}
for(const pose of [start.with(14,1),start.with(24,0).with(28,0)]){
  net.start(0,pose);net.observe({kind:'shove',i:0});
  for(let i=0;i<130;i++)assert.equal(step(),2);
}
const bad=new FollowThrough(actors,[],()=>4);
bad.start(0,start);bad.observe({i:0,kind:'mouth'});
assert.throws(()=>step(bad),/Unknown follow/);

const lab=await experiment();
try{
  let active=0,changes=0;
  for(let j=0;j<10;j++){
    const t={pair:j%2?[0,1]:[1,2],index:j*3,seed:17108321+j,guard:!!(j%2),move:j%moves.length};
    const job={...t,move:moves[t.move],swap:!!(Math.floor(t.index/12)%2),until:204};
    const base=lab.run(job,undefined,true);
    const keep=lab.run({...job,react:(x,i,prior)=>prior},undefined,true);
    // A no-op must leave every measured outcome unchanged.
    assert.deepEqual({...keep,decision:null},base);
    const v=branch(lab,t);
    assert.deepEqual(branch(lab,t),v);
    if(!v)continue;
    active++;
    const y=v.slice(-48);
    changes+=+y.slice(12).some((value,k)=>value!==y[k%12]);
  }
  assert.ok(active>=4&&changes>0);
  console.log('Contact memory, grip priority, single switch and branch replay passed',active,changes);
}finally{lab.close()}
