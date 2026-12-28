// Paired, deterministic MuJoCo trials. The policy is handed current state
// only. Randomness controls initial conditions, opponent and player motion.
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Interaction} from '../src/interaction.ts';
import {DefensePolicy} from '../src/defense.ts';
import {Pack} from '../src/pack.ts';
import {Horde, loadCast} from '../src/hordeWorld.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {Traits,SpeedRequest} from '../src/traits.ts';
import {random} from './interaction-rollout.mjs';

export const cost=r=>r.damage+1.8*r.latches+2*r.held+.48*r.q+1.16*r.e+1.4*r.misses;

export function summarize(rows){
  const totals={trials:rows.length};
  for(const k of ['damage','hands','mouths','latches','held','q','e','parries','shoves','misses','cost','distance']){
    totals[k]=rows.reduce((v,r)=>v+(r[k]??0),0);
  }
  totals.attempts=totals.q+totals.e;
  totals.success=totals.attempts?(totals.parries+totals.shoves)/totals.attempts:null;
  return totals;
}

function driver(fight,mode,weights,trace){
  const policy=new DefensePolicy(fight,weights);
  const actions=[],events=[];
  let q=0,e=0,last=null,readyAt=0;
  function choose(actors){
    const stats=fight.stats(),d=fight.pack.data;
    if(mode==='none')return null;
    let input=null;
    if(mode==='simple'){
      if(stats.ready>0)return null;
      // The existing interaction-yard "both" comparator.
      const s=fight.pack.sims[0],px=d.qpos[s.pxQ],py=d.qpos[s.pyQ];
      const shove=actors.some(a=>a.touching);
      const parry=!shove&&fight.arms.some(pair=>pair.some(({hand})=>{
        if(hand.g<0)return false;
        const g=3*hand.g,v=d.geom_xpos;
        return Math.hypot(v[g]-px,v[g+1]-py)-hand.r-.22<.115;
      }));
      if(shove||parry)input={assist:true,vx:0,vy:0,shove,parry};
    }else input=policy.choose(actors);
    if(input){
      assert.equal(stats.ready,0);
      assert.ok(d.time>=readyAt-1e-8);
      assert.ok(input.assist&&!input.vx&&!input.vy&&input.shove!==input.parry);
      readyAt=d.time+(input.parry?.52:.77);
      if(input.parry)q++;else e++;
      if(trace)actions.push({t:d.time,key:input.parry?'Q':'E',inContact:actors.some(a=>a.touching),gripped:stats.grips>0});
    }
    return input;
  }
  function record(){
    if(!trace)return;
    const ev=fight.stats().event;
    if(ev&&last!==ev){last=ev;events.push(ev)}
  }
  function finish(){
    const d=fight.pack.data,m=fight.measure;
    assert.ok(m.parries<=q&&m.shoves<=e);
    assert.equal(fight.pack.sims[0].warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    assert.ok(d.qfrc_applied.every(x=>x===0)&&d.xfrc_applied.every(x=>x===0));
    const row={mode,...m,q,e,misses:q+e-m.parries-m.shoves,...trace?{actions,events}:{}};
    return {...row,cost:cost(row)};
  }
  return {choose,record,finish};
}

export async function laboratory(){
  const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
  const {cast,spec,manifest}=assets;
  const data=[],yards=new Map();
  function body(who){
    if(data[who])return data[who];
    const {id,xml,policy:p}=cast[who],pack=new Pack(mj,spec,[{xml,opts:p.simOptions}]);
    const s=pack.sims[0],fight=new Interaction(pack);
    const t=new Traits(p.bundle,new URLSearchParams(),manifest.characters);
    t.fit(s,id);
    return data[who]={id,pack,s,fight,t,brain:createFastPolicy(p)};
  }
  function solo({who,seed,weights,mode='learned',seconds=2.45,trace=false}){
    const {id,pack,s,fight,t,brain}=body(who);
    const rnd=random(seed),r=()=>2*rnd()-1;
    const dist=s.crawler?1.37+.21*r():1.49+.51*r(),y=r()*(s.crawler?.18:.43);
    pack.reset(0,0,[{x:-dist,y,yaw:Math.atan2(-y,dist)+.39*r()}]);
    t.apply(s);fight.reset(seed);
    const stationary=rnd()<.22,ux=stationary?0:.46*r()-.23,uy=stationary?0:.62*r();
    const urge=new SpeedRequest(rnd),actors=[{touching:false}];
    const control=driver(fight,mode,weights,trace);
    const cap=spec.player.walk_force_cap,ticks=Math.round(seconds/spec.control_dt);
    for(let k=0;k<ticks;k++){
      actors[0].touching=!!fight.contacts.length;
      const input=control.choose(actors);
      const speed=urge.next(Math.min(t.ranges.speed[1],t.values.speed*fight.speed(0)),t.values.lurch,spec.control_dt);
      s.setAction(s.stir(fight.modulate(0,brain.act(s.observe(speed))),rnd));
      for(let j=0;j<spec.substeps;j++){fight.step(ux,uy,cap,input);control.record()}
    }
    return {who,id,seed,seconds,...control.finish()};
  }
  function yard({seed,weights,mode='learned',seconds=16,trace=false,advanced=false,scatter=false,compact=false}){
    const key=compact?'combined':advanced?'additional':'plain';
    if(!yards.has(key)){
      const student=compact?JSON.parse(readFileSync(new URL('../public/student.json',import.meta.url),'utf8')):undefined;
      yards.set(key,new Horde(mj,assets,0,undefined,true,0,advanced,student,advanced,advanced));
    }
    const h=yards.get(key);
    h.reset(seed,scatter);
    const control=driver(h.fight,mode,weights,trace);
    // Use the same integration path as the lab's autoDefense option. The
    // wrapper records attempted keys including those that never make contact.
    h.defense=mode==='none'?undefined:control;
    let distance=0;
    for(let k=0;k<Math.round(seconds/spec.control_dt);k++){
      const {x,y}=h.player;
      h.tick();
      control.record();
      distance+=Math.hypot(h.player.x-x,h.player.y-y);
    }
    const student=h.student?.stats();
    if(compact)assert.ok(student&&student.compact>0&&!student.failed);
    return {seed,seconds,advanced,scatter,distance,student,...control.finish()};
  }
  return {
    run:t=>t.yard?yard(t):solo(t),
    dispose(){data.forEach(({fight,pack})=>{fight.dispose();pack.dispose()});for(const h of yards.values())h.dispose()},
  };
}
if(workerData?.type==='defense'){
  const lab=await laboratory();
  parentPort.on('message',batch=>{
    if(!batch){lab.dispose();parentPort.close();return}
    parentPort.postMessage(batch.map(lab.run));
  });
}

export function pool(n=3){
  const workers=Array.from({length:n},()=>new Worker(new URL(import.meta.url),{workerData:{type:'defense'}}));
  return {
    async run(tasks){
      const parts=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        const onerror=err=>reject(err);
        w.once('error',onerror);
        w.once('message',r=>{w.off('error',onerror);resolve(r)});
        w.postMessage(tasks.filter((_,j)=>j%n===i));
      })));
      return tasks.map((_,j)=>parts[j%n][Math.floor(j/n)]);
    },
    async close(){await Promise.all(workers.map(w=>w.terminate()))},
  };
}
