// Contact timing experiments in the live yard. Both bodies and the
// player are fully simulated. A defender reacts to what actually happens.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {huntRandom} from '../src/huntRandom.ts';
import {obstacles} from '../src/arena.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {FollowThrough} from '../src/follow.ts';
import {PackReach,reachSize} from '../src/packReach.ts';
import {Tandem,waitTicks} from '../src/tandem.ts';

const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const sat=x=>Math.max(0,Math.min(1,x));
export const labels=['hit','early','damage','grip','bite','repeat','peer','both','chain','team','fall','blocked'];
export const moves=['cross','back','cut','hold','dodge','flee'];
export async function experiment(){
  const [mj,assets,student,rush,dash]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f),true),
    ...['student','hunt-rush','hunt-dash'].map(k=>asset(k+'.json').then(JSON.parse))]);
  const names=assets.cast.map(a=>a.id);
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},rush,dash);
  config.traffic=config.pincer=config.timing=undefined;
  let h,current,events,decision,selector,timing,reach,follow,adapt;
  const reaction=(x,i,prior,reason)=>{
    const option=adapt(x,i,prior,reason,decision);
    if(option!==undefined&&!decision)decision={i,x:x.slice(),k:h.ticks,prior,reason,offset:events.length};
    return option;
  };
  const control=(x,i)=>{
    if(!selector)return 0;
    const option=selector(x,i,decision);
    if(option===undefined)return 0;
    if(!decision)decision={i,x:x.slice(),k:h.ticks};
    return option;
  };
  function load(pair){
    if(current===pair.join())return;
    h?.dispose();
    const cast=pair.map(i=>assets.cast[i]);
    h=new Horde(mj,{...assets,cast},1,undefined,true,0,true,[student],true,true,
      {hunt:config,autoDefense:true,scheduledTouch:true});
    current=pair.join();
    const f=h.fight,report=f.report.bind(f);
    assert.ok(!h.pack.sims[0].crawler&&f.arms[0].some(a=>a.hand.g>=0),
      'The follower needs an upright gait and a working hand: '+cast[0].id);
    f.report=(...args)=>{report(...args);events.push(f.event)};
    timing=new Tandem(h.actors,obstacles,control);
    follow=new FollowThrough(h.actors,obstacles,reaction);
    reach=new PackReach(h.actors,obstacles,Array(reachSize).fill(0));
  }
  function scatter(rng,swap){
    const px=-5.5+.28*rng(),py=.56*rng()-.27;
    for(let k=0;k<120;k++){
      const b=6.2831853*rng(),a=b+(rng()<.5?-1:1)*(.56+2.14*rng());
      const r=rng()<.22?1.31+.54*rng():1.88+.83*rng();
      const slots=[a,b].map((theta,i)=>{
        const radius=i===0?r:Math.min(r-.1,.93+1.3*rng());
        return {x:px-radius*Math.cos(theta),y:py-radius*Math.sin(theta),yaw:theta+(rng()-.5)*.81};
      });
      const [u,v]=slots;
      if(Math.hypot(u.x-v.x,u.y-v.y)<1.23)continue;
      h.pack.reset(px,py,swap?slots.reverse():slots);
      if(!h.overlapAtRest())return;
    }
    throw Error('No clear tandem placement');
  }
  function run({pair,seed,guard,move,roles,until=120,limit=76,shared,detail=true,gain=1,swap=false,react,retain=false},policy,full=false){
    load(pair);
    const rnd=huntRandom(seed^0x49968e3),f=h.fight;
    events=[];decision=null;selector=policy;
    f.tandem=policy?timing:undefined;
    adapt=react;f.follow=react?follow:undefined;
    f.reach=shared?reach:undefined;
    if(shared){
      assert.equal(shared.length,reachSize);
      reach.weights.set(shared);reach.detail=detail;reach.gain=gain;
    }
    h.reset(seed);scatter(rnd,swap);
    h.traits.forEach((t,i)=>t.apply(h.pack.sims[i]));h.sense();
    if(roles)h.hunt.roles.set(roles);
    const yaw=rnd()*Math.PI*2,u=Math.cos(yaw),v=Math.sin(yaw),side=rnd()<.5?-1:1;
    const pace=.42+.72*rnd(),scale=.75+.5*rnd();
    let low=0,otherLow=0,active=0,social=0;
    for(let k=0;k<(full?until:decision?decision.k+until:limit);k++){
      const t=k/(50*scale),m=move==='cross'?pace:move==='back'?-.35:
        move==='cut'?(t<.78?.56:-.63):move==='dodge'?pace*Math.cos(t*2.7):0;
      const d=move==='cut'?.48*side:move==='dodge'?.25*side*Math.sin(t*4):0;
      const action=guard&&!f.buttonHeld?h.defense.choose(h.actors):null;
      h.tick(move==='flee'?action??{vx:0,vy:0,assist:true}:{...action,vx:u*m-v*d,vy:v*m+u*d,assist:false});
      if(full||decision){
        active++;
        if(shared&&reach.active.some(v=>v>0))social++;
        if(!h.actors[0].up&&!h.actors[0].crawler)low++;
        if(!h.actors[1].up&&!h.actors[1].crawler)otherLow++;
      }
    }
    const m=f.measure;
    assert.equal(h.pack.sims[0].warningCount(),0);
    assert.ok(m.maxForce<=650.001&&m.hands<=m.handContacts&&m.mouths<=m.mouthContacts);
    if(!guard)assert.equal(m.parries+m.shoves,0);
    if(!full&&!decision)return null;
    const start=full?0:decision.k*.02;
    // Never let the impact which triggered a choice count as its reward.
    const scored=react&&!full?events.slice(decision.offset):events.filter(e=>e.t+1e-8>=start);
    const hits=scored.filter(e=>e.damage>0),mine=hits.filter(e=>e.i===0);
    const partner=hits.some(e=>e.i===1);
    const chain=hits.some((e,k)=>hits.slice(0,k).some(a=>a.i!==e.i&&
      (react&&!full?Math.round((e.t-a.t)*1e6)<800000:e.t-a.t<.8)));
    const damage=group=>group.reduce((s,e)=>s+e.damage,0);
    const y=[+!!mine.length,mine.length?sat(1-(mine[0].t-start)/(until*.02)):0,sat(damage(mine)/26),
      +scored.some(e=>e.i===0&&e.kind==='grip'),+mine.some(e=>e.kind==='mouth'),+(mine.length>=2),
      +partner,+(partner&&mine.length>0),+chain,sat(damage(hits)/40),+(low>=10),
      +scored.some(e=>e.i===0&&(e.kind==='parry'||e.kind==='shove'))];
    assert.ok(y.length===labels.length&&y.every(Number.isFinite));
    const details=shared||full||react?[0,1].map(i=>{
      const group=hits.filter(e=>e.i===i);
      return {hit:+!!group.length,damage:damage(group),bite:+group.some(e=>e.kind==='mouth'),
        grip:+scored.some(e=>e.kind==='grip'&&e.i===i),repeat:+(group.length>=2),
        blocked:+scored.some(e=>e.i===i&&(e.kind==='parry'||e.kind==='shove')),
        early:group.length?sat(1-(group[0].t-start)/(until*.02)):0};
    }):undefined;
    return {decision,y,active,details,social,...(retain?{events}:{}),damage:damage(hits),low:low/Math.max(1,active),otherLow:otherLow/Math.max(1,active),
      first:hits.length?hits[0].t-start:until*.02,roles:[...h.hunt.roles],
      forces:m.maxForce,raw:{hands:m.hands,bites:m.mouths,latches:m.latches,shoves:m.shoves,parries:m.parries}};
  }
  function match(t){
    const sequence=option=>run(t,(_,i,previous)=>!i&&!previous?option:undefined);
    const row=sequence(0);
    if(!row)return null;
    const {decision:{x,k},roles}=row;
    const y=[row.y];
    for(let i=1;i<waitTicks.length;i++){
      const alternative=sequence(i);
      assert.deepEqual(alternative.decision,row.decision,'Approach changed before choosing a delay');
      assert.deepEqual(alternative.roles,roles);
      y.push(alternative.y);
    }
    return {x,k,y,roles};
  }
  return {match,run,names,close:()=>h?.dispose()};
}
