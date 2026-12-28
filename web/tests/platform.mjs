// Cross-check the deployed platform experiment directly from solver state.
// No checkpoints or actions read from the training snapshots or the recording.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {resources,makeTrial} from '../training/evaluate.mjs';
import {DECK} from '../src/platform.ts';
const root=new URL('../public/',import.meta.url);
const lift=process.argv.includes('lift');
const [base,weights,archive]=await Promise.all([resources(),
  readFile(new URL(lift?'lift.json':'platform.json',root),'utf8').then(JSON.parse).then(j=>j.weights),
  readFile(new URL(lift?'lift.zlr':'first-touch.zlr',root)).then(gunzipSync)]);
const end=4+archive.readUInt32LE(0),recorded=JSON.parse(archive.toString('utf8',4,end));
const poses=archive.subarray(end);
const w=await makeTrial(...base),{pack}=w,{data,model,sims,mj}=pack;
const seed=22133,winner=w.cast.findIndex(c=>c.id==='lanky_stalker'),s=sims[winner];
assert.equal(DECK.h,2.90);
assert.equal(recorded.seed,seed);assert.equal(recorded.events.length,601);
const step=pack.step.bind(pack),dt=model.opt.timestep;
const stats=sims.map(()=>({peak:0,total:0,step:0,at:0,over20:0,mean:0}));
const impact=[],support=[],steps=[],f6=new mj.DoubleBuffer(6);
const second=[];
try{
  w.reset(seed,false,weights);
  const start=data.contact;
  for(let k=0;k<data.ncon;k++){
    const c=start.get(k),a=s.bodyRoot[s.geomBody[c.geom1]],b=s.bodyRoot[s.geomBody[c.geom2]];
    if(a>1&&b>1&&a!==b)assert.ok(c.dist>=-.0001);
    c.delete();
  }
  start.delete();
  const active=data.qpos.slice();
  const validate=i=>{
    const pose=w.pose(),expect=recorded.events[i];
    const n=pose.pos.length+pose.rot.length,j=n*i*4;
    const a=Buffer.from(pose.pos.buffer),b=Buffer.from(pose.rot.buffer);
    assert.ok(a.equals(poses.subarray(j,j+a.length))&&b.equals(poses.subarray(j+a.length,j+n*4)),'Archive pose '+i);
    assert.equal(w.time,expect.t);
    assert.equal(w.trial.strike?.t,expect.trial.strike?.t);
  };
  validate(0);
  pack.step=(vx,vy,c)=>{
    assert.ok(vx===0&&vy===0,'Player must hold still');
    step(vx,vy,c);
    const time=data.time;
    assert.ok(data.xpos[s.playerBody*3+2]>=DECK.h-.006);
    assert.ok(!data.xfrc_applied.some(x=>x)&&!data.qfrc_applied.some(x=>x));
    for(const [i,r] of sims.entries()){
      let p=0;
      for(let j=r.firstMotor;j<r.firstMotor+r.nAct;j++){
        const force=data.actuator_force[j];
        assert.ok(force>=model.actuator_forcerange[j*2]-1e-5&&force<=model.actuator_forcerange[j*2+1]+1e-5);
        p+=Math.max(0,force*data.actuator_velocity[j]);
      }
      stats[i].step+=p/(w.spec.substeps*r.totalMass);
    }
    const all=data.contact;
    for(let k=0;k<data.ncon;k++){
      const c=all.get(k);
      try{
        if(c.dist>0)continue;
        let one=s.geomBody[c.geom1],two=s.geomBody[c.geom2],sign=1;
        if(s.bodyRoot[one]===s.pelvis){[one,two]=[two,one];sign=-1}
        if(s.bodyRoot[two]!==s.pelvis)continue;
        mj.mj_contactForce(model,data,k,f6);
        const f=f6.GetView(),m=c.frame;
        const up=sign*(m[2]*f[0]+m[5]*f[1]+m[8]*f[2]);
        const part=mj.mj_id2name(model,1,two),other=mj.mj_id2name(model,1,one);
        if(one===s.playerBody&&f[0]>.001)impact.push({time,part,force:f[0],z:c.pos[2]});
        if(one===0&&up>1&&/foot/.test(part))steps.push(time);
        if(other?.includes('shin')&&/foot/.test(part)&&up>0&&c.pos[2]>.12)support.push({time,up,part,other});
        if(other?.includes('head')&&/thigh/.test(part)&&up>s.totalMass*.981&&c.pos[2]>.12)second.push({time,up,part,other});
      }finally{c.delete()}
    }
    all.delete();
  };
  for(let k=1;k<=600;k++){
    w.tick();validate(k);
    for(const r of stats){
      if(r.step>r.peak){r.at=w.time;r.peak=r.step}
      if(r.step>20)r.over20++;
      r.total+=r.step;r.step=0;r.mean=r.total/k;
    }
  }
  pack.step=step;
  assert.equal(s.warningCount(),0);
  assert.equal(w.trial.strike.i,winner);
  if(lift){
    const a=w.trial.assisted;
    assert.ok(a&&a.on!==winner&&a.i===winner&&a.link>=.034);
    const same=second.filter(b=>b.other.endsWith(sims[a.on].suffix)&&impact.some(e=>e.time===b.time&&e.force>1));
    const times=[...new Set(same.map(b=>b.time))];
    // The 50 Hz HUD also requires 34 ms of integrated body-weight load.
    // The direct 200 Hz contact test starts at the first simultaneous solve.
    assert.ok(times.length>=9&&times[0]===impact[0].time&&times.some(t=>Math.abs(t-a.t)<1e-6));
    assert.ok(times.slice(1,9).every((t,i)=>Math.abs(t-times[i]-dt)<1e-6),'Gap in simultaneous load and hand contact');
    assert.ok(w.trial.supportPoint.normal>1&&w.trial.supportPoint.up>s.totalMass*.981);
    console.log('Concurrent loaded contacts',same.length,same[0],w.trial.supportPoint);
  }else{
    assert.ok(Math.abs(w.trial.strike.t-9.375)<1e-6);
    assert.ok(w.trial.pushOff.on!==winner&&w.trial.pushOff.link>=.034);
    assert.equal(w.trial.assisted,null,'Touch happened after loss of support');
  }
  assert.ok(impact.length>=3&&impact[0].part.includes('hand')&&impact[0].z>3.03);
  const firstSupport=lift?w.cast.findIndex(c=>c.id==='one_arm'):w.trial.pushOff.on;
  const recent=support.filter(c=>c.other.endsWith(sims[firstSupport].suffix)&&c.time<impact[0].time&&impact[0].time-c.time<.4);
  const impulse=recent.reduce((n,c)=>n+c.up*dt,0);
  assert.ok(impulse>s.totalMass&&steps.every(t=>t<=recent[0].time||t>impact[0].time));
  console.log('Verified all 601 archived poses against the independently rerun live solver.');
  console.log({first:impact[0],samples:impact.length,impulse,from:recent[0],until:recent.at(-1),lastFloor:steps.filter(t=>t<impact[0].time).at(-1)});
  console.log('Positive motor power, W/kg per 20 ms. Column 5 is the number of intervals above 20 W/kg.');
  for(const [i,r] of stats.entries())console.log(w.cast[i].id,r.mean.toFixed(2),r.peak.toFixed(2),r.at.toFixed(2),r.over20);
  for(const [testSeed,ws] of [[seed,[]],[7,weights]]){
    w.reset(testSeed,false,ws);
    if(testSeed===seed)assert.deepEqual(data.qpos,active);
    for(let k=0;k<600;k++)w.tick();
    assert.equal(w.trial.strike,null);
    console.log('No contact',testSeed,ws.length?'trained':'original',w.trial.best.gap.toFixed(3),'m gap');
  }
  w.reset(seed,false,weights);
  for(let i=1;i<=600;i++){w.tick();validate(i)}
  console.log('A hit, two controls and a hit again. Reset isolation verified.');
}finally{f6.delete();w.dispose()}
