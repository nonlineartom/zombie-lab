// Two held-out Banks launches. Rebuild each fixture from its recorded row,
// then start the live and offline solvers from rest. No trajectory playback.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inclineFile} from '../src/climbRuns.ts';
import {Incline} from '../src/incline.ts';
import {resources} from '../training/evaluate.mjs';
import {palmsLab} from '../training/palms-lab.mjs';
import {read} from '../training/palms-pool.mjs';
import {toLive} from '../training/palms-export.mjs';

const cases=[
  {key:'steady',file:'banks-steady',suite:'banks-fresh',row:137,policy:'banks-candidate',seed:2346457700},
  {key:'catch',file:'banks-lift',suite:'banks-holdout',row:73,policy:'learned',seed:2955210149}
];
const [mj,assets]=await resources();
const candidate=await read('banks-candidate'),pilot=await read('banks-pilot'),load2=await read('load2/best');
assert.equal(candidate.source,'banks-pilot');
assert.deepEqual(candidate.route,pilot.route);
assert.deepEqual(candidate.push,load2.push);

async function provenance(c){
  assert.equal(inclineFile(c.key),c.file);
  const suite=await read(c.suite),row=suite.suites.shape.rows[c.row];
  assert.equal(suite.pilot,false);
  assert.equal(suite.source,'broad-banks');
  assert.equal(suite.seconds,9);
  assert.equal(row.start.seed,c.seed);
  const {weights,flank,...base}=await read(suite.source);
  const policy=suite.policies[c.policy];
  assert.deepEqual(policy,{weights:[],route:pilot.route,push:load2.push});
  const scene={...base,...row.start,...policy,seconds:suite.seconds};
  assert.deepEqual(await read(c.file),scene);
  const url=new URL('../public/'+c.file+'.json',import.meta.url);
  const cfg=JSON.parse(await readFile(url,'utf8'));
  assert.deepEqual(cfg,JSON.parse(JSON.stringify(toLive(scene))));
  assert.equal(cfg.id,5);
  assert.equal(assets.cast[cfg.id].id,'hoodie_teen');
  const contacts=await read(c.suite+'-contacts');
  const plants=contacts.cases.find(t=>t.kind==='shape'&&t.index===c.row&&t.policy===c.policy&&t.seed===c.seed).plants;
  return {cfg,scene,record:row[c.policy],plants,outcomes:(await read(c.file+'-later')).rows};
}

// Sample actual live contacts after each 5 ms solver step. The HUD includes
// passive catches, so require positive load and motor torque independently.
function observe(live,trained){
  const {data:d,sims:[s]}=live.pack,measure=live.measure.bind(live);
  const stone=mj.mj_name2id(live.pack.model,5,'bank_stone_0');
  assert.ok(stone>=0);
  const motors=live.palm.sides[0].map.slice(6).filter(j=>j>=0).map(j=>s.firstMotor+j);
  const plants=[];
  let active,steps=0;
  live.measure=()=>{
    measure();steps++;
    assert.ok(d.qfrc_applied.every(v=>v===0)&&d.xfrc_applied.every(v=>v===0));
    if(!trained||live.steps)return;
    const u=live.limb[2],x=d.qpos[s.rootQ],z=d.qpos[s.rootQ+2];
    const torque=motors.reduce((a,j)=>a+Math.abs(d.actuator_force[j]),0);
    if(!live.palms.left||s.out>0||torque<=1){active=undefined;return}
    const contacts=d.contact;
    let onStone=false;
    try{
      for(let i=0;i<d.ncon&&!onStone;i++){
        const c=contacts.get(i);
        try{
          const other=c.geom1===stone?c.geom2:c.geom2===stone?c.geom1:-1;
          onStone=c.dist<=0&&live.bodyPart[other]===2;
        }finally{c.delete()}
      }
    }finally{contacts.delete()}
    assert.ok(onStone,'Powered left hand must touch the side stone');
    assert.ok(u>.06&&u<3.5&&live.slip[2]/u<.48);
    assert.ok(live.limb[0]+live.limb[1]+live.limb[6]>.12&&live.limb[4]<.10);
    if(!active){
      active={start:d.time-s.dt,x,z,rise:0,impulse:0,work:0,slip:0};
      plants.push(active);
    }
    active.end=d.time;
    active.dx=x-active.x;active.dz=z-active.z;
    active.rise=Math.max(active.rise,active.dz);
    active.impulse+=u*s.totalMass*9.81*s.dt;
    active.slip+=live.slip[2]/u*s.dt;
    for(const j of motors)active.work+=Math.max(0,d.actuator_force[j]*d.actuator_velocity[j])*s.dt;
  };
  return {plants,steps:()=>steps};
}

function checkPlants(key,actual,expected){
  assert.equal(actual.length,expected.length);
  for(const [i,p] of actual.entries()){
    const saved=expected[i];
    assert.equal(saved.hand,'left');
    assert.equal(saved.geom,'bank_stone_0');
    for(const k of Object.keys(p))assert.ok(Math.abs(p[k]-saved[k])<1e-8,key+' plant '+i+' '+k);
  }
  const at=t=>actual.find(p=>Math.abs(p.start-t)<1e-8);
  if(key==='steady'){
    const a=at(6.100),b=at(6.630);
    assert.ok(a.end>6.419&&a.impulse>78.3&&a.work>6.15&&a.slip<.0061);
    assert.ok(a.dx>.047&&a.dz>.043&&a.rise>.0518);
    assert.ok(b.end>6.819&&b.impulse>27.1&&b.work>5.7&&b.dx>.045&&b.dz>.0219);
  }else{
    const a=at(4.925);
    assert.ok(a.end>5.239&&a.impulse>92.69&&a.work>3.64&&a.slip<.0153);
    assert.ok(a.dx<-.074&&a.dz>.084); // The catch rises while moving back.
  }
}

function parity(live,ref){
  const {data,sims:[s]}=live.pack,t=ref.report;
  assert.deepEqual(data.qpos,ref.pack.data.qpos);
  assert.deepEqual(data.qvel,ref.pack.data.qvel);
  assert.equal(s.groundZ,ref.pack.sims[0].groundZ);
  assert.equal(live.choice,t.pick??-1);
  const {palm,pile,...rest}=live.frame();
  assert.deepEqual(rest,ref.frame());
  assert.equal(palm.load,t.handNow[0]+t.handNow[1]);
  assert.equal(!!palm.left,t.handNow[0]>0);
  assert.equal(!!palm.right,t.handNow[1]>0);
  assert.equal(palm.lift,t.riseOnHand);
  assert.equal(palm.peak,Math.max(...t.span));
  assert.deepEqual(pile,{loaded:t.plants,steps:t.deckSteps,box:live.fixture.height,z:t.peakAltitude,
    standing:t.deckRun>0,longest:t.longest*s.dt,fall:t.fall});
}

for(const c of cases){
  const {cfg,scene,record,plants,outcomes}=await provenance(c);
  const lab=await palmsLab(scene),prefix=[];
  // The fresh suite's originalArms row removes the arms of a different
  // selector. Apply the ablation directly to the compact public policy.
  const controls={trained:{},originalArms:{omitArms:true},withoutPressure:{push:undefined},
    raw:{push:undefined,route:undefined},load2:{push:load2.push,route:load2.route}};
  try{
    for(const [name,action] of Object.entries(controls)){
      const trained=name==='trained',bare=name==='originalArms';
      const ref=lab.reset({...scene,...action,audit:true}),t=ref.report;
      const live=trained||bare?new Incline(mj,assets,cfg,bare):null;
      try{
        live?.reset();
        if(live)assert.deepEqual(live.binding(),lab.binding);
        const observer=live&&observe(live,trained);
        for(let i=0;i<600;i++){
          ref.tick();
          if(live){
            const beforePressure=trained&&prefix.length===i;
            const triggered=live.load.palm[0]+live.load.palm[1]>cfg.push[320];
            live.tick();parity(live,ref);
            if(beforePressure){
              assert.equal(live.push.trace>0,triggered);
              if(!triggered)prefix.push(live.pack.data.qpos.slice());
            }
          }else if(name==='withoutPressure'&&i<prefix.length){
            assert.deepEqual(ref.pack.data.qpos,prefix[i]);
          }
          if(i!==449&&i!==599)continue;
          const s=ref.pack.sims[0],hit=ref.trial.strike,at=outcomes[name][i===449?'horizon':'later'];
          assert.equal(s.warningCount(),0);
          assert.equal(t.initial,0);assert.equal(t.external,0);assert.ok(t.excess<1e-6);
          assert.equal(s.posture().up,at.up);
          assert.equal(t.deckRun>0,at.standing);
          assert.equal(t.deck,at.onDeck);assert.equal(t.firstDeck,at.first);
          assert.equal(t.fall,at.fall);assert.equal(t.stunTime,at.stun);
          assert.equal(hit?.part,at.contact);assert.equal(hit?.t,at.hit);
          const finished=s.posture().up&&t.deck>=.4;
          assert.equal(finished,trained||(name==='load2'&&c.key==='steady'),c.key+' '+name);
          if(live){
            assert.equal(observer.steps(),4*(i+1));
            assert.equal(live.pack.sims[0].warningCount(),0);
            assert.equal(live.trial.strike?.t,hit?.t);
            assert.equal(live.trial.strike?.part,hit?.part);
          }
          if(trained&&i===449){
            assert.ok(prefix.length>0&&prefix.length<450);
            assert.equal(t.pick,record.pick);
            assert.deepEqual(t.beforeDeck,record.before);
            assert.equal(t.deck,record.standing);
            assert.equal(t.firstDeck,record.first);
            assert.equal(hit.t,record.hitTime);assert.equal(hit.part,'l_hand');
            assert.ok(!t.stunTime&&!t.fall&&t.bodyTime<.05);
            assert.ok(t.beforeDeck.seconds>=(c.key==='steady' ? .935 : .545));
            assert.ok(t.beforeDeck.impulse>(c.key==='steady'?211:134));
            checkPlants(c.key,observer.plants,plants);
          }
        }
      }finally{live?.dispose()}
    }
  }finally{lab.dispose()}
  console.log(c.key,c.seed,'matched 4,800 live steps and five 12 s outcomes');
}
