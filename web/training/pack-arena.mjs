// The scorer sees a full rollout. The pack policy only sees local sensory
// readings. No trajectory, gate radius or group identity is a policy input.
import { CrowdFlow } from '../src/crowdFlow.ts';
import { Knockdowns } from '../src/knockdowns.ts';
import { district } from '../src/district.ts';
import { Pursuit } from '../src/pursuit.ts';
import { rngFor } from './swarm-arena.mjs';
const pool=new Map();
const clip=x=>Math.max(0,Math.min(1,x));

export function hunt({seed,count,hz,seconds,style=0,layout=0,pulses:extended=false},w){
  const half=count>2200?74:50,id=count+'/'+layout;
  if(!pool.has(id)){
    const blocks=layout===0?district:district.map(b=>layout===1?{...b,x:-b.y,y:b.x,w:b.d,d:b.w}:{...b,x:-b.x});
    const f=new CrowdFlow(count,seed,blocks,true,true,true,true,half);
    f.stride.set([.83696288,.99777937,.74208093,.63295627,.27699944,2.20764518,.8381874,.5817163,3.195117,.66900456,.5005042]);
    if(pool.size>=8)pool.delete(pool.keys().next().value);
    pool.set(id,{blocks,f,down:new Knockdowns(f)});
  }
  const {blocks,f,down}=pool.get(id);
  f.reset(seed);down.reset();f.waves.net.weights.set(w);
  const {x,y,vx,vy,waves,swarm}=f;
  const startX=x.slice(),startY=y.slice(),oldX=x.slice(),oldY=y.slice();
  const dt=1/hz,rnd=rngFor(seed^0x730b3e21),pilot=new Pursuit(seed^0x20261228,blocks,half);
  pilot.flow=f;
  const player={x:0,y:0,vx:0,vy:0};
  const approach=[(extended?3.6:5.2)+2*rnd(),(extended?8.5:10)+3*rnd()];
  const cross=approach.map(()=>new Uint8Array(count));
  const pulses=approach.map(()=>new Uint16Array(Math.ceil(seconds/1.5)+1));
  const arrivals=approach.map(()=>[]);
  const fast=new Uint8Array(count);
  const patterns=new Set();
  let candidates=0,close=0,stuck=0,run=0,sprint=0,ground=0,news=0,group=0,surge=0,opportunity=0;
  let samples=0,alignment=0,pressure=0,flanks=0,travel=0;
  const multiplier=[.78,1.2,1.7,2.1,2.55,0][style];
  for(let tick=1;tick<=seconds*hz;tick++){
    const move=multiplier?pilot.step(dt,player,[]):player;
    player.vx=move.vx*multiplier;player.vy=move.vy*multiplier;
    player.x+=dt*player.vx;player.y+=dt*player.vy;
    f.step(dt,player.x,player.y);
    if(tick%(hz/2))continue;
    const now=tick*dt,px=player.x,py=player.y;
    let ahead=0,left=0,right=0;
    samples++;
    for(let i=0;i<count;i++){
      const dx=px-x[i],dy=py-y[i],d=Math.sqrt(dx*dx+dy*dy);
      const mx=(x[i]-oldX[i])*2,my=(y[i]-oldY[i])*2;
      oldX[i]=x[i];oldY[i]=y[i];
      if(f.knockdown[i]>=0)continue;
      const speed=Math.sqrt(mx*mx+my*my),forward=(mx*dx+my*dy)/Math.max(.1,d);
      const side=(dx*my-dy*mx)/Math.max(.1,d);
      const heard=swarm.flock.confidence[i]>0;
      news+=+heard;
      if(d<4&&speed>.1)close++;
      if(d>4&&d<32){
        candidates++;
        travel+=Math.max(-.4,Math.min(1.25,forward));
        stuck+=+(speed<.085);
        pressure+=clip((f.contacts.compression[i]-.02)*15);
        if(forward>.08&&Math.abs(side)>.5*speed){
          flanks++;if(side>0)left++;else right++;
        }
        if(forward>.15&&speed>.25){
          ahead++;
          const flock=swarm.flock;
          alignment+=clip((flock.alignX[i]*vx[i]+flock.alignY[i]*vy[i])/(.07+speed));
        }
        if(waves.runner[i]&&heard){
          opportunity++;
          const rushing=forward>.8&&speed>1.35&&speed<2.20;
          if(rushing){
            run++;if(fast[i])sprint++;
          }
          fast[i]=+rushing;
        }
      }
      if(d>approach[1]||now<.75||forward<.08)continue;
      for(let k=0;k<2;k++){
        if(d>approach[k]||cross[k][i])continue;
        const u=x[i]-startX[i],v=y[i]-startY[i];
        if(u*u+v*v<3.24||Math.hypot(startX[i]-px,startY[i]-py)<d+1.15)continue;
        cross[k][i]=1;pulses[k][Math.floor(now/1.5)]++;
        const list=arrivals[k];
        let peers=0;
        for(let ix=list.length-1;ix>=0&&now-list[ix].t<2.1;ix--){
          const a=list[ix],j=a.i;
          if((startX[i]-startX[j])**2+(startY[i]-startY[j])**2<14&&
            dx*a.dx+dy*a.dy>.78*d*a.d)peers++;
        }
        group+=Math.min(peers,3)/3;surge+=+(peers>=2);
        list.push({i,t:now,dx,dy,d});
      }
    }
    patterns.add([Math.floor(10*left/(1+ahead)),Math.floor(10*right/(1+ahead)),Math.min(4,Math.floor(90*ahead/count))].join('/'));
  }
  let bursts=0;
  for(const p of pulses){
    const mean=p.reduce((a,b)=>a+b,0)/p.length;
    bursts+=Math.min(1.3,Math.sqrt(p.reduce((a,b)=>a+(b-mean)**2,0)/p.length)/(3+mean));
  }
  ground=arrivals[0].length+arrivals[1].length;
  const denom=Math.max(1,candidates),h=Math.max(1,samples*count);
  // A high early spike followed by a permanent plug is a bad result.
  // Credit a new pulse only after real previous traffic, when the
  // intervening valley is low and the next crest actually arrives.
  let renewal=0,late=0,diversity=0;
  if(extended)for(const series of pulses){
    const sum=series.reduce((s,n)=>s+n,0);
    const mean=sum/series.length;
    let total=0,best=0,second=0,peak=-10,after=0,groups=0;
    for(let j=0;j<series.length-1;j++){
      const batch=series[j];
      if(j>series.length*.55)after+=batch;
      if(batch)groups++;
      if(j>=3&&batch>series[j-1]&&batch>=series[j+1]&&total>2){
        const quiet=Math.min(series[j-1],series[j-2]);
        const credit=(batch-quiet)/(3+mean+quiet)*clip(total/(4+mean));
        if(credit>best){
          if(j-peak>=3)second=best;
          best=credit;peak=j;
        }else if(j-peak>=3)second=Math.max(second,credit);
      }
      total+=batch;
    }
    renewal+=.5*clip((best+.67*second)/2.4);
    late+=.5*clip(after/(3+sum*.36));
    diversity+=.5*clip(groups/(.48*series.length));
  }
  return {...(extended?{renewal,late,diversity}:{}),arrival:Math.min(1.5,ground/(.04*count+4)),peers:group/(5+ground),trios:surge/(6+ground),
    bursts:bursts*.5,radial:travel/denom,flanks:flanks/denom,alignment:alignment/denom,
    news:news/h,burstSpeed:(run+sprint)/(4+2*opportunity),novel:patterns.size/samples,
    pressure:pressure/denom,falls:down.total/count,stuck:stuck/denom,close:Math.min(1,close/samples/4)};
}
export function packScore(a){
  if(a.renewal!==undefined)return 3.25*a.arrival+3.1*a.renewal+1.65*a.late+1.4*a.diversity+
    5.9*a.peers+6.1*a.trios+2.55*a.radial+2.3*a.flanks+1.2*a.alignment+.8*a.news+
    1.4*a.burstSpeed+.68*a.novel+1.35*a.close-2*a.pressure-3.2*a.falls-1.8*a.stuck;
  return 2.7*a.arrival+4.4*a.peers+4.8*a.trios+1.6*a.bursts+
    3.2*a.radial+3.1*a.flanks+1.35*a.alignment+1.1*a.news+
    1.65*a.burstSpeed+.41*a.novel+1.22*a.close-1.8*a.pressure-2.7*a.falls-1.75*a.stuck;
}
