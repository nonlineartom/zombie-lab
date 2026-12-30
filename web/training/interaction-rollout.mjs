// Independent one-against-one trials, changing the assigned character,
// angle, speed and velocity of an unarmed 75 kg physics player.
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {LeadHand} from '../src/leadHand.ts';
import {styleFor} from '../src/lunge.ts';
import {readStrike} from '../src/strike.ts';
import { DefensePolicy } from '../src/defense.ts';
import { Attention } from '../src/attention.ts';
import { Interaction } from '../src/interaction.ts';
import { Pack } from '../src/pack.ts';
import { loadCast } from '../src/hordeWorld.ts';
import { createFastPolicy } from '../src/fastPolicy.ts';
import { Traits, SpeedRequest } from '../src/traits.ts';
import {huntRandom as random} from '../src/huntRandom.ts';
export {random};
export async function experiment(all=false){
  const [mj,{cast,spec,manifest}]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),all)]);
  const data=[];
  function body(who){
    if(data[who])return data[who];
    const {id,xml,policy:p}=cast[who],pack=new Pack(mj,spec,[{xml,opts:p.simOptions}]);
    const s=pack.sims[0],fight=new Interaction(pack);
    const t=new Traits(p.bundle,new URLSearchParams(),manifest.characters);
    t.fit(s,id);
    // The measurement hook keeps the side of every resolved contact,
    // even two contacts in a single solver tick. No data reach the policy.
    const record={sides:null};
    const report=fight.report.bind(fight);
    fight.report=(kind,c,damage)=>{
      report(kind,c,damage);
      record.sides?.push({kind,side:c.side,t:pack.data.time,damage:damage??0});
    };
    return data[who]={id,pack,s,fight,t,record,guard:new DefensePolicy(fight),gaze:new Attention([s]),brain:createFastPolicy(p)};
  }
  function run({who,seed,weights,defense,lead,seconds=3.4,attack,strike,lunge,lunges,styles,probe=false,entry=false,approach=0,role=0,pace=1,attention=false,dodge=0,trace=false,balance=false,stationary=false,close=false,far=false}){
    if(!Number.isFinite(approach))throw Error('Expected approach distance in metres');
    const {id,pack,s,fight,t,record,brain,guard,gaze}=body(who);
    record.sides=lead?[]:null;
    const rnd=random(seed),r=()=>rnd()*2-1;
    const dist=(s.crawler?1.32:close?1.05:far?3.1:1.7+approach)+r()*(s.crawler?.26:.51);
    const y=r()*(s.crawler?.2:.48);
    pack.reset(0,0,[{x:-dist,y,yaw:Math.atan2(-y,dist)+.39*r()}]);
    t.apply(s);fight.reset(seed,weights);
    fight.setAttack(Uint8Array.of(role),attack,strike);
    fight.lead=lead?.weights?new LeadHand(1,lead.weights,lead.gain):undefined;
    fight.lead?.assign(0,lead.side,s,fight.arms[0]);
    const special=lunge??lunges?.[id]??styleFor(styles,id,role);
    fight.setLunges(special?[special]:undefined);
    let onset=null,decision=-1;
    if(attention)gaze.reset();
    const ux=stationary?0:r()*.20-.06,uy=stationary?0:r()*.42;
    const urge=new SpeedRequest(rnd);
    let mouthApproach=0,near=99,handGap=99,held=false,up=0,hitSpeed=0,maxClosing=0,power=0,
      playerAccel=0,pull=0,gripIn=0,velocityAtReach=0,nearTime=NaN,meanPower=0,
      front=0,contactTime=0,claw=0,blow=null,defended=false;
    const frames=[],events=[];
    let streak=0,longest=0,losses=0,outside=0,returned=0,firstLow=null;
    const handIds=['l_hand','r_hand'].map(n=>mj.mj_name2id(pack.model,5,n+s.suffix)).filter(n=>n>=0);
    const head=mj.mj_name2id(pack.model,5,'head'+s.suffix);
    const d=pack.data,c=spec.player.walk_force_cap,ticks=Math.round(seconds*50);
    const dir=(id,px,py)=>Math.hypot(d.geom_xpos[id*3]-px,d.geom_xpos[id*3+1]-py);
    for(let tick=0;tick<ticks;tick++){
      if(entry&&!onset&&s.out<=0&&(s.crawler||s.posture().up)){
        const [x,y]=s.pelvisPos(),[px,py]=s.playerXY();
        if(Math.hypot(x-px,y-py)<1.86)onset={t:d.time,x:readStrike(s,fight.arms[0],role,fight.temperament[0])};
      }
      const x=fight.speed(0);
      if(strike&&decision<0)decision=fight.selected[0];
      const speed=urge.next(Math.min(t.ranges.speed[1],t.values.speed*x*pace),t.values.lurch,.02);
      const raw=brain.act(s.observe(speed));
      const act=fight.modulate(0,raw);
      s.setAction(s.stir(fight.finish(0,attention?gaze.modulate(0,act):act),rnd));
      let input=null;
      const p=s.playerXY(),q=s.pelvisPos();
      const gap=Math.hypot(p[0]-q[0],p[1]-q[1]);
      let handDist=99;
      for(const k of handIds)handDist=Math.min(handDist,dir(k,...p)-pack.model.geom_size[3*k]-.22);
      handGap=Math.min(handGap,handDist);
      const closing=((p[0]-q[0])*d.qvel[s.rootV]+(p[1]-q[1])*d.qvel[s.rootV+1])/gap;
      if(gap<1.45&&gap>.46&&s.posture().up){
        if(!Number.isFinite(nearTime)){velocityAtReach=closing;nearTime=d.time}
        maxClosing=Math.max(maxClosing,closing);
      }
      const face=dir(head,...p)-pack.model.geom_size[3*head]-.22;
      near=Math.min(near,face);
      if(probe&&face<.5){
        const x=p[0]-d.geom_xpos[3*head],y=p[1]-d.geom_xpos[3*head+1];
        const z=d.geom_xpos[3*head+2]-d.xpos[3*s.playerBody+2],r=Math.max(.01,Math.hypot(x,y));
        const b=9*s.geomBody[head],m=d.xmat;
        const straight=(x*m[b]+y*m[b+3])/r,tilt=(x*m[b+2]+y*m[b+5])/r;
        const quality=Math.max(0,straight-.64*Math.abs(tilt+.25)-Math.max(0,.18-z,z-1.65));
        mouthApproach=Math.max(mouthApproach,quality*Math.min(1,1-2*face));
      }
      if(defense==='learned'){
        if(!fight.buttonHeld)input=guard.choose([{touching:fight.contacts.length>0}]);
      }else if(defense&&!defended){
        if(defense==='parry'&&Math.min(face,handDist)<.125){input={parry:true};defended=true}
        else if(defense==='shove'&&fight.contacts.length>0){input={shove:true};defended=true}
        else if(defense==='pry'&&fight.stats().grips){input={shove:true};defended=true}
      }
      for(let k=0;k<spec.substeps;k++){
        fight.step(ux,uy+dodge*Math.sin(tick*.055),c,input);
        const z=fight.stats();
        if(z.event&&z.event!==blow){
          if(!blow)hitSpeed=closing;
          blow=z.event;
          events.push(blow);
        }
        if(z.grips>0&&!held){held=true;gripIn=face}
        else if(z.grips===0)held=false;
        if(held){pull=Math.max(pull,gripIn-face);claw=Math.max(claw,Math.max(0,gripIn-face)*Math.min(1,fight.measure.held/.09))}
        if(fight.contacts.length)contactTime+=spec.physics_dt;
        if(d.xfrc_applied.some(x=>x!==0)||d.qfrc_applied.some(x=>x!==0))throw Error('Force leaked');
      }
      if(s.posture().up){
        up++;
        if(streak){returned++;streak=0}
      }else if(balance){
        if(!streak){losses++;firstLow??=d.time}
        longest=Math.max(longest,++streak);
        outside+=+(gap>1.86);
      }
      const work=s.effort().power;
      meanPower+=work;power=Math.max(power,work);
      playerAccel=Math.max(playerAccel,Math.hypot(d.qvel[s.pxV]-ux,d.qvel[s.pyV]-uy));
      front=Math.max(front,d.qpos[s.rootQ]+dist);
      if(trace)frames.push([d.time,...s.pelvisPos(),...s.playerXY(),gap,face,handDist,
        closing,work,...[0,1].map(j=>fight.arms[0][j].signal[8]),fight.stats().grips,fight.stats().damage]);
    }
    assert.equal(s.warningCount(),0);
    assert.ok(d.qpos.every(Number.isFinite)&&d.qvel.every(Number.isFinite));
    const out={who,id,seed,role,...(probe?{mouthApproach}:{}),...(entry?{onset}:{}),...(strike?{decision}:{}),firstHit:events.find(e=>e.damage>0)?.t??null,...fight.measure,near,handGap,playerAccel,contactTime,up:up/ticks,finished:s.posture().up,
      hitSpeed,maxClosing,delta:maxClosing-velocityAtReach,front,claw,pull,power,meanPower:meanPower/ticks,
      gap:Math.hypot(d.qpos[s.rootQ]-d.qpos[s.pxQ],d.qpos[s.rootQ+1]-d.qpos[s.pyQ]),...(trace?{events,frames}:{}),
      ...(balance?{balance:{losses,returned,longest:longest*.02,low:(ticks-up)*.02,
        firstLow,away:outside*.02,endStreak:streak*.02}}:{})};
    if(lead)Object.assign(out,{sides:record.sides,lead:fight.lead?.side[0]??-1});
    return out;
  }
  return {run,close:()=>data.forEach(({fight,pack})=>{fight.dispose();pack.dispose()})};
}
if(workerData?.type==='interaction'){
  const lab=await experiment(workerData.all);
  parentPort.on('message',task=>{
    if(!task){lab.close();parentPort.close();return}
    parentPort.postMessage(task.map(lab.run));
  });
}
export function pool(count=3,all=false){
  const workers=Array.from({length:count},()=>new Worker(new URL(import.meta.url),{workerData:{type:'interaction',all}}));
  return {
    async run(tasks){
      const results=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        const onerror=err=>reject(err);
        w.once('error',onerror);
        w.once('message',r=>{w.off('error',onerror);resolve(r)});
        w.postMessage(tasks.filter((_,j)=>j%workers.length===i));
      })));
      return tasks.map((_,i)=>results[i%count][Math.floor(i/count)]);
    },
    async close(){await Promise.all(workers.map(w=>new Promise(resolve=>{w.once('exit',resolve);w.postMessage(null)})))},
  };
}
