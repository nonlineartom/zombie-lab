// Spectator-only measurements. Capture real worker packets, then play them
// through the production display sampler with one or more frames between ticks.
import assert from 'node:assert/strict';
import {CrowdBlend} from '../src/crowdBlend.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';

function actor(f,i,id){
  const s=f.steps;
  return {id,rig:f.rig[i],x:f.x[i],y:f.y[i],Z:f.z[i],yaw:f.yaw[i],phase:f.phase[i],
    age:f.knockdown[i],facing:f.knockYaw[i],side:f.knockSide[i],L:s.stepLeft[i],R:s.stepRight[i],H:s.stepHip[i],
    LX:s.stepLX[i],LY:s.stepLY[i],RX:s.stepRX[i],RY:s.stepRY[i]};
}

export class DisplayTrace {
  constructor(f,hz){
    assert.ok(hz>=60&&hz%30===0);
    this.ratio=hz/30;
    this.draw=new CrowdFlow(f.count,7,[],true,true);
    this.draw.rig.set(f.rig);
    this.blend=new CrowdBlend(this.draw);
    this.history=[];
    this.pairs=[];
  }
  observe(pool){
    const f=pool.flow,packet=pool.frame(),{steps:s}=f;
    assert.equal(packet.steps,this.history.length+1);
    // Pressure and planted state are labels only, unavailable to CrowdBlend.
    const planted=new Uint8Array(f.count);
    for(let i=0;i<f.count;i++){
      if(s.leftPlant.planted(i))planted[i]|=1;
      if(s.rightPlant.planted(i))planted[i]|=2;
      const j=f.stepOver[i];
      if(j<0||f.knockdown[i]>=0||f.rig[i]===4)continue;
      this.pairs.push({tick:this.history.length,i,j,walker:pool.proxyIds[i],base:pool.proxyIds[j]});
    }
    this.history.push({packet,ids:pool.proxyIds.slice(),pressure:f.contacts.compression.slice(),
      over:f.stepOver.slice(),recovering:f.recovering.slice(),planted,watch:new Map()});
  }
  samples(){
    const {history,ratio,draw:f,blend}=this,frames=[];
    // Check the final 200 ms of approach and first 300 ms after release too.
    // If two episodes are close, count the nearer tick once for that pair.
    for(const pair of this.pairs){
      const {tick,i,j,walker,base}=pair,key=i*f.count+j;
      for(let k=Math.max(0,tick-6);k<=Math.min(history.length-1,tick+9);k++){
        const h=history[k];
        if(h.ids[i]!==walker||h.ids[j]!==base)continue;
        const prev=h.watch.get(key);
        if(!prev||Math.abs(prev.tick-k)>Math.abs(tick-k))h.watch.set(key,pair);
      }
    }
    for(let k=0;k<history.length;k++){
      const h=history[k],b=history[k+1],a=h.packet;
      if(!h.watch.size)continue;
      const held=b&&a.count!==b.packet.count;
      for(let m=0;m<(b?ratio:1);m++){
        const t=(a.steps+m/ratio)/30;
        blend.sample(f,t,a,b?.packet);
        for(const {tick,i,j,walker,base} of h.watch.values()){
          if(f.knockdown[i]>=0||f.knockdown[j]<0)continue;
          const w=actor(f,i,walker),p=actor(f,j,base);
          assert.ok(!w.Z&&p.Z>=0);
          const mask=b&&!held?h.planted[i]&b.planted[i]:h.planted[i];
          frames.push({t,walker:w,body:p,sub:m,held:!!held,stage:k-tick,pressure:h.pressure[i],
            planted:mask,release:h.recovering[j],other:h.over[i]>=0&&h.over[i]!==j});
        }
      }
    }
    return frames;
  }
}

function profile(a){
  const b=a.filter(Number.isFinite).sort((x,y)=>x-y),n=b.length;
  if(!n)return {n};
  return {n,mean:b.reduce((x,y)=>x+y,0)/n,p50:b[Math.round(.5*(n-1))],p95:b[Math.round(.95*(n-1))],max:b[n-1]};
}

// Use the actual mesh gaps to decide whether a contact is sustained. Do
// not allow the controller's own gait phase or planted flag to remove slip.
function continuous(feet,hz,band){
  const runs=[],last=new Map();
  for(const d of feet){
    if(d.other||!d.hit||Math.abs(d.interval)>band)continue;
    let s=last.get(d.key);
    if(!s||Math.abs(hz*(d.t-s.end)-1)>1e-3){
      s={key:d.key,start:d.t,end:d.t,points:[],span:0,attached:0};
      runs.push(s);
      last.set(d.key,s);
    }
    for(const p of s.points)s.span=Math.max(s.span,Math.hypot(d.x-p.x,d.y-p.y));
    s.points.push(d);
    s.end=d.t;
    if(d.planted)s.attached++;
  }
  const sustained=runs.filter(s=>s.end-s.start>=.0999);
  const slips=sustained.filter(s=>s.span>100).sort((a,b)=>b.span-a.span);
  return {spanMM:profile(sustained.map(s=>s.span)),over100:slips.length,over200:slips.filter(s=>s.span>200).length,
    totalExcessMM:slips.reduce((sum,s)=>sum+s.span-100,0),
    worst:slips.slice(0,8).map(({points,...s})=>({...s,n:points.length}))};
}

export function displayReport({frames,displayHz:hz},rows){
  const compare=[],feet=[],past=new Map(),endpoints=new Map(),air=[],hip=[];
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let held=0;
  for(const [i,f] of frames.entries()){
    const {walker:w,body:b}=f;
    if(f.held){held++;continue}
    if(!f.stage){
      const clear=rows[i].map(([floor,gap,height,hits])=>hits&&height>0?Math.min(floor,gap):floor);
      air.push(Math.min(...clear));
      hip.push(w.H*1000);
    }
    for(let leg=0;leg<2;leg++){
      const [floor,gap,height,hits,z,x,y,,,,,,interval,arm,armPixels]=rows[i][leg];
      const key=w.id+'/'+b.id+'/'+leg,p=past.get(key);
      const hit=height>60&&hits>12;
      const stance=z-1000*(leg?w.R:w.L)<23;
      const planted=Boolean(f.planted&(1<<leg));
      const q={...f,leg,key,hit,floor,gap,interval,arm,armPixels,stance,planted,
        x:1000*(w.x+x),y:1000*(w.y+y)};
      const loaded=hit&&stance&&Math.abs(gap)<50;
      q.loaded=loaded;
      if(p&&Math.abs((f.t-p.t)*hz-1)<1e-4){
        q.delta=distance(q,p);
        if(loaded&&p.loaded&&Math.abs(p.floor-floor)<300/hz){
          q.drift=q.delta;
          if(planted&&p.planted)q.fixedDrift=q.delta;
        }
      }
      feet.push(q);
      past.set(key,q);
      // Compare the actual skinned position between packets to the straight
      // line between their rendered endpoints. A shoe can skate at the input
      // even if the interpolation is accurate.
      if(f.sub){
        const a=endpoints.get(key);
        if(a)a.between.push(q);
      }else{
        const a=endpoints.get(key);
        if(a&&Math.abs((f.t-a.t)*30-1)<1e-4){
          for(const m of a.between){
            const u=m.sub*30/hz;
            const error=distance(m,{x:a.x+u*(q.x-a.x),y:a.y+u*(q.y-a.y)});
            const crosses=m.hit&&a.hit&&q.hit;
            compare.push({error,loaded:a.loaded&&q.loaded&&m.loaded,
              z:Math.abs(m.floor-a.floor-u*(floor-a.floor)),
              newDeep:m.hit&&m.interval< -25&&(!a.hit||a.interval>= -25)&&(!q.hit||q.interval>= -25),
              excess:crosses?Math.max(0,Math.min(a.interval,q.interval)-m.interval):undefined});
          }
        }
        endpoints.set(key,{...q,between:[]});
      }
    }
  }
  const stats=aa=>{
    const hh=aa.filter(d=>d.hit),ss=hh.filter(d=>d.stance),pp=hh.filter(d=>d.planted);
    return {overlap:hh.length,deep25:hh.filter(d=>d.interval< -25).length,deep50:hh.filter(d=>d.interval< -50).length,
      armOverlaps:hh.filter(d=>d.armPixels>3&&d.arm< -25).length,
      armIntrusion:Math.max(0,...hh.filter(d=>d.armPixels>3).map(d=>-d.arm)),
      maxIntrusion:Math.max(0,...hh.map(d=>-d.interval)),
      gapMM:profile(ss.map(d=>d.gap)),plantedGapMM:profile(pp.map(d=>d.gap)),
      high75:pp.filter(d=>d.gap>75).length,driftMM:profile(ss.map(d=>d.drift)),
      plantedDriftMM:profile(pp.map(d=>d.fixedDrift))};
  };
  const detail=d=>({t:d.t,w:d.walker.id,b:d.body.id,leg:d.leg,stage:d.stage,
    pressure:d.pressure,gap:d.gap,interval:d.interval,drift:d.drift,planted:d.planted});
  const sub=feet.filter(d=>d.sub&&!d.other);
  const worst=(key,sign=1)=>sub.filter(d=>d.hit&&Number.isFinite(d[key]))
    .sort((a,b)=>sign*(b[key]-a[key])).slice(0,4).map(detail);
  return {hz,held,pairs:new Set(frames.map(d=>d.walker.id+'/'+d.body.id)).size,
    slides:continuous(feet,hz,40),broadSlides:continuous(feet,hz,60),
    bothClearMM:profile(air),clear75:air.filter(n=>n>75).length,hipMM:profile(hip),
    packets:stats(feet.filter(d=>!d.sub&&!d.other)),display:stats(sub),
    contact:stats(sub.filter(d=>d.stage===0)),pressure:stats(sub.filter(d=>d.pressure>.005)),
    approach:stats(sub.filter(d=>d.stage<0)),stepOff:stats(sub.filter(d=>d.stage>0)),
    interpolation:{xyMM:profile(compare.map(d=>d.error)),zMM:profile(compare.map(d=>d.z)),
      loadedXYMM:profile(compare.filter(d=>d.loaded).map(d=>d.error)),
      newDeep:compare.filter(d=>d.newDeep).length,extraDepthMM:profile(compare.map(d=>d.excess))},
    worstDepth:worst('interval',-1),worstDrift:worst('drift'),worstPlant:worst('fixedDrift')};
}
