// Paired yard chases with the browser worker's actual model, player and solver.
// node training/hunt-yard.mjs results/yard.jsonl [number of layouts] [first seed]
import assert from 'node:assert/strict';
import {readFile, writeFile, appendFile} from 'node:fs/promises';
import {Worker, workerData, parentPort, isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {controls,patterns} from './yard-input.mjs';
import {Promotion} from '../src/promotion.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {approachWeights} from '../src/approachWeights.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {ambushShuffle,blend,persona,personas} from '../src/persona.ts';

const publicFile = f => new URL('../public/'+f,import.meta.url);
const asset = f => readFile(publicFile(f),'utf8');
const clean = (key,v) => typeof v==='number'?+v.toFixed(6):v;
const json = x => JSON.stringify(x,clean);
export async function laboratory({crowd=0,all=false,ambush,clearScatter=false,near=23,attack,rush,dash,strike,stride,rally,trail,lunges,styles,pincer,flankers,search,traffic,pulse,surgeGate,rushPolicy,auto=true,recordDefense=false}={}) {
  const [mj,assets,student,extra,bank]=await Promise.all([
    loadMujoco(),loadCast(f=>asset('lab/'+f),all),asset('student.json').then(JSON.parse),
    crowd?asset('specialists.json').then(JSON.parse):[],crowd?readFile(publicFile('promotion.bin')):null,
  ]);
  const registry=new Map();
  const open=(mode,guard,team)=>{
    const key=mode+'/'+guard+'/'+team;
    if(registry.has(key))return registry.get(key);
    if(mode==='sight'&&!search)throw Error('Missing search estimate');
    // Ablations without traffic have no safe speed ceiling for a rush.
    const flow=['unadapted','steer','blind','forecast'].includes(mode)?undefined:traffic;
    const hunt=mode==='baseline'?undefined:{
      traffic:flow,pulse:flow?pulse:undefined,surgeGate:flow?surgeGate:undefined,
      rushPolicy:flow?rushPolicy:undefined,
      search:mode==='sight'?search:undefined,sight:mode==='sight'||mode==='last',
      stride:mode==='steer'||mode==='blind'||mode==='raw'||mode==='forecast'?undefined:stride,
      strike:['steer','forecast','fixed','oldhands'].includes(mode)?undefined:strike,
      styles:['steer','forecast','oldhands','fixed','withoutLunges','neutral'].includes(mode)?undefined:styles,
      lunges:['steer','forecast','oldhands','fixed','withoutLunges'].includes(mode)?undefined:lunges,
      flankers:mode==='flankAll'?15:flankers,
      pincer:['steer','blind','forecast','independent'].includes(mode)?undefined:pincer,
      trail:['steer','blind','short'].includes(mode)?undefined:trail,
      rally:mode==='steer'||mode==='forecast'?undefined:rally,
      dash:['steer','blind','walk','forecast','flat'].includes(mode)?undefined:dash,
      rush:mode==='steer'||mode==='blind'||mode==='walk'||mode==='forecast'?undefined:rush,
      steering,attack:['steer','forecast','oldhands'].includes(mode)?undefined:attack,
      approach:mode==='steer'||mode==='blind'?undefined:approachWeights,quiet:mode==='quiet',
      shuffle:mode==='shuffle'?1:0,mix:blend(mode),
    };
    const h=new Horde(mj,assets,0,undefined,true,crowd,true,[student,...extra],true,true,
      {hunt,ambush:team,clearScatter,autoDefense:guard,travel:!!crowd,swarm:!!crowd,waves:!!crowd,expanded:crowd>=3000,
       near,scheduledTouch:true,treads:!!crowd});
    const pool=bank?new Promotion(h,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true):undefined;
    const events=[];
    // Observe every resolved event, including two during one 20 ms decision.
    const f=h.fight,report=f.report.bind(f);
    f.report=(...args)=>{
      report(...args);
      const e=f.event;
      // The first contact can occur partway through a parry or shove.
      // Read the actual remaining cooldown on that 5 ms solver step.
      if(recordDefense&&(e.kind==='parry'||e.kind==='shove'))
        events.push({...e,readyAt:e.t+f.stats().ready});
      else events.push(e);
    };
    registry.set(key,{h,pool,events});
    return registry.get(key);
  };
  function run({weights,flank,caution,mask,rhythm=false,beforeReset,beforeTick,afterTick,mode='hunt',seed,seconds=16,scatter=false,guard=auto,trace=false,pattern=null}){
    const team=ambush==='rotate'?seed%3:ambush;
    const {h,pool,events}=open(mode,guard,team);
    if(team!==undefined&&mode==='shuffle')h.hunt.config.shuffle=ambushShuffle(seed,0);
    if(weights)h.hunt.stride.w.set(weights);
    if(flank)h.hunt.pincer.w.set(flank);
    if(caution)h.hunt.traffic.use(caution);
    if(rhythm&&!h.hunt?.surge)throw Error('No physical surge controller for this comparison');
    if(h.hunt?.surge)h.hunt.config.rhythm=rhythm;
    if(mask!==undefined)h.hunt.pincer.setRoles(mask);
    beforeReset?.(h);
    h.reset(seed,scatter);pool?.reset(seed);
    beforeTick?.(h);
    events.length=0;
    const {sims,data}=h.pack,f=h.fight,p=h.player;
    if(clearScatter&&!pool)assert.ok(!h.overlapAtRest(),'overlapping yard start');
    const initial=data.qpos.slice();
    const startXY=trace?[p.x,p.y,...h.actors.flatMap(a=>[a.x,a.y])]:undefined;
    const identities=h.actors.map((_,i)=>h.hunt?.roles[i]??persona(seed,i));
    const stats=personas.map(()=>({samples:0,effort:0,call:0,heard:0,turn:0,speed:0,advance:0,
      rush:0,boost:0,lead:0,cross:0,arrivals:0,hits:0,latches:0,damage:0}));
    const bodies=h.actors.map(({id})=>({id,up:0,falls:0,fallenNear:0,pressure:0}));
    const wasUp=h.actors.map(a=>a.up),up=new Set(),contacted=new Set();
    const distances=h.actors.map(a=>Math.hypot(a.x-p.x,a.y-p.y));
    const route=[];
    const choices=h.hunt?.traffic?Array(7).fill(0):null;
    const cover=h.hunt?.config.sight?{active:0,reported:0,roaming:0,losses:0,found:0,error:0,held:0}:null;
    const seen=new Uint8Array(h.actors.length),since=new Int32Array(h.actors.length).fill(-1);
    let falls=0,upright=0,peak=0,travel=0,nearby=0,pincer=0,threat=0,down=0,firstTouch=null;
    const input=pattern?controls(pattern,seed,h.spec.player):undefined;
    const ticks=Math.round(seconds*50);
    const t0=performance.now();
    for(let k=0;k<ticks;k++){
      const {x:oldX,y:oldY}=p;
      h.tick(input?input(k,guard):null);pool?.step();
      travel+=Math.hypot(p.x-oldX,p.y-oldY);
      let count=0,flanked=false;
      const close=[];
      for(let i=0;i<h.actors.length;i++){
        const a=h.actors[i],s=sims[i],role=h.hunt?.roles[i]??identities[i];
        if(!a.crawler){
          if(wasUp[i]&&!a.up){
            falls++;up.add(i);bodies[i].falls++;
            bodies[i].fallenNear+=+(Math.hypot(a.x-p.x,a.y-p.y)<2.25);
          }
          bodies[i].up+=+a.up;
          wasUp[i]=a.up;
          upright+=+a.up;
          down+=+!a.up;
        }
        const dx=p.x-a.x,dy=p.y-a.y,d=Math.max(.01,Math.hypot(dx,dy)),b=stats[role];
        if(a.touching&&!contacted.has(i)){b.arrivals++;contacted.add(i);firstTouch??=h.time}
        if(!a.up&&!a.crawler)continue;
        if(choices&&k%10===0)choices[h.hunt.traffic.choice[i]]++;
        if(cover&&k%10===0){
          const q=h.hunt.observation(i);
          cover.active++;
          if(q?.kind===1){
            const f=h.hunt.flock;
            cover.reported++;
            cover.error+=Math.hypot(q.x-oldX,q.y-oldY);
            cover.held+=Math.hypot(f.goalX[i]-oldX,f.goalY[i]-oldY);
          }else if(q)cover.roaming++;
          if(seen[i]&&q&&k+100<ticks){since[i]=k;cover.losses++}
          if(!q&&since[i]>=0){
            cover.found+=+(k-since[i]<=100);
            since[i]=-1;
          }
          seen[i]=+!q;
        }
        if(d<2.25){
          count++;bodies[i].pressure++;
          for(const [x,y] of close)if(x*dx+y*dy<0)flanked=true;
          close.push([dx,dy]);
        }
        if(k%5!==4)continue;
        peak=Math.max(peak,s.effort().power);
        if(a.crawler||d<1.9)continue;
        const pace=Math.hypot(a.vx,a.vy),advance=(dx*a.vx+dy*a.vy)/d;
        b.samples++;b.speed+=pace;b.advance+=advance;
        b.rush+=+(advance>1.17);b.boost+=h.rush?.blend[i]??0;
        const q=h.hunt;
        if(q){
          b.effort+=q.effort[i];b.call+=q.call[i];b.heard+=q.heard[i];
          b.turn+=Math.abs(q.angle[i]);
        }
        const slip=(dx*p.vy-dy*p.vx)/d;
        if(Math.abs(slip)>.32){
          b.cross++;
          b.lead+=Math.sign(slip)*(dx*a.vy-dy*a.vx)/d;
        }
      }
      afterTick?.(h,k,count,flanked);
      nearby+=count;
      pincer+=+flanked;
      threat+=+(count>0);
      if(trace&&k%10===9)route.push([p.x,p.y,...h.actors.flatMap(a=>[a.x,a.y])]);
      if(!pool){
        assert.ok(data.xfrc_applied.every(v=>v===0)&&data.qfrc_applied.every(v=>v===0),'leaked force');
      }
    }
    const elapsed=performance.now()-t0;
    for(const e of events){
      const b=stats[identities[e.i]];
      b.hits+=+(e.damage>0);b.damage+=e.damage;b.latches+=+(e.kind==='grip');
    }
    const m=f.measure;
    assert.equal(sims[0].warningCount(),0);
    assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
    assert.ok(!h.student.stats().failed);
    assert.ok(Math.abs(data.time-seconds)<1e-5);
    assert.equal(events.reduce((v,e)=>v+e.damage,0),m.damage);
    assert.ok(m.hands<=m.handContacts&&m.mouths<=m.mouthContacts&&m.maxForce<650.001);
    const row={mode,seed,seconds,guard,scatter,crowd,...(team!==undefined?{team}:{}),...(pattern?{pattern}:{}),actors:h.actors.length,
      reached:h.reached.size,contacts:h.contacts,firstTouch,hit:+(m.damage>0),firstHit:events.find(e=>e.damage>0)?.t??null,
      attackers:new Set(events.filter(e=>e.damage>0).map(e=>e.i)).size,
      damage:m.damage,hands:m.hands,bites:m.mouths,latches:m.latches,held:m.held,parries:m.parries,shoves:m.shoves,
      travel,falls,fallen:up.size,upright:upright/(upright+down),nearby:nearby/ticks,pincer:pincer/ticks,
      threat:threat/ticks,peak,identities,stats,bodies};
    if(cover)row.cover=cover;
    if(choices)row.choices=choices;
    // The event collector belongs to this worker's reusable world.
    // Later attempts must leave earlier traces and replay checks intact.
    if(trace)Object.assign(row,{route,events:events.slice(),distances});
    return {row,initial,startXY,pose:data.qpos.slice(),ms:elapsed/ticks};
  }
  return {run,close(){for(const {h,pool} of registry.values()){pool?.dispose();h.dispose()}}};
}

export function summarize(rows){
  const result={};
  for(const name of new Set(rows.map(r=>r.mode))){
    const group=rows.filter(r=>r.mode===name);
    const out=result[name]={n:group.length};
    for(const key of ['reached','contacts','hit','attackers','damage','hands','bites','latches','parries','shoves','travel','falls','upright','nearby','pincer','threat'])
      out[key]=group.reduce((a,b)=>a+b[key],0)/group.length;
    out.roles=personas.map((role,j)=>{
      const keys=Object.keys(group[0].stats[j]);
      const sum=Object.fromEntries(keys.map(key=>[key,group.reduce((a,b)=>a+b.stats[j][key],0)]));
      for(const k of ['effort','turn','call','heard','speed','advance','rush','boost'])sum[k]=(sum[k]??0)/Math.max(1,sum.samples);
      sum.lead/=Math.max(1,sum.cross);
      return {role,...sum};
    });
  }
  return result;
}

if(workerData?.type==='hunt-yard'){
  const {options,jobs,modes}=workerData;
  const lab=await laboratory(options);
  try{
    for(const job of jobs){
      const batch=modes.map(mode=>lab.run({...job,mode}));
      for(const b of batch)assert.deepEqual(b.initial,batch[0].initial,'unequal starts');
      if(job.replay){
        for(const [j,mode] of modes.entries()){
          const check=lab.run({...job,mode});
          assert.deepEqual(check.pose,batch[j].pose,'pose did not replay');
          assert.deepEqual(check.row,batch[j].row,'events did not replay');
        }
      }
      parentPort.postMessage(batch.map(b=>b.row));
    }
  }finally{lab.close()}
} else if(isMainThread&&import.meta.main) {
  const [path='results/yard.jsonl',number='16',start='530001']=process.argv.slice(2);
  const n=+number, count=Math.min(n,+(process.env.JOBS||3));
  const modes=(process.env.MODES||'baseline,steer,hunt').split(',');
  const crowd=+(process.env.CROWD||0);
  const production=liveHunt({mix:'mixed',shuffle:0,quiet:false},JSON.parse(await asset('hunt-rush.json')),undefined,
    crowd?'district':process.env.CAST==='all'?'cast':process.env.CAST==='ambush'?'ambush':'yard');
  const custom=!!process.env.ATTACK;
  const file=async p=>JSON.parse(await readFile(p,'utf8'));
  const attack=custom?(await file(process.env.ATTACK)).weights:production.attack;
  const rush=process.env.RUSH?await file(process.env.RUSH):custom?undefined:production.rush;
  const stride=process.env.STRIDE?(await file(process.env.STRIDE)).weights:custom?undefined:production.stride;
  const strike=process.env.STRIKE?await file(process.env.STRIKE):custom?undefined:production.strike;
  const rally=custom?undefined:production.rally;
  const trail=process.env.TRAIL?await file(process.env.TRAIL):custom?undefined:production.trail;
  const all=process.env.CAST==='all';
  const ambush=process.env.CAST==='ambush'?(process.env.TEAM?Number(process.env.TEAM):'rotate'):undefined;
  if((all||ambush!==undefined)&&crowd)throw Error('This cast requires the yard');
  const lunges=custom?undefined:production.lunges;
  const pincer=process.env.PINCER?(await file(process.env.PINCER)).weights:custom?undefined:production.pincer;
  const dash=process.env.DASH?await file(process.env.DASH):custom||!all?undefined:JSON.parse(await asset('hunt-dash.json'));
  const styles=custom?undefined:production.styles;
  const options={attack,crowd,ambush,clearScatter:!custom,rush,dash,strike,stride,rally,trail,lunges,styles,pincer,all,
    search:production.search,flankers:production.flankers,traffic:custom?undefined:production.traffic};
  const rows=[];
  const jobs=Array.from({length:n},(_,i)=>{
    const state=process.env.GUARD;
    if(state&&!['both','on','off'].includes(state))throw Error('Unknown defense setting');
    const guards=state==='both'?[true,false]:[state?state==='on':i%2===0];
    const pattern=process.env.INPUT?patterns[i%patterns.length]:null;
    if(pattern&&crowd)throw Error('The movement commands use the yard');
    return guards.map(guard=>({seed:+start+i*37,scatter:!pattern&&!crowd&&ambush===undefined&&i%4>=2,guard,pattern,
      replay:i<+(process.env.REPLAY||0),seconds:+(process.env.SECONDS_PER||16),trace:!!process.env.TRACE}));
  }).flat();
  await writeFile(path,'');
  const workers=Array.from({length:count},(_,i)=>new Worker(new URL(import.meta.url),
    {workerData:{type:'hunt-yard',modes,options,jobs:jobs.filter((_,j)=>j%count===i)}}));
  let writing=Promise.resolve();
  for(const w of workers)w.on('message',batch=>{
    rows.push(...batch);
    writing=writing.then(()=>appendFile(path,batch.map(json).join('\n')+'\n'));
    console.log(rows.length+'/'+(jobs.length*modes.length),batch.map(b=>b.seed+' '+b.mode+' '+b.damage).join(' / '));
  });
  const codes=await Promise.all(workers.map(w=>once(w,'exit')));
  for(const [code] of codes)assert.equal(code,0);
  await writing;
  assert.equal(rows.length,jobs.length*modes.length);
  rows.sort((a,b)=>a.seed-b.seed||+b.guard-+a.guard||modes.indexOf(a.mode)-modes.indexOf(b.mode));
  await writeFile(path,rows.map(json).join('\n')+'\n');
  console.log(json(summarize(rows)));
}
