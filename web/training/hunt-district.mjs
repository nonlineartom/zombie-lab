// Headless production physics, camera-driven handoffs and crowd inference.
// No renderer. Worker timings include the snapshot and exclude test checks.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import * as T from 'three';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Promotion} from '../src/promotion.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {persona,personas} from '../src/persona.ts';

const file=f=>new URL('../public/'+f,import.meta.url);
const json=async f=>JSON.parse(await readFile(file(f),'utf8'));
const step=.02;
function quantiles(samples){
  const a=samples.slice().sort((a,b)=>a-b);
  const q=f=>a[Math.floor((a.length-1)*f)];
  return {mean:a.reduce((a,b)=>a+b,0)/a.length,p50:q(.5),p95:q(.95),max:q(1),
    over20:a.filter(v=>v>20).length/a.length};
}
export async function districtLab(){
  const [mj,assets,raw,student,specialists,rush]=await Promise.all([loadMujoco(),
    loadCast(f=>readFile(file('lab/'+f),'utf8')),readFile(file('promotion.bin')),
    json('student.json'),json('specialists.json'),json('hunt-rush.json')]);
  const bank=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
  return function run({crowd=1000,near=23,seconds=12,seed=81,shuffle=0,quiet=false,drive=false,sight=false,baseline=false,mix='mixed',
    rhythm=false,weights,observe}){
    const settings={shuffle,quiet,mix,sight,rhythm};
    const hunt=baseline?undefined:liveHunt(settings,rush,undefined,'district');
    if(hunt&&weights)hunt.pulse=weights;
    const h=new Horde(mj,assets,seed,undefined,true,crowd,true,[student,...specialists],true,true,
      {hunt,autoDefense:true,travel:true,swarm:true,waves:true,expanded:crowd>=3000,
        near,scheduledTouch:true,treads:true});
    const pool=new Promotion(h,bank,true);
    const a=h.hunt,f=pool.flow,b=f.hunt;
    const cam=new T.PerspectiveCamera(69,16/9,.035,350),matrix=new T.Matrix4();
    const timings=[],steps=Math.round(seconds/step),events=[];
    const roles=personas.map(role=>({role,samples:0,speed:0,turn:0,heard:0,call:0,effort:0,signals:0}));
    const roll=seed^Math.imul(shuffle,0xc2b2ae35);
    // Register each spatial assignment once, then verify it after
    // every exchange in both directions and after a full reset.
    const known=new Map();
    const roleOf=(id,now)=>{
      if(mix!=='wild')return persona(roll,id,mix);
      if(!known.has(id))known.set(id,now);
      return known.get(id);
    };
    const check=()=>{
      assert.equal(new Set([...pool.ids,...pool.proxyIds]).size,crowd);
      if(!hunt)return;
      for(const [k,id] of pool.ids.entries())assert.equal(a.roles[k],roleOf(id,a.roles[k]),'new physical role');
      for(const [k,id] of pool.proxyIds.entries())assert.equal(b.roles[k],roleOf(id,b.roles[k]),'new crowd role');
    };
    let searching=0,roaming=0;
    let loud=0,outside=0,inward=0,nearby=0,pressed=0,last,guide=0;
    try{
      h.reset(seed);pool.reset(seed);
      check();
      if(rhythm)assert.ok(b.pulse&&!a.pulse);
      const initial=f.x.slice(),initialY=f.y.slice(),start=h.pack.data.qpos.slice();
      for(let k=0;k<steps;k++){
        const p=h.player;
        if(drive){
          cam.position.set(p.x,1.62,-p.y);cam.lookAt(p.x+3,1.1,-p.y-.22);cam.updateMatrixWorld();
          pool.camera({clip:matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(),follow:-1});
        }
        const t=performance.now();
        h.tick(drive?{vx:2.3,vy:.16}:null);
        pool.step();
        const snapshot=h.frame(),packet=pool.frame();
        if(k>=50)timings.push(performance.now()-t);
        last=packet;
        observe?.({packet,f,p,transfer:pool.event});
        if(pool.event){
          const {slot,proxy,inId,outId,at}=pool.event;
          assert.equal(pool.ids[slot],inId);
          assert.equal(pool.proxyIds[proxy],outId);
          if(hunt){
            assert.equal(a.call[slot]+a.heard[slot]+b.call[proxy]+b.heard[proxy],0);
            assert.equal(h.rush?.blend[slot]??0,0);
            assert.equal(packet.traces[proxy]&16,0);
            if(rhythm)assert.equal(b.pulse.pace[proxy],1);
            assert.equal(h.fight.selected?.[slot]??-1,-1);
            if(sight)assert.equal(a.observation(slot)?.kind,2,'previous sighting survived a swap');
          }
          events.push([at,slot,inId,outId]);
          check();
        }
        if(k%10!==0)continue;
        assert.ok(packet.packed.every(Number.isFinite)&&snapshot.pos.every(Number.isFinite));
        assert.equal(h.pack.sims[0].warningCount(),0);
        if(!hunt)continue;
        if(sight){
          const packet=snapshot.hunt.search;
          assert.ok(packet.every(Number.isFinite));
          for(let i=0;i<h.cast.length;i++){
            searching+=+(packet[i*5+3]===1);
            roaming+=+(packet[i*5+3]===2);
          }
        }
        assert.ok(b.call.every(Number.isFinite)&&b.heard.every(Number.isFinite));
        for(let j=0;j<f.count;j++){
          const role=b.roles[j];
          assert.equal(packet.traces[j]&3,role);
          assert.equal((packet.traces[j]>>3)&1,+(b.call[j]>.55));
          if(f.floorHeight[j]>0)continue;
          const row=roles[role];
          row.samples++;row.speed+=Math.hypot(f.vx[j],f.vy[j]);
          row.turn+=Math.abs(b.angle[j]);row.heard+=b.heard[j];row.call+=b.call[j];
          row.effort+=b.effort[j];row.signals+=+(b.call[j]>.55);
          nearby+=+(Math.hypot(f.x[j]-p.x,f.y[j]-p.y)<6);
          loud+=+(b.heard[j]>.2);outside+=+(b.outside[j]>.2);
        }
        inward+=a.outside.filter(v=>v>.2).length;
        pressed+=a.heard.filter(v=>v>.2).length;
        guide++;
      }
      check();
      assert.equal(h.student.stats().failed,false);
      assert.equal(pool.count,events.length);
      const m=h.fight.measure;
      assert.ok(m.maxForce<650.001&&m.hands<=m.handContacts&&m.mouths<=m.mouthContacts);
      assert.ok(Math.abs(h.pack.data.time-seconds)<1e-5);
      if(quiet)assert.equal(loud+outside+inward+pressed,0);
      for(const r of roles)for(const col of ['speed','turn','heard','call','effort','signals'])r[col]/=Math.max(1,r.samples);
      const result={seed,crowd,near,shuffle,mix,seconds,drive,baseline,quiet,sight,searching,roaming,ticks:steps,events,proxyFalls:last.falls,
        hit:+(m.damage>0),damage:m.damage,contacts:h.contacts,reached:h.reached.size,roles,
        signals:{samples:guide,loud,pressed,outside,inward},within6:nearby/Math.max(1,guide),
        workerMs:quantiles(timings),last:{x:f.x.slice(),y:f.y.slice()},pose:h.pack.data.qpos.slice()};
      h.reset(seed);pool.reset(seed);check();
      assert.deepEqual(f.x,initial);assert.deepEqual(f.y,initialY);
      assert.deepEqual(h.pack.data.qpos,start);
      if(rhythm){
        assert.ok(b.pulse.pace.every(x=>x===1));
        assert.ok(pool.frame().traces.every(x=>!(x&16)));
      }
      if(hunt)assert.ok([...a.call,...b.call,...a.outside,...b.outside].every(x=>x===0),'stale calls');
      return result;
    }finally{pool.dispose();h.dispose()}
  };
}

if(import.meta.main){
  const [out='results/district-hunt.json',sizes='1000,6000',duration='12']=process.argv.slice(2);
  const run=await districtLab(),report=[];
  for(const crowd of sizes.split(',').map(Number)){
    const options={crowd,seconds:+duration,seed:81};
    const {last,pose,...active}=run(options);
    const {last:muted,pose:silent,...quiet}=run({...options,quiet:true});
    const distances=last.x.map((x,j)=>Math.hypot(x-muted.x[j],last.y[j]-muted.y[j]));
    const moved=distances.filter(r=>r>.01).length;
    const meanDistance=distances.reduce((a,b)=>a+b,0)/distances.length;
    const {last:_,pose:__,...moving}=run({...options,drive:true,seed:7,shuffle:3});
    assert.ok(moved>0&&active.signals.loud>0,'no response to calls');
    assert.notDeepEqual(pose,silent);
    assert.ok(moving.events.length>0,'no identity handoffs');
    const {last:pack,pose:capture,...wild}=run({...options,drive:true,seed:7,shuffle:3,mix:'wild'});
    assert.ok(wild.events.length>0,'wild roles were never promoted');
    const {last:gone,pose:look,...cover}=run({...options,drive:true,seed:7,shuffle:3,mix:'wild',sight:true});
    assert.ok(cover.searching+cover.roaming>0,'no hidden targets in the streets');
    assert.ok(cover.events.length>0,'no identity exchanges under cover');
    report.push({active,quiet,moving,moved,meanDistance,wild,cover});
    console.log(crowd,'proxies with >1cm divergence',moved,'handoffs',moving.events.length,
      'cross-boundary samples',active.signals.inward,active.signals.outside,'ms',active.workerMs.mean);
    await writeFile(out,JSON.stringify(report,(_,v)=>typeof v==='number'?+v.toFixed(6):v,2)+'\n');
  }
}
