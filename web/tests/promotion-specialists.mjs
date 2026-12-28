import {walkLocal} from '../src/promotionWalk.ts';
// Node, from web/: node --no-wasm-tier-up tests/promotion-specialists.mjs strides
// Probe all the solved stride states, including deliberately ineligible rigs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import * as T from 'three';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Pack} from '../src/pack.ts';
import {Promotion} from '../src/promotion.ts';
const root=new URL('../public/',import.meta.url),dest=new URL('../../evidence/promotion/specialist/',import.meta.url);
const [mj,assets,raw,family]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('lab/'+f,root),'utf8')),
  readFile(new URL('promotion.bin',root)),readFile(new URL('student.json',root),'utf8').then(JSON.parse)]);
const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
const save=(name,obj)=>writeFile(new URL(name+'.json',dest),JSON.stringify(obj,null,2)+'\n');
function span(rows,key){
  const data=rows.map(r=>r[key]);return [Math.min(...data),Math.max(...data)];
}
function checkWorld(s){
  assert.equal(s.warningCount(),0);
  assert.ok(s.data.qpos.every(Number.isFinite)&&s.data.qvel.every(Number.isFinite));
}
async function strides(){
  const h=new Horde(mj,assets,7,undefined,false,1000),p=new Promotion(h,bank,true);
  h.reset(7);p.reset(7);
  const results=[];
  try{
    for(const [i,r] of h.cast.entries()){
      if(r.policy.id==='family_preview')continue;
      const {speed,poses}=p.loops[i];
      const single=new Pack(mj,h.spec,[{xml:r.xml,opts:r.policy.simOptions}]),s=single.sims[0];
      const {data,model}=single;
      const measurements=[];
      try{
        for(const [k] of poses.entries())for(const ratio of [.67,1,1.30])for(const angle of [-.535,0,.535]){
          // The heading offset and speed bounds stress the candidate
          // acceptance limits in free space. Nothing gets pushed or posed
          // after the initial sampled stride state has been loaded.
          const yaw=1.98+angle,c=Math.cos(yaw),d=Math.sin(yaw),f=p.flow;
          f.adopt(i,-4*Math.cos(1.98),-4*Math.sin(1.98),speed*ratio*c,speed*ratio*d,yaw,k/poses.length);
          const state=p.incoming(i,i);
          single.reset(0,0,[{x:-4,y:0,yaw}]);h.traits[i].apply(s);
          data.qpos.set(state.q,s.rootQ);
          data.qvel.set(state.v,s.rootV);
          s.beginControl(false);s.prevAction.set(state.action);s.setAction(state.action);s.muscleLimits();
          mj.mj_forward(model,data);
          const dist=()=>Math.hypot(data.qpos[s.rootQ],data.qpos[s.rootQ+1]),initial=dist();
          const entered=s.posture().up;
          let stable=entered,low=false,interval=0,firstStep=0,maxStep=0,peak=0;
          for(let t=0;t<60;t++){
            const x=data.qpos[s.rootQ],y=data.qpos[s.rootQ+1];
            s.setAction(h.engines[i].act(s.observe(h.traits[i].values.speed,0,0)));
            for(let j=0;j<h.spec.substeps;j++)single.step(0,0,h.spec.player.walk_force_cap);
            const step=Math.hypot(x-data.qpos[s.rootQ],y-data.qpos[s.rootQ+1]);
            if(!t)firstStep=step;
            const post=s.posture();
            stable&&=post.up;low||=post.low;
            if(post.up)interval++;
            maxStep=Math.max(maxStep,step);peak=Math.max(peak,s.effort().power);
          }
          checkWorld(s);
          measurements.push({k,ratio,angle,entered,stable,low,interval,firstStep,maxStep,peak,gain:initial-dist()});
        }
      }finally{single.dispose()}
      const report={id:r.id,eligible:p.specialist[i],speed,phases:poses.length,
        n:measurements.length,up:measurements.filter(q=>q.entered).length,stable:measurements.filter(q=>q.stable).length,
        low:measurements.filter(q=>q.low).length,peakPower:span(measurements,'peak'),
        firstStep:span(measurements,'firstStep'),maxStep:span(measurements,'maxStep'),gain:span(measurements,'gain')};
      results.push(report);
      console.log(report);await save('stride-'+r.id,measurements);
    }
    await save('strides',results);
    for(const r of results.filter(q=>q.eligible)){
      assert.equal(r.stable,r.n,r.id+' unstable entries');
      assert.ok(r.maxStep[1]<.05&&r.gain[0]>0,r.id+' moving poorly');
    }
  }finally{p.dispose();h.dispose()}
}
const mode=process.argv[2]??'strides';
if(mode==='strides')await strides();

// Fresh gameplay reset. No manual player input or forced opportunities.
// Exercise all interactions and delay camera packets like a busy renderer.
async function play(seed,near,crowd,seconds,enabled,students=family){
  const h=new Horde(mj,assets,seed,undefined,true,crowd,true,students,true,false,
    {autoDefense:true,travel:true,near,scheduledTouch:true,treads:true});
  const p=new Promotion(h,bank,enabled),{sims,data}=h.pack,flow=p.flow;
  h.reset(seed);p.reset(seed);
  const lens=new T.PerspectiveCamera(69,16/9,.035,120),matrix=new T.Matrix4(),frustum=new T.Frustum();
  const facing=new T.Vector3(1,0,0),tmp=new T.Vector3(),focus=new T.Vector3(),sphere=new T.Sphere(new T.Vector3(),1.34);
  const visible=(x,y)=>{sphere.center.set(x,.9,-y);return frustum.intersectsSphere(sphere)};
  const rigOf=id=>id<near?p.rigIndex[id]:(id-near)%h.templates;
  const clips=[],events=[],hits=[],cameraAge=2,batch=3;
  const {player}=h.binding(),dt=h.spec.control_dt;
  assert.equal(h.cast.length,near);
  let active=0,within=0,nearest=0,specialWithin=0,lastHit,arriving;
  const proxy=j=>{
    const poses=p.loops[flow.rig[j]].poses,turn=flow.phase[j]*poses.length,k=Math.floor(turn),a=poses[k%poses.length].q,b=poses[(k+1)%poses.length].q;
    const [dx,dy]=walkLocal(flow.rig[j],a[0]+(b[0]-a[0])*(turn-k),a[1]+(b[1]-a[1])*(turn-k));
    const s=Math.sin(flow.yaw[j]),c=Math.cos(flow.yaw[j]);
    return [flow.x[j]+c*dx-s*dy,flow.y[j]+s*dx+c*dy];
  };
  const adopt=flow.adopt.bind(flow);flow.adopt=(j,...args)=>{arriving=proxy(j);adopt(j,...args)};
  const timings=[];
  try{
    for(let t=0;t<seconds/dt;t++){
      lens.position.set(data.xpos[player*3],data.xpos[player*3+2]+1.62,-data.xpos[player*3+1]);
      if(Math.hypot(h.player.vx,h.player.vy)>.25)facing.lerp(tmp.set(h.player.vx,0,-h.player.vy).normalize(),1-Math.exp(-dt*3.5));
      focus.copy(lens.position).addScaledVector(tmp.copy(facing).normalize(),3);focus.y-=.55;
      lens.lookAt(focus);lens.updateMatrixWorld();
      matrix.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix);
      clips.push({clip:matrix.toArray(),follow:-1});
      if(clips.length>cameraAge+1)clips.shift();
      if(t%batch===0)p.camera(clips.length>cameraAge?clips[0]:undefined);
      h.tick();
      const hit=h.fight.stats().event;
      if(hit&&hit!==lastHit){lastHit=hit;hits.push({person:p.ids[hit.i],...hit})}
      const q=data.qpos.slice(),v=data.qvel.slice();
      const start=performance.now();p.step();
      if(t>50)timings.push(performance.now()-start);
      if(p.event){
        const {slot:i,proxy:j,inId,outId,inX,inY,outX,outY}=p.event,s=sims[i],r=h.cast[i];
        const specialist=r.policy.id!=='family_preview',leaving=proxy(j);
        const ev={...p.event,rig:r.id,specialist,firstStep:0,balance:true,seen:null,samples:0,
          errorIn:Math.hypot(arriving[0]-inX,arriving[1]-inY),errorOut:Math.hypot(leaving[0]-outX,leaving[1]-outY)};
        events.push(ev);
        assert.ok(!specialist||enabled&&p.specialist[i]);
        assert.equal(flow.rig[j],p.rigIndex[i]);assert.equal(rigOf(inId),rigOf(outId));assert.equal(rigOf(inId),flow.rig[j]);
        assert.equal(p.ids[i],inId);assert.equal(p.proxyIds[j],outId);
        assert.equal(new Set([...p.ids,...p.proxyIds]).size,crowd);
        assert.ok(ev.receding-ev.approaching>=2.1&&ev.margin>=1.8&&ev.floor>=-.015&&ev.floor<=.005);
        assert.ok(ev.errorIn<1e-5&&ev.errorOut<1e-5);
        assert.ok(!visible(inX,inY)&&!visible(outX,outY)&&!visible(...leaving),'Visible exchange '+ev.rig);
        assert.ok(s.posture().up&&!h.actors[i].touching&&!h.actors[i].supported);
        assert.ok(!h.fight.occupied(i)&&!h.footing.occupied(i));
        assert.ok(p.clear(inX,inY,p.near[i].radius,i,j));
        assert.ok(p.clear(flow.x[j],flow.y[j],flow.radius[j],i,j));
        q.set(data.qpos.subarray(s.rootQ,sims[i+1]?.rootQ??q.length),s.rootQ);
        v.set(data.qvel.subarray(s.rootV,sims[i+1]?.rootV??v.length),s.rootV);
      }
      assert.deepEqual(data.qpos,q);assert.deepEqual(data.qvel,v);checkWorld(sims[0]);
      for(const ev of events)if(h.time>ev.at&&h.time-ev.at<1.00001){
        const i=ev.slot,a=h.actors[i];
        if(ev.samples===0)ev.firstStep=Math.hypot(a.x-ev.inX,a.y-ev.inY);
        if(ev.seen===null&&(visible(a.x,a.y)||visible(...proxy(ev.proxy))))ev.seen=h.time-ev.at;
        ev.samples++;
        if(ev.samples<=20)assert.ok(!(h.student.stats().mask&(1<<i)),'Expected full controller after transfer');
        if(!a.up)ev.balance=false;
      }
      let dMin=100;
      for(const [i,a] of h.actors.entries()){
        const d=Math.hypot(a.x-h.player.x,a.y-h.player.y);
        if(a.up)active++;
        if(d<6){within++;if(h.cast[i].policy.id!=='family_preview')specialWithin++}
        dMin=Math.min(d,dMin);
      }
      nearest+=dMin;
    }
    checkWorld(p.check.sims[0]);
    const report={seed,enabled,near,crowd,seconds,events,hits,contacts:h.contacts,student:h.student.stats(),
      compactModels:(Array.isArray(students)?students:[students]).map(b=>b.policy_id),
      within6:within*dt/seconds,specialWithin6:specialWithin*dt/seconds,nearest:nearest*dt/seconds,upright:active*dt/seconds,
      warnings:sims[0].warningCount(),scratchWarnings:p.check.sims[0].warningCount(),
      stepMean:timings.reduce((a,b)=>a+b,0)/timings.length,step95:timings.sort((a,b)=>a-b)[Math.floor(.95*timings.length)]};
    assert.ok(!report.student.failed);
    console.log(seed,near,crowd,enabled?'special':'family',report.within6.toFixed(2),report.specialWithin6.toFixed(2),
      events.map(e=>e.rig+(e.balance?'':'!')).join(' '));
    return report;
  }finally{p.dispose();h.dispose()}
}
if(mode==='game'){
  const [near=11,crowd=1000,seconds=20,seeds='7,27,1,10',cases='all',more='']=process.argv.slice(3);
  assert.ok(['on','off','all'].includes(cases)&&['','compact','family'].includes(more));
  const students=more==='compact'?[family,...JSON.parse(await readFile(new URL('specialists.json',root),'utf8'))]:family;
  for(const seed of seeds.split(',').map(Number))for(const enabled of cases==='all'?[false,true]:[cases==='on']){
    const result=await play(seed,+near,+crowd,+seconds,enabled,students);
    await save(['game',near,crowd,seconds,seed,enabled?'on':'off',more==='compact'?'compact':''].filter(x=>x!=='').join('-'),result);
  }
}

// Explicit bench setup for safety checks only. Each body starts on its own
// measured stride in clear space. Gameplay trials above use ordinary resets.
async function guards(){
  const h=new Horde(mj,assets,7,undefined,true,22,true,family,true,false,{travel:true,treads:true,scheduledTouch:true});
  const p=new Promotion(h,bank,true),{sims,data,model}=h.pack;
  const checks=[];
  try{
    for(const [i,r] of h.cast.entries()){
      if(r.policy.id==='family_preview')continue;
      h.reset(7);p.reset(7);
      const s=sims[i],f=p.flow,{speed,poses}=p.loops[i],angle=1.011,c=Math.cos(angle),d=Math.sin(angle);
      h.pack.reset(0,0,sims.map((_,k)=>({x:15,y:2*k-10,yaw:0})));
      for(const [k,z] of sims.entries()){
        h.traits[k].apply(z);
        f.adopt(k,24,2*k-10,0,0,0,0);
      }
      const phase=poses.findIndex(z=>Math.hypot(...z.v.slice(3,6))<1.55&&Math.abs(z.v[2])<.65)/poses.length;
      assert.ok(phase>=0);
      f.adopt(i,-8*c,-8*d,speed*c,speed*d,angle,phase);
      const start=p.incoming(i,i);
      data.qpos.set(start.q,s.rootQ);data.qvel.set(start.v,s.rootV);
      s.beginControl(false);s.prevAction.set(start.action);s.setAction(start.action);s.muscleLimits();
      mj.mj_forward(model,data);h.sense();
      for(const [k,a] of h.actors.entries()){p.near[k].x=a.x;p.near[k].y=a.y}
      f.adopt(i,-4*c,-4*d,speed*c,speed*d,angle,.25);
      const lens=new T.PerspectiveCamera(69,16/9,.035,120);
      lens.position.set(0,1.62,0);lens.lookAt(3*c,1.07,-3*d);lens.updateMatrixWorld();
      p.camera({clip:new T.Matrix4().multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse).toArray(),follow:-1});
      p.previous=p.view;p.hold.fill(Infinity);p.hold[i]=0;
      const q=data.qpos.slice(),v=data.qvel.slice(),ids=p.ids.slice(),proxies=p.proxyIds.slice();
      const veto=reason=>{
        p.consider();
        assert.equal(p.count,0,r.id+' '+reason);assert.equal(p.event,undefined);
        assert.deepEqual(data.qpos,q);assert.deepEqual(data.qvel,v);
        assert.deepEqual(p.ids,ids);assert.deepEqual(p.proxyIds,proxies);
        checks.push({rig:r.id,reason});
      };
      if(r.id==='lanky_stalker'){
        assert.ok(!p.specialist[i]);veto('rejected unstable stride bank');continue;
      }
      assert.ok(p.specialist[i]);assert.ok(s.posture().up);
      p.specialist[i]=false;veto('specialists disabled');p.specialist[i]=true;
      const yaw=f.yaw[i],v0=f.speed[i];
      f.yaw[i]+=1;veto('heading outside sampled range');f.yaw[i]=yaw;
      f.speed[i]=speed*.55;veto('too slow');f.speed[i]=speed*1.35;veto('too fast');f.speed[i]=v0;
      p.follow=i;veto('target locked');p.follow=-1;
      h.actors[i].up=false;veto('posture lost');h.actors[i].up=true;
      h.fight.locked[i]=1;veto('combat locked');h.fight.locked[i]=0;
      const orig=p.incoming.bind(p);
      p.incoming=(k,j)=>{const state=orig(k,j);state.q[2]+=.2;return state};
      veto('airborne');
      p.incoming=(k,j)=>{const state=orig(k,j);state.q[2]-=.1;return state};
      veto('deep floor overlap');p.incoming=orig;
      const neighbour=(i+1)%11,nx=f.x[neighbour],ny=f.y[neighbour];
      f.x[neighbour]=f.x[i];f.y[neighbour]=f.y[i];veto('incoming occupied');
      f.x[neighbour]=-8*c;f.y[neighbour]=-8*d;veto('outgoing occupied');
      f.x[neighbour]=nx;f.y[neighbour]=ny;
      p.consider();
      assert.equal(p.count,1,r.id+' should pass with every obstruction removed');
      assert.equal(p.event.inId,i+11);
      assert.equal(p.event.outId,i);
      assert.ok(Math.abs(f.yaw[i]-angle)<1e-5,'Heading lost on '+r.id);
      assert.ok(s.posture().up);
      assert.equal(p.ids[i],i+11);assert.equal(p.proxyIds[i],i);
      p.camera();
      for(let t=0;t<50;t++){
        h.tick();p.step();checkWorld(s);
        assert.equal(p.count,1);assert.ok(s.posture().up,r.id+' lost balance');
      }
      checks.push({rig:r.id,reason:'positive control and 50 stable live decisions'});
    }
    await save('guards',checks);
    console.log(checks.length+' specialist controls passed.');
  }finally{p.dispose();h.dispose()}
}
if(mode==='guards')await guards();

if(mode==='report'){
  const {readdir}=await import('node:fs/promises');
  const files=(await readdir(dest)).filter(name=>/^game-\d+-(1000|6000)-20-\d+-on(-compact)?\.json$/.test(name)).sort();
  const read=name=>readFile(new URL(name,dest),'utf8').then(JSON.parse);
  const groups=new Map();
  for(const name of files){
    const [a,b]=await Promise.all([read(name.replace('-on','-off')),read(name)]);
    // Earlier family-only logs predate the per-run array of model names.
    if(!name.endsWith('-compact.json')){
      a.compactModels??=[family.policy_id];b.compactModels??=[family.policy_id];
    }
    const key=[a.crowd,a.near,a.compactModels.join(',')].join('/');
    assert.deepEqual(a.compactModels,b.compactModels);
    assert.equal(a.seed,b.seed);assert.equal(a.enabled,false);assert.equal(b.enabled,true);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([a,b]);
  }
  const summary=rows=>{
    const events=rows.flatMap(r=>r.events),specialists=events.filter(e=>e.specialist);
    const avg=key=>rows.reduce((sum,r)=>sum+r[key],0)/rows.length;
    for(const r of rows){
      assert.equal(r.warnings+r.scratchWarnings,0);
      assert.ok(!r.student.failed);
    }
    const ranges=es=>es.length?{
      firstStep:span(es,'firstStep'),margin:span(es,'margin'),floor:span(es,'floor'),
      errorIn:span(es,'errorIn'),errorOut:span(es,'errorOut'),
      visibleAfter:es.some(e=>e.seen!==null)?Math.min(...es.map(e=>e.seen??Infinity)):null,
      balancedFullSecond:es.filter(e=>e.samples===50&&e.balance).length,
      shortened:es.filter(e=>e.samples<50).length,unbalanced:es.filter(e=>!e.balance).length
    }:null;
    return {total:events.length,specialists:specialists.length,within6:avg('within6'),
      specialWithin6:avg('specialWithin6'),upright:avg('upright'),nearest:avg('nearest'),stepMean:avg('stepMean'),
      ranges:ranges(events),specialistRanges:ranges(specialists),
      entries:rows.flatMap(r=>r.events.filter(e=>e.specialist).map(e=>({
        seed:r.seed,rig:e.rig,id:e.inId,at:e.at,range:e.approaching,was:e.receding,
        contacts:r.hits.filter(hit=>hit.person===e.inId&&hit.t>e.at).map(hit=>[hit.t,hit.kind,hit.damage])
      })))};
  };
  const report=[...groups.values()].map(group=>{
    const {near,crowd,compactModels}=group[0][0];
    const before=summary(group.map(g=>g[0])),after=summary(group.map(g=>g[1]));
    const seeds=group.map(g=>g[0].seed),pairs=group.length;
    console.log(crowd,near,compactModels?.length??1,pairs,'swaps',before.total,after.total,'specialists',after.specialists,'within',before.within6.toFixed(3),after.within6.toFixed(3),'within(special)',before.specialWithin6.toFixed(3),after.specialWithin6.toFixed(3),'balanced',after.ranges?.unbalanced??0,'lost');
    return {near,crowd,compactModels,seeds,pairs,before,after};
  });
  await save('summary',report);
}
