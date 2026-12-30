import {ApproachSensors,visible} from './approach.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {Rect} from './crowdFlow.ts';

export const ownWidth=44,peerWidth=10,peerCount=4;
export const trafficInputs=ownWidth+peerWidth*peerCount;
export const duration=4; // four graph observations at 5 Hz
// Unchanged pursuit, brake, push, two sidesteps and two braking turns.
// None of these actions can command motor torque or change collision rules.
export const routes=[[1,0],[.63,0],[1.22,0],[.97,-.33],[.97,.33],[.68,-.38],[.68,.38]] as const;
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const signed=(x:number)=>Math.min(1,Math.max(-1,x));

// Keep the four most imminent encounters, including those behind us.
// A narrow wall hides a body even if it is about to pass the doorway.
export class TrafficSense{
  private readonly blocks:readonly Rect[];
  private readonly sensors:ApproachSensors;
  private readonly score=new Float32Array(peerCount);
  private readonly order=new Int32Array(peerCount);
  readonly x=new Float32Array(trafficInputs);
  u=0;v=0;
  constructor(blocks:readonly Rect[],width:number,height:number){
    this.sensors=new ApproachSensors(blocks,width,height);this.blocks=blocks;
  }
  read(i:number,a:Actor[],sims:Sim[],t:Traits,p:Motion,m:PhysicalHunt,pace:number){
    const z=a[i],s=sims[i],x=this.x;
    const o=this.sensors.read(i,a,s,t,p,m);
    x.set(o.subarray(0,32));
    const u=this.u=this.sensors.ux,v=this.v=this.sensors.uy;
    x[32]=m.risk[i];x[33]=m.stride?.drive[i]??0;
    x[34]=pace/Math.max(.1,t.ranges.speed![1]);x[35]=m.heard[i];
    x[36]=signed(Math.log(s.totalMass/70));x[37]=signed(1.55*(s.standingHead-1.65));
    x[38]=m.flock.density[i];x[39]=signed(s.groundZ*3);
    for(let j=0;j<4;j++)x[40+j]=+(m.roles[i]===j);
    const {score,order}=this;
    score.fill(Infinity);order.fill(-1);
    for(let j=0;j<a.length;j++){
      if(i===j||!visible(z,a[j],this.blocks))continue;
      const b=a[j],dx=b.x-z.x,dy=b.y-z.y,vx=b.vx-z.vx,vy=b.vy-z.vy;
      const t=.65*clamp(-(dx*vx+dy*vy)/(.65*(vx*vx+vy*vy)+.0001));
      const r=(dx+t*vx)**2+(dy+t*vy)**2+.19*(dx*dx+dy*dy);
      if(r>=score[peerCount-1])continue;
      let k=peerCount-1;
      while(k>0&&r<score[k-1]){score[k]=score[k-1];order[k]=order[k-1];k--}
      score[k]=r;order[k]=j;
    }
    let k=ownWidth;
    for(const j of order){
      if(j<0)break;
      const b=a[j],body=sims[j],dx=b.x-z.x,dy=b.y-z.y,vx=b.vx-z.vx,vy=b.vy-z.vy;
      const dist=Math.max(.01,Math.hypot(dx,dy));
      x[k++]=1;x[k++]=(dx*u+dy*v)/3;x[k++]=(dy*u-dx*v)/3;
      x[k++]=signed((vx*u+vy*v)*.5);x[k++]=signed((vy*u-vx*v)*.5);
      x[k++]=signed(Math.log(body.totalMass/s.totalMass));
      x[k++]=b.crawler?0:b.up?1:-1;
      x[k++]=signed(1.5*(body.standingHead-1.6));
      x[k++]=signed((dx*vx+dy*vy)*.5/dist);
      x[k++]=signed(1.35-dist);
    }
    x.fill(0,k);
    return x;
  }
}

// The effect is withdrawn before engagement, during a fall or on swap.
// A follower with no fresh sighting gets no hidden distance measurement.
export function extent(i:number,a:Actor,s:Sim,p:Motion,m:PhysicalHunt){
  if(!a.up||a.crawler||a.touching||s.out>0)return 0;
  return m.flock.seen[i]?clamp((Math.hypot(a.x-p.x,a.y-p.y)-1.86)/1.14):1;
}
export function adjust(m:PhysicalHunt,i:number,route:number,amount:number){
  m.angle[i]+=amount*routes[route][1];
  return 1+amount*(routes[route][0]-1);
}
