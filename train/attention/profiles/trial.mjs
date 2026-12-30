// Run from the repo root with Node 26. No browser scene or private hooks.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../../../web/src/crowdFlow.ts';
import {liveHunt} from '../../../web/src/huntPolicy.ts';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {profiles} from '../../../web/src/attentionModel.ts';

export const N=48, onset=40, cutoff=128, end=240;
export const rng = initial => {
  let x=initial;
  return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
};
export function crowd(n,seed,blocks=[],half=50,firstId=0){
  return new CrowdFlow(n,seed,blocks,true,true,true,true,half,'fever',
    liveHunt({mix:'wild'},undefined,undefined,'district'),firstId);
}
const shuffle=[5,9,1,8,0,3,7,2,6,4,10];
export const conditions=['silent','moving','fixed','shuffled','duplicate','corroborated','reject',
  'split','partial','muted','facing','solo','near','nearSilent','late','leaders','renewed',
  'weak','cross','crossSilent','weakPartial','partialNoise','mutedNoise'];

// The control and each intervention use exactly the same poses, pursuit roles,
// hearing phase, urgency and physics RNG. A rotation changes only attention.
export function trial(seed,weights,mode='moving',rotation=0,record=false,options={}){
  assert(conditions.includes(mode));
  const f=crowd(N,seed),flock=f.swarm.flock;
  const side=seed%2?1:-1,random=rng(seed*139487+400);
  const tx=mode.startsWith('near')?8:13;
  const ex=1+2*random(),ey=6.1+1.7*random(),length=8+2*random();
  const signals=mode==='facing'?'body':mode==='solo'?'off':'call';
  const a=weights?attachAttention(f,weights,seed,{signals,...options}):undefined;
  const partial=['partial','muted','facing','leaders','weakPartial','partialNoise','mutedNoise'].includes(mode);
  const hearing=new Uint8Array(N);
  for(let i=0;i<N;i++){
    const noise=()=>random()+random()+random()-1.5;
    f.adopt(i,(i%8-3.5)*1.36+.10*noise(),(Math.floor(i/8)-2.5)*1.36+.10*noise(),
      0,0,(random()-.5)*.6,random());
    if(!a)continue;
    if(rotation)a.assign(i,profiles[(a.profile[i]+rotation)%5]);
    hearing[i]=+(!partial||a.profile[i]===4);
    if(mode==='leaders'&&hearing[i])a.assign(i,'impulsive');
    if(mode==='muted'||mode==='mutedNoise')a.muted[i]=+(a.profile[i]===4);
  }
  const roles=Array.from(f.hunt.roles),types=a?Array.from(a.profile):[];
  const frames=[],events=[];
  const initial=[],mid=[],follow=[],last=[];
  const ty=tick=>mode.startsWith('cross')?1.1*Math.max(0,(tick-onset)*.05):0;
  const stats=Array.from({length:N},()=>({first:0,ever:0,visible:0,peer:0,
    decisions:0,late:0,switches:0,sent:0,positive:0,negative:0,held:0,renewed:0}));
  const prev=new Int32Array(N),streak=new Int32Array(N);
  const snapshot=tick=>Array.from(f.x,(x,i)=>{
    const y=side*f.y[i];
    assert(Number.isFinite(x+y+f.vx[i]+f.vy[i]));
    return [x,y,Math.hypot(tx-x,ty(tick)-y),Math.hypot(ex-x,ey-y),Math.hypot(ex-x,-ey-y),
      flock.seen[i],flock.confidence[i],a?.focus[i]??0];
  });
  function send(tick,key,x,y,origin=1,level=.98){
    const r={key,x,y:side*y,level,origin,radius:36};
    const heard=a.emit(r,(_,slot)=>hearing[slot]);
    assert.equal(heard,hearing.reduce((sum,n)=>sum+n,0));
    if(record)events.push([tick,key,x,y]);
  }
  function store(tick){
    const round=x=>Math.round(x*100);
    frames.push(Array.from(f.x,(x,i)=>[round(x),round(side*f.y[i]),a?.focus[i]??0,
      flock.seen[i],round(a?.signal[i]??0),round(a?.evidence[i]??0),
      round(side*f.yaw[i]),round(a?.peerLevel[i]??0)]));
  }
  for(let tick=0;tick<end;tick++){
    if(tick===onset)initial.push(...snapshot(tick));
    if(tick===cutoff)mid.push(...snapshot(tick));
    if(tick===164)follow.push(...snapshot(tick));
    if(record&&tick%4===0)store(tick);
    if(a&&mode!=='silent'&&mode!=='nearSilent'&&mode!=='crossSilent'){
      const k=(tick-onset)/8;
      if(Number.isInteger(k)&&k>=0&&k<=10){
        const j=['fixed','reject','renewed'].includes(mode)?10:['shuffled','partialNoise','mutedNoise'].includes(mode)?shuffle[k]:k;
        const x=ex+length*(1-j/10);
        send(tick,1,x,ey,1,mode.startsWith('weak') ? .42 : .98);
        if(mode==='split')send(tick,2,x,-ey);
        if(mode==='duplicate'||mode==='corroborated')send(tick,2,x,ey,mode==='duplicate'?1:2);
      }
      if(tick===72&&(mode==='reject'||mode==='renewed')){
        for(let i=0;i<N;i++)assert(a.reject(i,1));
      }
      if(mode==='renewed'&&tick>=180&&tick<=212&&(tick-180)%8===0)send(tick,1,ex,ey);
      if(mode==='late'&&tick>=76&&tick<=156&&(tick-76)%8===0)send(tick,2,ex,-ey);
    }
    f.step(.05,tx,side*ty(tick+1));
    if(!a||tick<onset||tick%4!==3)continue;
    for(let i=0;i<N;i++){
      const s=stats[i],choice=a.focus[i];
      assert(Number.isFinite(a.signal[i]+a.margin[i]+a.confidence[i]));
      if(tick>=cutoff){
        if(tick>=180&&tick<200&&choice>0)s.renewed=1;
        continue;
      }
      if(tick===onset+3)s.first=+(choice!==0);
      if(choice!==0){
        s.ever=1;s.decisions++;
        if(flock.seen[i])s.visible=1;
        if(choice===-1)s.peer=1;
        if(choice===1)s.positive++;
        if(choice===2)s.negative++;
        if(tick>=88)s.late++;
      }
      if(tick>onset+3&&prev[i]!==choice)s.switches++;
      streak[i]=choice!==0?(prev[i]===choice?streak[i]+1:1):0;
      if(streak[i]>=6)s.held=1;
      prev[i]=choice;
      s.sent+=a.signal[i];
    }
  }
  last.push(...snapshot(end));
  if(record)store(end);
  return {seed,mode,rotation,tx,ex,ey,initial,mid,follow,last,roles,types,hearing,stats,frames,events};
}

export function compare(control,arm){
  assert.deepEqual(control.initial,arm.initial);
  assert.deepEqual(control.roles,arm.roles);
  const rows=[];
  for(let i=0;i<N;i++){
    const x=arm.mid[i],z=control.mid[i],end=arm.last[i];
    const away=x[2]-z[2],closer=z[3]-x[3],opposite=z[4]-x[4];
    const diverted=+(away>=.5&&closer>=1);
    const reverse=+(away>=.5&&opposite>=1);
    const s=arm.stats[i];
    rows.push({id:i,type:arm.types[i],role:arm.roles[i],hears:arm.hearing[i],
      ...s,diverted,reverse,away,closer,remaining:end[2]-control.last[i][2],
      switchedSide:+(arm.follow[i][2]-control.follow[i][2]>=.5&&control.follow[i][4]-arm.follow[i][4]>=1),
      towardA:+(diverted&&x[1]-z[1]>=.75),towardB:+(reverse&&x[1]-z[1]<=-.75),
      cleared:+(end[7]===0),sight:end[5],memory:+(end[6]>0),baselineSight:control.last[i][5],
      both:+(s.positive>0&&s.negative>0)});
  }
  return rows;
}
