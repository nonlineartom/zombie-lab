// Train on measured movement, not the prescribed phase or oscillator
// output. Compare the same walkers with and without phase transmission.
import assert from 'node:assert/strict';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district,waveHalf} from '../src/district.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {rallyWeights as rally} from '../src/rallyWeights.ts';
import {pulseSize} from '../src/packPulse.ts';
import {personas} from '../src/persona.ts';

export const initial=Array(pulseSize).fill(0);
initial[20]=.52;initial[40]=.18;
export const routes=['run','cross','stop','turn','reverse','loop'];
export function path(t,pose,way){
  switch(pose){
    case 'run':return [way*(t-5)*1.07,1.45*Math.sin(.9*t)];
    case 'cross':return [way*3.8*Math.sin(.42*t),1.6+3.65*Math.sin(t*.35)];
    case 'stop':return [way*(t<4?t-4:t<7?0:7-t),1.7*Math.sin(.89*t)];
    case 'turn':return [way*3.8*Math.sin(.56*t),3*(1-Math.cos(t*.56))];
    case 'reverse':return [way*(t<4?t*1.2:t<6?4.8:4.8-(t-6)*1.5),Math.sin(t)];
    case 'loop':return [way*4*Math.sin(.81*t),3*Math.cos(t*.81)];
    default:throw Error('Unknown crowd route');
  }
}
const clip=x=>Math.min(1,Math.max(-1,x));
export function flow({n,seed,mix,weights,shuffle=0},mode){
  const config={steering,rally,pulse:weights,rhythm:mode!=='rally',quiet:mode==='quiet',mix,shuffle};
  const f=new CrowdFlow(n,seed,district,true,true,true,true,n>2000?waveHalf:50,undefined,config,23);
  const m=f.hunt;
  if(mode==='free')m.pulse.coupling=0;
  if(mode==='wide')m.pulse.local=0;
  if(mode==='scramble'){
    // Offline causal control. Keep the real local sender's weight and
    // call intensity, but substitute a different walker's phase.
    const shift=Math.floor(n*.44721),send=m.pulse.peer.bind(m.pulse);
    m.pulse.peer=(i,j,w,call)=>{
      const k=(j+shift)%n;
      send(i,i===k?(k+1)%n:k,w,call);
    };
  }
  const neighbour=new Int32Array(n).fill(-1),best=new Float32Array(n);
  const begin=m.begin.bind(m),peer=m.peer.bind(m);
  m.begin=i=>{begin(i);best[i]=0;neighbour[i]=-1};
  m.peer=(i,j,w)=>{
    peer(i,j,w);
    if(w>best[i]){best[i]=w;neighbour[i]=j}
  };
  return {f,neighbour};
}
export function run(scene,mode,record=false,capture){
  const {n,seconds,pose,way}=scene;
  const {f,neighbour}=flow(scene,mode),m=f.hunt,g=f.swarm.flock;
  capture?.({f,px:path(0,pose,way)[0],py:path(0,pose,way)[1]});
  const start=record?[f.x.slice(),f.y.slice(),f.rig.slice(),m.roles.slice()]:undefined;
  const x=f.x.slice(),y=f.y.slice(),clock=new Float32Array(4*n);
  const rising=new Uint8Array(n),slowing=new Uint8Array(n),delta=new Float32Array(n);
  const arrived=new Uint8Array(n),hold=new Uint8Array(n);
  let triggered=0,samples=0,edges=0,common=0,expected=0,down=0,base=0,cov=0,rise=0,drop=0,cycle=0;
  let travel=0,progress=0,pressure=0,steps=0,active=0,far=0,peak=0,sync=0;
  const roles=personas.map(()=>({n:0,speed:0,rise:0,advance:0}));
  for(let tick=0;tick<seconds*30;tick++){
    const [px,py]=path(tick/30,pose,way);
    f.step(1/30,px,py);
    if(tick%6!==5)continue;
    const frame=(tick-5)/6,offset=(frame%4)*n;
    let elevated=0;
    for(let i=0;i<n;i++){
      const dx=px-x[i],dy=py-y[i],r=Math.max(.01,Math.hypot(dx,dy));
      const vx=(f.x[i]-x[i])*5,vy=(f.y[i]-y[i])*5;
      x[i]=f.x[i];y[i]=f.y[i];
      const speed=Math.hypot(vx,vy),advance=(vx*dx+vy*dy)/r;
      const change=speed-clock[offset+i];
      clock[offset+i]=speed;
      if(frame<5)continue;
      active+=+(f.floorHeight[i]===0);pressure+=g.pressure[i];
      if(r<6)arrived[i]=1;
      const a=roles[m.roles[i]];
      a.n++;a.advance+=advance;a.speed+=speed;
      delta[i]=clip(change*2);
      // A real surge needs forward motion and a gain in ground speed.
      const burst=+(change>.20&&speed>.48&&advance>.27);
      rising[i]=burst;slowing[i]=+(change<-.20&&speed<.54);
      a.rise+=burst;elevated+=burst;rise+=burst;drop+=slowing[i];
      if(slowing[i])hold[i]=12;
      if(hold[i]){
        if(burst){cycle++;hold[i]=0}else hold[i]--;
      }
      samples++;travel+=speed;progress+=advance;far+=+(speed>1.58);peak=Math.max(peak,speed);
    }
    capture?.({f,px,py,rising,slowing,neighbour,frame});
    if(frame<5)continue;
    let count=0,ax=0,ay=0,bx=0,by=0,u=0,v=0,uv=0;
    for(let i=0;i<n;i++){
      const j=neighbour[i];
      if(j<0)continue;
      count++;ax+=rising[i];ay+=rising[j];bx+=slowing[i];by+=slowing[j];
      common+=rising[i]*rising[j];down+=slowing[i]*slowing[j];
      u+=delta[i];v+=delta[j];uv+=delta[i]*delta[j];
    }
    // Matched null for this frame: independently permute the endpoints
    // of all directed nearest-neighbour pairs. An arena-wide rush on a
    // single clock contributes no local excess.
    if(count){
      triggered+=ax;expected+=ax*ay/count;base+=bx*by/count;cov+=uv-u*v/count;
      edges+=count;
    }
    sync+=(elevated/n)**2;steps++;
  }
  assert.ok(edges>0&&x.every(Number.isFinite)&&y.every(Number.isFinite));
  for(const a of roles){
    assert.ok(a.n>0);
    a.speed/=a.n;a.advance/=a.n;a.rise/=a.n;
  }
  const stats={speed:travel/samples,progress:progress/samples,pressure:pressure/samples,
    active:active/samples,fastMargin:roles[1].speed-(roles[0].speed+roles[2].speed+roles[3].speed)/3,
    surge:rise/samples,lull:drop/samples,cycles:cycle/n,paired:common/edges,chance:expected/edges,
    excess:(common-expected)/edges,brakes:(down-base)/edges,coMotion:cov/edges,
    spread:Math.sqrt(Math.max(0,sync/steps-(rise/samples)**2)),rolesLinked:edges/samples,
    withinSix:arrived.reduce((s,v)=>s+v,0)/n,highSpeed:far/samples,peak};
  if(record)Object.assign(stats,{conditional:common/Math.max(1,triggered),
    nullConditional:expected/Math.max(1,triggered),local:(common-expected)/Math.max(1,triggered)});
  assert.ok(Object.values(stats).every(Number.isFinite));
  return {stats,roles,...(record?{start,x,y}:{})};
}
