// Reconstruct force vectors from the unmodified solver on every physics tick.
// The measurement is independent of the client-side markers and animations.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {laboratory,checkStart,checkEnd,encode} from '../training/siege.mjs';
import {paired} from '../training/surge-compare.mjs';
import {extraRigs} from '../src/packIntent.ts';
const load=async key=>JSON.parse(await readFile(new URL('../public/teen-'+key+'.json',import.meta.url)));
const lab=await laboratory();
const assembly=[0,1,2,3,4,5,6,7,8,9,10,...extraRigs];
const h=await lab({mode:'cell66',assembly,field:true,surge:'run',reflex:(await load('drive')).weights});
h.surge.net={...h.surge.net,...await load('pace')};
const {mj,model:m,sims,data:d}=h.pack;
const r=h.surge.index,s=sims[r],root=s.rootQ;
assert.equal(r,5);assert.equal(h.cast[r].id,'hoodie_teen');
const f=new mj.DoubleBuffer(6),dt=s.dt;
const roots=new Map(sims.map((a,i)=>[a.pelvis,i]));
const owner=g=>roots.get(s.bodyRoot[s.geomBody[g]]);
const name=g=>mj.mj_id2name(m,1,s.geomBody[g])?.replace(/_p\d+$/,'');
const original=h.pack.step.bind(h.pack);
const close=(x,y,e=.000001)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=e,[x,y].join(' vs '));
const results=[];
function instrument(){
  const q=d.qpos;
  const log={on:h.surge.enabled,events:[],end:false,low:false,flight:0,fast:0,advance:0};
  results.push(log);
  const from=q[root],poses=[];
  let flight=0;
  h.pack.step=(...args)=>{
    original(...args);
    assert(d.xfrc_applied.every(x=>x===0)&&d.qfrc_applied.every(x=>x===0));
    const t=d.time,body=s.posture(),contacts=d.contact;
    let grounded=false;
    for(let k=0;k<d.ncon;k++){
      const c=contacts.get(k);
      try{
        const a=owner(c.geom1),b=owner(c.geom2);
        if(c.dist>0||a===b||a!==r&&b!==r)continue;
        const sign=b===r?-1:1,other=b===r?a:b,g=b===r?c.geom2:c.geom1;
        const part=name(g);
        if(/foot/.test(part))grounded=true;
        if(other===undefined)continue;
        mj.mj_contactForce(m,d,k,f);
        const w=f.GetView();
        if(w[0]<=0)continue;
        const impulse=k=>sign*dt*[0,1,2].reduce((sum,j)=>sum+w[j]*c.frame[j*3+k],0);
        log.events.push({other,t,part,x:impulse(0),y:impulse(1),up:sims[other].posture().up});
      }finally{c.delete()}
    }
    contacts.delete();
    poses.push(q[root]);
    const speed=poses.length>60?(q[root]-poses[poses.length-61])/.30:0;
    if(body.low)log.low=true;
    if(!log.low)log.fast=Math.max(log.fast,speed);
    if(!grounded&&speed>1.4&&log.events.length===0&&q[root+2]>.69*s.standingPelvis)flight+=dt;
    else flight=0;
    log.flight=Math.max(log.flight,flight);
    log.advance=q[root]-from;log.end=body.up;
    for(let j=s.firstMotor;j<s.firstMotor+s.nAct;j++){
      assert(m.actuator_forcelimited[j]);
      assert(d.actuator_force[j]>=m.actuator_forcerange[2*j]-1e-7&&d.actuator_force[j]<=m.actuator_forcerange[2*j+1]+1e-7);
    }
  };
}
try{
  const reset=h.reset.bind(h);
  h.reset=(...args)=>{reset(...args);instrument()};
  const outputs=[];
  for(const seed of [9296743,31137960]){
    const result=paired(h,seed,9,true);
    const active=results.at(-2),walk=results.at(-1);
    assert(active.on&&!walk.on);
    for(const [test,z] of [[result.on,active],[result.off,walk]]){
      close(z.advance,test.moved);assert.equal(z.low,test.down);
      assert(test.peak<=z.fast+.02);
    }
    assert(active.fast>2.1&&walk.fast<1.42);
    assert(result.on.scatter>=3&&result.off.scatter===0);
    if(seed===9296743){
      close(result.on.peak,2.141273);assert(result.on.down);
      assert.equal(result.on.passed,8);assert.equal(result.off.passed,0);
      assert.equal(result.on.count,9);assert.equal(result.on.scatter,4);
      assert.equal(result.active.dispersed,3);assert.equal(result.walker.dispersed,1);
      const target=result.impacts.find(a=>a.i===3);
      assert.equal(target.part,'l_upper_arm');close(target.t,3.135);
      const samples=active.events.filter(a=>a.other===3&&a.t<=target.t+.25);
      const total=samples.reduce((v,c)=>v+c.y,0);
      const arms=samples.filter(a=>/arm|hand/.test(a.part)).reduce((v,c)=>v+c.y,0);
      close(total,target.pushY);close(arms,target.armY);
      assert(total>63&&arms>20&&samples[0].up);
      assert(target.active.lateral>.54&&target.walker.lateral<.14);
    }else{
      close(result.on.peak,2.209125);assert(!result.on.down);
      assert.equal(result.on.passed,5);assert.equal(result.on.scatter,3);
      assert(active.flight>=.05);assert(active.end);
    }
    outputs.push({seed,start:result.start,on:result.on,off:result.off,observed:results.slice(-2).map(({events,...rec})=>({...rec,samples:events.length}))});
    console.log(encode(outputs.at(-1)));
  }
  h.pack.step=original;h.reset=reset;
  // Mid-run requests affect motor commands on future steps only. Releasing
  // has to return control to walking, without warping any joint.
  h.surge.enabled=false;h.reset(31137960);assert.equal(checkStart(h),outputs[1].start);
  for(let i=0;i<32;i++)h.tick();
  assert.equal(h.surge.blend,0);
  const q=d.qpos.slice(),v=d.qvel.slice();
  h.surge.enabled=true;
  assert.deepEqual(d.qpos.slice(),q);assert.deepEqual(d.qvel.slice(),v);
  for(let i=0;i<25;i++)h.tick();
  assert(h.surge.blend>.2);
  h.surge.enabled=false;
  for(let i=0;i<10;i++)h.tick();
  assert.equal(h.surge.blend,0);checkEnd(h);
  h.reset(9296743);assert.equal(h.burst.stats().hits.length,0);
  assert.equal(h.burst.stats().passed,0);assert.equal(h.burst.stats().downAt,0);
}finally{f.delete();h.dispose()}
