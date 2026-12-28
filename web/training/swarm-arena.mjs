// Cooperative rewards are computed on accepted motion, not policy wishes.
// The trainer uses the same traffic, knockdowns and steps as the live yard.
// No assets, clips, trajectories, or physics dependencies need to be copied.
import { CrowdFlow } from '../src/crowdFlow.ts';
import { Pursuit } from '../src/pursuit.ts';
import { district } from '../src/district.ts';
import { Knockdowns } from '../src/knockdowns.ts';
export const rngFor=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const sq=(x,y)=>x*x+y*y;
const unit=x=>Math.max(0,Math.min(1,x));
const dist=(x,y)=>Math.sqrt(x*x+y*y);
const clip=x=>Math.min(1,Math.max(-1,x));
const scenarios=new Map();
export function play({seed,count=256,seconds=12,hz=20,layout=0,style=0,ingress=false,pilot=false},weights){
  const id=[count,layout,!!weights].join('/');
  if(!scenarios.has(id)){
    const blocks=layout===1?district.map(b=>({...b,x:-b.y,y:b.x,w:b.d,d:b.w})):
      layout===2?[{x:5,y:5,w:12,d:1.1},{x:-7,y:-4,w:1.2,d:9},{x:10,y:-7,w:2.1,d:8},
        {x:-12,y:10,w:6,d:2.4},{x:-2,y:16,w:2.5,d:2.5}]:district;
    const flow=new CrowdFlow(count,seed,blocks,true,true,!!weights);
    // Measured stride distances read from the promotion pose bank.
    flow.stride.set([0.836962878704071,0.997779369354248,0.7420809268951416,0.6329562664031982,0.27699944376945496,2.2076451778411865,0.8381873965263367,0.5817162990570068,3.1951169967651367,0.6690045595169067,0.500504195690155]);
    if(scenarios.size>=6)scenarios.delete(scenarios.keys().next().value);
    scenarios.set(id,{blocks,flow,falls:new Knockdowns(flow)});
  }
  const {flow:f,falls,blocks}=scenarios.get(id);
  f.reset(seed);falls.reset();
  if(weights)f.swarm.net.weights.set(weights);
  const {x,y}=f;
  const rnd=rngFor(seed^0x7098BC4F),dt=1/hz;
  let px=0,py=0,theta=rnd()*Math.PI*2,aim=theta,turn=1+2*rnd();
  let speed=[1.46,.85,2.25,.35,1.71][style];
  // In these trials the actual escape controller picks a route through
  // the crowd. It only has its disk scanner, without articulated attackers.
  // Vary the player's stride to discourage memorizing its closing speed.
  const escape=pilot?new Pursuit(seed^0x165feb1,blocks,50):null;
  if(escape)escape.flow=f;
  const stride=[1.55,.92,2.6,1.1,1.93][style];
  let openArc=0,wideArc=0,paths=0;
  const innerRing=new Uint8Array(12);
  let vx=0,vy=0;
  const a=x.slice(),b=y.slice(),prevX=x.slice(),prevY=y.slice(),active=new Uint8Array(count);
  const labels=new Int32Array(count),head=new Int32Array(52*52),next=new Int32Array(count);
  const approaching=new Float32Array(count),lateral=new Float32Array(count);
  const lanes=new Uint8Array(12),mark=new Uint8Array(12);
  const off=[-53,-52,-51,-1,0,1,51,52,53];
  let samples=0,inner=0,zone=0,unique=0,travel=0,spread=0,reach=0,probe=0;
  let left=0,right=0,near=0,peers=0,groups=0,stall=0,rough=0,early=0,bad=0;
  let cover=0,close=0,through=0,forms=0;
  const sectors=new Set();
  const arrived=new Uint8Array(count),radius2=2.25*2.25;
  let entries=0,cut=0,crowded=0,vertical=0,sideways=0,inside=0,blocksPassed=0,approaches=0;
  // A second curriculum rewards physically reaching an encounter and
  // getting around obstructions. It also charges for compression.
  const blocked=new Uint8Array(count),range0=new Float32Array(count);
  let lastX=px,lastY=py;
  const openTo=(x,y,px,py,r)=>{
    const dx=px-x,dy=py-y;
    for(const b of blocks){
      const w=b.w*.5+r,h=b.d*.5+r;
      if(Math.abs(x+.5*dx-b.x)>w+Math.abs(dx)*.5||Math.abs(y+.5*dy-b.y)>h+Math.abs(dy)*.5)continue;
      if(Math.abs((x-b.x)*dy-(y-b.y)*dx)<=w*Math.abs(dy)+h*Math.abs(dx))return false;
    }
    return true;
  };
  for(let step=1;step<=seconds*hz;step++){
    if(escape){
      const wish=escape.step(dt,{x:px,y:py,vx,vy},[]);
      vx=wish.vx*stride;vy=wish.vy*stride;
      speed=Math.max(.1,dist(vx,vy));paths+=dist(vx,vy)*dt;
    }else{
      // Random navigation and reactive flight. No chosen path or timing is
      // available to the policy. Common seeds keep mirroring comparisons fair.
      if((turn-=dt)<=0){
        aim+=(rnd()-.5)*(style===1?5.2:2.9);turn=1.3+3.6*rnd();
      }
      let hx=Math.cos(aim),hy=Math.sin(aim);
      if(style===4){
        for(let i=0;i<count;i++){
          const dx=px-x[i],dy=py-y[i],r=sq(dx,dy);
          if(r<25){const g=.61*(1-r*.04)/Math.max(.2,r);hx+=g*dx;hy+=g*dy}
        }
      }
      for(const o of blocks){
        const dx=px-Math.max(o.x-o.w/2,Math.min(o.x+o.w/2,px));
        const dy=py-Math.max(o.y-o.d/2,Math.min(o.y+o.d/2,py)),r=dist(dx,dy);
        if(r<2.5){const h=1.6*(2.5-r)/Math.max(.001,r);hx+=h*dx;hy+=h*dy}
      }
      const wanted=Math.atan2(hy,hx);
      theta+=dt*3.5*Math.atan2(Math.sin(wanted-theta),Math.cos(wanted-theta));
      vx=speed*Math.cos(theta);vy=speed*Math.sin(theta);
    }
    px+=dt*vx;py+=dt*vy;
    for(const o of blocks){
      const dx=px-o.x,dy=py-o.y,ex=o.w*.5+.47-Math.abs(dx),ey=o.d*.5+.47-Math.abs(dy);
      if(ex>0&&ey>0){if(ex<ey)px+=Math.sign(dx)*ex;else py+=Math.sign(dy)*ey}
    }
    f.step(dt,px,py);
    if(ingress&&step%(hz/5)===0){
      const sample=step%(hz*5)===0;
      for(let i=0;i<count;i++){
        if(f.floorHeight[i]>0)continue;
        const dx=x[i]-px,dy=y[i]-py,d2=sq(dx,dy);
        if(d2<radius2&&!arrived[i]&&openTo(x[i],y[i],px,py,.1)){
          arrived[i]=1;entries++;
          if(vx*dx+vy*dy>.3*Math.sqrt(d2)*speed&&f.speed[i]>.14)cut++;
        }
        if(d2<100){
          inside++;
          const v=f.contacts.compression[i];
          crowded+=Math.min(2,Math.max(0,(v-.019)*12));
          const d=Math.max(1,Math.sqrt(d2));
          if(d>2.5){
            vertical-=(dx*f.vx[i]+dy*f.vy[i])/d;
            sideways+=Math.abs(dx*f.vy[i]-dy*f.vx[i])/d;
          }
        }
        if(sample){
          if(blocked[i]){
            approaches++;
            if(dist(x[i]-lastX,y[i]-lastY)<range0[i]-.4&&openTo(x[i],y[i],lastX,lastY,f.radius[i]))blocksPassed++;
          }
          range0[i]=Math.sqrt(d2);
          blocked[i]=+(d2>36&&d2<1024&&!openTo(x[i],y[i],px,py,f.radius[i]));
        }
      }
      if(sample){lastX=px;lastY=py}
    }
    if(step%hz)continue;
    if(step<=hz){a.set(x);b.set(y);continue}
    samples++;head.fill(-1);lanes.fill(0);mark.fill(0);
    const lookX=px+3.6*vx,lookY=py+3.6*vy;
    if(escape)innerRing.fill(0);
    let port=0,star=0,fast=0,facing=0,open=0,block=0;
    for(let i=0;i<count;i++){
      const dx=px-a[i],dy=py-b[i],d=Math.max(.001,dist(dx,dy)),mx=x[i]-a[i],my=y[i]-b[i];
      const v=dist(mx,my),r=dist(px-x[i],py-y[i]),q=dist(lookX-x[i],lookY-y[i]);
      const advance=(dx*mx+dy*my)/d,across=(dx*my-dy*mx)/d;
      const future=(mx*(lookX-a[i])+my*(lookY-b[i]))/Math.max(.05,dist(lookX-a[i],lookY-b[i]));
      const hash=Math.floor(x[i]*.5+26)+52*Math.floor(y[i]*.5+26);
      labels[i]=hash;next[i]=head[hash];head[hash]=i;
      approaching[i]=advance;lateral[i]=across;
      if(v>1.85)bad++;
      if(d>4){
        zone++;
        // Reward intercept progress, discourage stalled queues and excessive
        // heading reversals, and preserve useful inward pressure.
        travel+=clip(advance);reach+=clip(future);
        stall+=+(v<.085);
        const change=dist(mx-a[i]+prevX[i],my-b[i]+prevY[i]);
        rough+=Math.max(0,change-.38);
        if(d<32&&v>.17){
          near++;facing++;
          if(advance>.055&&Math.abs(across)>.39*v){
            if(across>0){left++;port++}else{right++;star++}
            if(Math.abs(across)>.62*v&&advance>.15)fast++;
          }
        }
      }
      if(r<2.5){
        close++;
        if(!active[i]){active[i]=1;unique++}
      }
      if(r<5.5){
        if(escape&&r<3.6&&f.floorHeight[i]===0&&openTo(x[i],y[i],px,py,.1)){
          innerRing[Math.floor((Math.atan2(y[i]-py,x[i]-px)+Math.PI)*1.909859)%12]=1;
        }
        inner++;
        lanes[Math.floor((Math.atan2(y[i]-py,x[i]-px)+Math.PI)*1.909859)%12]=1;
      }
      if(q<4.3){
        probe+=1-q/5;
        mark[Math.floor((Math.atan2(y[i]-lookY,x[i]-lookX)+Math.PI)*1.909859)%12]=1;
      }
      if(r<11&&r>3.3){
        const goal=((x[i]-px)*vx+(y[i]-py)*vy)/Math.max(.05,speed*r);
        if(goal>.55)open++;
        if(goal<-.55)block++;
      }
      prevX[i]=a[i];prevY[i]=b[i];a[i]=x[i];b[i]=y[i];
    }
    for(let i=0;i<count;i++){
      if(approaching[i]<.055)continue;
      for(const k of off)for(let j=head[labels[i]+k];j>=0;j=next[j]){
        if(j<=i||sq(x[i]-x[j],y[i]-y[j])>3.6)continue;
        peers++;
        if(approaching[j]>.055&&lateral[i]*lateral[j]>.055){
          const prod=approaching[i]*approaching[j]+lateral[i]*lateral[j];
          if(prod>0&&Math.abs(lateral[i]*approaching[j]-lateral[j]*approaching[i])<.56*prod)groups++;
        }
      }
    }
    let around=0,front=0;
    for(let k=0;k<12;k++){around+=lanes[k];front+=mark[k]}
    if(escape){
      // Score the largest continuous opening and total sector access at
      // arm's approach. No reward specifies a side, role, or destination.
      let run=0,gap=0;
      for(let k=0;k<24;k++){
        run=innerRing[k%12]?0:run+1;
        if(run>gap)gap=run;
        if(k<12)openArc+=innerRing[k]/12;
      }
      wideArc+=1-Math.min(1,gap/12);
    }
    cover+=around/12;early+=front/12;
    through+=unit((open+.4)/(block+4));
    spread+=Math.min(1,Math.min(port,star)/Math.max(1,.15*facing));
    forms+=unit(fast/Math.max(1,.125*facing));
    sectors.add([Math.floor(around/3),Math.floor(front/3),Math.floor(port*5/Math.max(1,facing)),Math.floor(star*5/Math.max(1,facing))].join(':'));
  }
  if(!Number.isFinite(travel+reach+rough)||!x.every(Number.isFinite)||!y.every(Number.isFinite))throw Error('Nonfinite rollout');
  const den=Math.max(1,zone),u=1/samples;
  return {
    coverage:cover*u,intercept:early*u,cutoff:through*u,close:unit(close*u/4),unique:unit(unique/9),
    flanks:spread*u,split:forms*u,groups:groups/Math.max(1,peers),novel:sectors.size*u,
    radial:travel/den,future:reach/den,stall:stall/den,rough:rough/den,falls:falls.total/count,
    ahead:unit(probe*u/5),bad:bad/den,inner:inner*u,
    ...(pilot?{sectors:openArc*u,seal:wideArc*u,escape:paths/seconds}:{}),
    ...(ingress?{arrivals:entries/seconds,interventions:cut/seconds,pass:blocksPassed/Math.max(10,approaches),
      push:crowded/Math.max(1,inside),advance:vertical/Math.max(1,inside),sweep:sideways/Math.max(1,inside)}:{}),
  };
}
export function score(r){
  const encounter=r.arrivals===undefined?0:
    .55*r.arrivals+.44*r.interventions+1.4*r.pass+2.1*r.advance-1.05*r.push+1.1*Math.min(.19,r.sweep);
  const trap=r.seal===undefined?0:3.8*r.sectors+3.45*r.seal+.7*r.interventions+
    .64*r.arrivals-1.58*r.push+2.4*r.groups+.8*r.pass-.75*r.escape;
  return trap+encounter+3.3*r.coverage+1.65*r.intercept+.83*r.cutoff+1.02*r.close+1.02*r.unique+
    1.17*r.flanks+.61*r.split+2.15*Math.min(.23,r.groups)+.26*r.novel+
    3.8*r.radial+3.75*r.future-1.44*r.stall-1.4*r.rough-1.25*r.falls+.88*r.ahead-5*r.bad;
}
