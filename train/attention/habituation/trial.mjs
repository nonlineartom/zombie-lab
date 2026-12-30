// A matched encounter measures what the listener remembers at identical
// initial poses. The separate closed-loop study lets previous motion persist.
import assert from 'node:assert/strict';
import {crowd,N,rng,onset,cutoff} from '../profiles/trial.mjs';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {attachRecall} from '../../../web/src/soundMemory.ts';
import {RenewalNet} from '../../../web/src/renewalNet.ts';
import {profiles} from '../../../web/src/attentionModel.ts';

export const A=[.23,.74,.31],B=[.81,.22,.88],near=[.26,.69,.33];
export const bands=['persistent','gradual','quick'];
export const band=x=>bands[x<.1?0:x<.7?1:2];

export function group(n,seed,weights,options={},blocks=[],half=50){
  const f=crowd(n,seed,blocks,half);
  const a=attachAttention(f,weights.attention,seed);
  const m=options.legacy?undefined:attachRecall(a,weights.recall,seed,{
    plasticity:options.rate,renewal:weights.renewal?new RenewalNet(weights.renewal):undefined,
    excitement:weights.excitement,joining:weights.joining
  });
  const leaders=new Uint8Array(n);
  for(let i=0;i<n;i++){
    leaders[i]=+(a.profile[i]===4);
    if(options.leaders&&leaders[i])m.assign(a.id[i],.02);
  }
  return {a,m,f,leaders};
}

export function sample(){
  return {held:0,called:0,direct:0,peer:0,ever:0,seen:0,calls:0,checks:0,first:0,late:0,streak:0,prev:0};
}

export function decision(s,choice,signal,seen,index){
  if(choice){
    s.ever=1;s.direct|=+(choice>0);s.peer|=+(choice===-1);s.seen|=+!!seen;
    s.checks++;
    if(index===0)s.first=1;
    if(index>=12)s.late=1;
  }
  s.streak=choice?(s.prev===choice?s.streak+1:1):0;
  if(s.streak>=6)s.held=1;
  s.calls+=signal;
  if(signal>.2)s.called=1;
  s.prev=choice;
}

export function movement(row,now,quiet,tx,ty,ex,ey){
  const [x,y]=now,[qx,qy]=quiet;
  row.away=Math.hypot(tx-x,ty-y)-Math.hypot(tx-qx,ty-qy);
  row.closer=Math.hypot(ex-qx,ey-qy)-Math.hypot(ex-x,ey-y);
  row.diverted=+(row.away>=.5&&row.closer>=1);
  row.committed=row.held*row.diverted;
}

export function matched(seed,weights,opt={},record=false){
  const {f,a,m,leaders}=group(N,seed,weights,opt);
  const rand=rng(seed*139487+400),side=seed%2?1:-1;
  const tx=13,ex=1+2*rand(),ey=6.1+1.7*rand(),length=(8+2*rand())*(opt.fixed?0:1),sx=ex+length;
  const rows=[],frames=[],hears=new Uint8Array(N);
  const key=101,count=opt.history??0;
  let clock=0;
  for(let i=0;i<N;i++){
    const noise=()=>rand()+rand()+rand()-1.5;
    f.adopt(i,(i%8-3.5)*1.36+.10*noise(),(Math.floor(i/8)-2.5)*1.36+.10*noise(),
      0,0,(rand()-.5)*.6,rand());
    hears[i]=+(!opt.partial||!!leaders[i]);
    a.muted[i]=+(opt.mute==='all'||(opt.mute==='leaders'&&leaders[i])||
      (opt.mute==='persistent'&&m.rate[i]<.1));
    rows.push({id:i,profile:profiles[a.profile[i]],role:f.hunt.roles[i],
      hears:hears[i],rate:m?.rate[i]??0,band:band(m?.rate[i]??0),...sample()});
  }
  // Preload direct observations without moving the bodies or consuming
  // sensor noise from the test encounter. All arms see the same final pulse.
  const prior=rng(seed*911+123);
  for(let j=0;j<count;j++){
    const k=opt.sameKey?key:j+1;
    for(let i=0;i<N;i++){
      const jitter=()=>.22*(prior()+prior()-1);
      const r={key:k,x:sx+(opt.shift??0)+jitter(),y:side*ey+jitter(),
        signature:opt.noSignature?undefined:A,level:.82};
      a.hear(i,r);
      a.hear(i,{...r,x:ex+(opt.shift??0)+jitter()});
      const hit=opt.found===true||j>=count-(opt.lastHits??0);
      if(hit)assert(a.confirm(i,k));
      else if(!opt.unchecked)assert(a.reject(i,k));
    }
    const dt=j===count-1?(opt.gap??4)-onset*.05:8;
    a.advance(dt);clock+=dt;
  }
  // The two-second lead-in is part of the final quiet interval.
  // Strip any remaining short-lived track before the identical warm-up.
  if(count)for(let i=0;i<N;i++)a.clear(i);
  const poses=()=>Array.from(f.x,(x,i)=>[x,side*f.y[i]]);
  const snap=()=>{
    const q=v=>Math.round(100*v);
    frames.push(Array.from(f.x,(x,i)=>[q(x),q(side*f.y[i]),a.focus[i],q(a.signal[i]),
      q(side*f.yaw[i]),q(a.peerLevel[i]),f.swarm.flock.seen[i]]));
  };
  let initial,mid;
  for(let t=0;t<cutoff;t++){
    if(t===onset)initial=poses();
    if(record&&t%4===0)snap();
    const j=(t-onset)/8;
    if(!opt.silent&&Number.isInteger(j)&&j>=0&&j<=10){
      const heard=a.emit({key,origin:1,x:ex+length*(1-j/10),y:side*ey,level:.98,radius:36,
        signature:opt.noSignature?undefined:opt.sound??A},(_,i)=>hears[i]);
      assert.equal(heard,hears.reduce((sum,n)=>sum+n,0));
    }
    f.step(.05,tx,0);clock+=.05;
    if(t<onset||t%4!==3)continue;
    for(let i=0;i<N;i++){
      const s=rows[i];
      decision(s,a.focus[i],a.muted[i]?0:a.signal[i],f.swarm.flock.seen[i],(t-onset-3)/4);
      if(!s.hears)assert(!a.signal[i]&&!s.direct);
      assert(Number.isFinite(s.calls+a.confidence[i]+f.x[i]+f.y[i]));
    }
  }
  mid=poses();
  if(record)snap();
  for(const s of rows){
    s.calls/=22;
    const k=a.tracks.find(s.id,key,clock);
    s.history=k>=0&&m?m.comparisons[k]:0;
    s.expected=k>=0&&m?m.expected[k]:0;
  }
  return {seed,tx,ex,ey,sx,frames,rows,initial,mid};
}

export function compare(arm,quiet){
  assert.deepEqual(arm.initial,quiet.initial);
  for(const s of arm.rows){
    const i=s.id;
    assert(s.profile===quiet.rows[i].profile&&s.role===quiet.rows[i].role);
    movement(s,arm.mid[i],quiet.mid[i],arm.tx,0,arm.ex,arm.ey);
  }
  return arm.rows;
}
