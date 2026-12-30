import { SwarmNet } from './swarmNet.ts';
import { swarmWeights } from './swarmWeights.ts';
import { SwarmRoutes } from './swarmRoutes.ts';
import { SwarmFlock } from './swarmFlock.ts';
import type { CrowdFlow, Rect } from './crowdFlow.ts';

const unit=(v:number)=>Math.max(0,Math.min(1,v));
const signed=(v:number)=>Math.max(-1,Math.min(1,v));

// Distributed policy. The only place the player enters is the sensory
// update. Routing receives recalled locations, never unobserved movement.
// Steering is an intent for the existing gait and contact model.
export class Swarm {
  readonly net=new SwarmNet(swarmWeights);
  readonly flock:SwarmFlock;
  readonly routes:SwarmRoutes;
  readonly flank:Float32Array;
  readonly lead:Float32Array;
  readonly pace:Float32Array;
  readonly dx:Float32Array;
  readonly dy:Float32Array;
  readonly visible:Uint8Array;
  readonly goalX:Float32Array;
  readonly goalY:Float32Array;
  private readonly lateral:Float32Array;
  private readonly instinct:Float32Array;
  private readonly familiar:Uint8Array;
  private fraction=0;
  private cursor=0;
  private first=true;
  private readonly limit:number;
  constructor(n:number,seed:number,blocks:readonly Rect[],half=50){
    this.limit=half-1.3;
    this.flock=new SwarmFlock(n,seed,blocks,half);
    this.routes=new SwarmRoutes(blocks,half);
    const floats=()=>new Float32Array(n);
    this.flank=floats();this.lead=floats();this.dx=floats();this.dy=floats();
    this.goalX=floats();this.goalY=floats();this.lateral=floats();
    this.pace=floats();this.instinct=floats();this.familiar=new Uint8Array(n);
    this.visible=new Uint8Array(n);
  }
  reset(seed:number,flow:CrowdFlow){
    this.routes.reset();this.flock.reset(seed);this.first=true;this.cursor=this.fraction=0;
    let state=(seed^0x1f012c38)>>>0;
    for(let i=0;i<flow.count;i++){
      const v=(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
      this.instinct[i]=v*2-1;
      // A starting orientation supplies no privileged target bearing.
      flow.yaw[i]=this.instinct[i]*Math.PI;
      this.adopt(i);
    }
  }
  adopt(i:number){
    this.flock.adopt(i);
    this.flank[i]=this.lead[i]=this.lateral[i]=0;
    this.goalX[i]=this.goalY[i]=this.dx[i]=this.dy[i]=0;
    this.pace[i]=1;this.familiar[i]=this.visible[i]=0;
  }
  update(dt:number,px:number,py:number,flow:CrowdFlow,pace:readonly number[]){
    const {flock:f,routes:r}=this;
    flow.attention?.advance(dt);
    f.update(dt,px,py,flow);
    flow.waves?.hearing.update(dt,flow,f);
    // The route graph depends on scene geometry and local traffic only.
    r.update(dt,px,py,flow.x,flow.y,flow.floorHeight);
    // Following the initial scan, run in step with each new sensory batch.
    if(this.first){this.first=false;return}
    const budget=this.fraction+flow.count*Math.min(1,dt/.20);
    const n=Math.floor(budget+1e-9);
    this.fraction=budget-n;
    for(let j=0;j<n;j++){
      const i=this.cursor++;
      if(this.cursor===flow.count)this.cursor=0;
      if(flow.floorHeight[i]>.01||flow.mobility[i]<=0){this.familiar[i]=0;flow.wild?.adopt(i);flow.hunt?.rest(i);flow.attention?.clear(i);continue}
      this.choose(i,flow,pace[flow.rig[i]]);
    }
  }
  snapshot(a:CrowdFlow){
    const labels=new Uint8Array(a.count);
    for(let i=0;i<a.count;i++)labels[i]=a.floorHeight[i]>0?3:this.flock.seen[i]?2:this.flock.confidence[i]>0?1:0;
    return labels;
  }
  private choose(i:number,a:CrowdFlow,speed:number){
    const {flock:f,routes:r,net}=this;
    const ax=a.x[i],ay=a.y[i],attention=a.attention;
    // An alternate focus belongs only to this steering decision. It can
    // never be relayed by SwarmFlock as a sighting or a target velocity.
    const divert=attention?.decide(i,f,speed)?attention:undefined;
    const confidence=divert?divert.confidence[i]:f.confidence[i];
    let gx=divert?divert.goalX[i]:f.goalX[i],gy=divert?divert.goalY[i]:f.goalY[i];
    const waves=a.waves;
    if(waves&&divert)waves.sound[i]=confidence;
    else if(waves){
      const heard=waves.sound[i]=confidence>0?0:waves.hearing.find(ax,ay);
      if(heard>0){
        const listen=Math.min(.94,heard*1.9)*(.62+.38*waves.drive[i]);
        gx+=listen*(waves.hearing.x-gx);gy+=listen*(waves.hearing.y-gy);
      }
    }
    // Newly sampled actors may still be waiting for their first look.
    if(!confidence&&f.searchX[i]===0&&f.searchY[i]===0)return;
    const x=gx-ax,y=gy-ay,range=Math.max(.01,Math.sqrt(x*x+y*y));
    const dx=x/range,dy=y/range,tx=divert?0:f.trackX[i],ty=divert?0:f.trackY[i];
    const b=net.obs;
    // Use the same network on both sides of an approach. Neighbours
    // influence handedness, but individual variation breaks a deadlock.
    const bias=f.bias[i]+.32*this.instinct[i],sign=bias<0?-1:1;
    b[0]=1;
    b[1]=signed(range/12-1);b[2]=confidence*2-1;b[3]=divert?-1:f.seen[i]*2-1;
    b[4]=signed((tx*dx+ty*dy)*.38);b[5]=signed((ty*dx-tx*dy)*.38)*sign;
    b[6]=f.density[i]*2-1;b[7]=f.pressure[i]*2-1;
    b[8]=f.alignX[i]*dx+f.alignY[i]*dy;b[9]=(f.alignY[i]*dx-f.alignX[i]*dy)*sign;
    b[10]=f.avoidX[i]*dx+f.avoidY[i]*dy;b[11]=(f.avoidY[i]*dx-f.avoidX[i]*dy)*sign;
    b[12]=Math.min(1,Math.abs(bias))*2-1;b[13]=signed((speed-.65)*2);
    b[14]=signed((a.vx[i]*dx+a.vy[i]*dy)/speed);
    b[15]=this.flank[i]*sign;b[16]=this.lead[i]*2-1;
    b[17]=this.lateral[i]*sign;
    waves?.sense(i,f,b,range);
    const action=net.run(),k=this.familiar[i]?.36:1;
    const flank=this.flank[i]+=k*(action[0]*sign-this.flank[i]);
    const lead=this.lead[i]+=k*(.5+.5*action[1]-this.lead[i]);
    const lateral=this.lateral[i]+=k*(action[2]*sign-this.lateral[i]);
    const belief=unit(confidence*2.4),room=unit((range-2.1)*.26);
    // A low-confidence sighting is a search cue. The sensor's age survives
    // every relay. Forecasting uses that age and measured velocity only.
    const age=belief*Math.min(1.8,f.age[i]);
    const x0=Math.max(-this.limit,Math.min(this.limit,gx+tx*age));
    const y0=Math.max(-this.limit,Math.min(this.limit,gy+ty*age));
    r.guide(ax,ay,a.radius[i]+.05,flank*belief,lead*belief,x0,y0,tx,ty);
    this.visible[i]=+r.visible;
    this.goalX[i]=r.goalX;this.goalY[i]=r.goalY;
    const free=unit((r.clearance-a.radius[i]-.05)*.83)*(r.visible?1:.33);
    const social=(.82+.72*action[3])*(.44+.56*free)*(.38+.62*room);
    const slip=lateral*room*free*.92;
    let ux=r.dx-r.dy*slip+social*f.socialX[i];
    let uy=r.dy+r.dx*slip+social*f.socialY[i];
    if(waves){
      // A wall turn takes priority over the companions' open-space pull.
      ux+=free*(waves.bond*f.cohereX[i]+waves.alignment*f.alignX[i]);
      uy+=free*(waves.bond*f.cohereY[i]+waves.alignment*f.alignY[i]);
    }
    if(a.wild){
      a.wild.sense(i,a,f,b,ux,uy,free,room);
      ux=a.wild.dx;uy=a.wild.dy;
    }
    if(a.hunt){
      const mind=a.hunt;
      mind.decide(i,a,f,Math.min(1.45,speed*1.68),divert);
      if(waves)mind.rally?.run(i,mind,f,waves,speed);
      // At a visible goal, interpolate towards the pack's approach.
      // At blind corners stay with the route graph and follow old news.
      const theta=mind.angle[i],c=Math.cos(theta),s=Math.sin(theta);
      const authority=free*belief*.87;
      ux+=authority*(dx*c-dy*s+.33*f.avoidX[i]-ux);
      uy+=authority*(dy*c+dx*s+.33*f.avoidY[i]-uy);
    }
    const norm=1/Math.max(.01,Math.sqrt(ux*ux+uy*uy));
    ux*=norm;uy*=norm;
    // Damp rapid changes of mind in open space. Keep a clear wall turn.
    const blend=this.familiar[i]&&r.visible?.58:1;
    this.dx[i]+=blend*(ux-this.dx[i]);this.dy[i]+=blend*(uy-this.dy[i]);
    this.pace[i]+=k*(1+room*(.27*action[4]-.13-.21*(1-belief))-this.pace[i]);
    if(a.hunt){
      const multiplier=.53+.77*a.hunt.effort[i];
      this.pace[i]*=1+belief*(multiplier-1)*k;
    }
    this.familiar[i]=1;
  }
}
