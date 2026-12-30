import {RushWindow} from './rushWindow.ts';
import {windowChoice} from './windowNet.ts';
import {SurgeGate} from './surgeGate.ts';
import {PackTraffic} from './packTraffic.ts';
import {Search} from './search.ts';
import {Trail} from './trail.ts';
import {EscapeNet} from './escapeNet.ts';
import {Pincer} from './pincer.ts';
import {Stride} from './stride.ts';
import {ApproachNet,ApproachSensors} from './approach.ts';
import {HX,HY} from './arena.ts';
import {Hunt, type HuntConfig} from './hunt.ts';
import {SwarmFlock, type FlockBodies} from './swarmFlock.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {Rect} from './crowdFlow.ts';

// The articulated pool uses the same local graph as the district walkers.
// Only route preference and requested pace are exposed to locomotion.
const unit=(v:number)=>Math.max(0,Math.min(1,v));

export class PhysicalHunt extends Hunt {
  readonly pincer?:Pincer;
  readonly surge?:SurgeGate;
  private readonly search?:Search;
  readonly stride?:Stride;
  readonly traffic?:PackTraffic;
  readonly trail?:Trail;
  readonly aim?:Float32Array;
  private readonly escape?:EscapeNet;
  readonly risk:Float32Array;
  private readonly sensors:ApproachSensors;
  private readonly forecast?:ApproachNet;
  readonly flock:SwarmFlock;
  private readonly bodies:FlockBodies;
  neighbours?:FlockBodies;
  constructor(n:number,config:HuntConfig,blocks:readonly Rect[],half:number) {
    super(n,config);
    if(config.surgeGate){
      if(!config.pulse||!config.traffic||!config.approach)throw Error('Surges need timing, traffic and approach forecasts');
      this.surge=new SurgeGate(n,config.surgeGate);
      if(config.rushPolicy){
        this.surge.window=new RushWindow(n,blocks,half||HX,half||HY,windowChoice(config.rushPolicy));
      }
    }
    this.flock=new SwarmFlock(n,0,blocks,half||50);
    if(config.search||config.sight)this.search=new Search(n,blocks,half,config.search);
    this.risk=new Float32Array(n);
    this.sensors=new ApproachSensors(blocks,half||HX,half||HY);
    if(config.trail){
      if(!config.approach)throw Error('Escape forecast needs approach sensors');
      this.escape=new EscapeNet(config.trail);
      this.trail=new Trail(n);
      this.aim=new Float32Array(3*n);
    }
    if(config.pincer&&config.flankers!==0){
      if(!config.approach)throw Error('Pack gates need the approach forecast');
      this.pincer=new Pincer(n,config.pincer,config.flankers);
    }
    if(config.stride){
      if(!config.approach)throw Error('Stride controller needs the approach forecast');
      this.stride=new Stride(n,config.stride);
    }
    if(config.traffic){
      if(!config.approach)throw Error('Traffic decisions need the approach forecast');
      this.traffic=new PackTraffic(n,blocks,half||HX,half||HY,config.traffic);
    }
    if(config.approach)this.forecast=new ApproachNet(config.approach);
    const f=()=>new Float32Array(n);
    this.bodies={x:f(),y:f(),vx:f(),vy:f(),radius:f(),floorHeight:f(),yaw:f(),hunt:this};
  }
  override reset(seed:number){
    this.flock.reset(seed);
    this.traffic?.reset();this.surge?.reset();
    super.reset(seed);
  }
  override replace(i:number,id:number,a?:Actor,yaw=0){
    this.search?.clear(i,a,yaw);
    this.traffic?.clear(i);this.surge?.clear(i);this.surge?.window?.clear(i);
    this.aim?.fill(0,3*i,3*i+3);
    this.pincer?.clear(i);
    this.trail?.clear(i);this.stride?.clear(i);this.flock.adopt(i);this.risk[i]=0;
    super.replace(i,id);
  }
  observation(i:number){
    return this.config.sight?this.search?.target(i):undefined;
  }
  observations(){
    return this.config.sight?this.search?.snapshot():undefined;
  }
  guard(actors:Actor[],sims:Sim[],p:Motion,elapsed:number){
    if(!this.config.sight||!this.search)return;
    for(let i=0;i<actors.length;i++){
      const r=sims[i].pelvisR();
      this.search.guard(i,actors[i],Math.atan2(r[3],r[0]),this.flock,p,elapsed);
    }
  }
  sense(actors:Actor[],sims:Sim[],traits:Traits[],p:Motion){
    if(this.surge)this.surge.enabled=false;
    const b=this.bodies;
    this.aim?.fill(0);
    for(let i=0;i<actors.length;i++){
      const a=actors[i],s=sims[i],r=s.pelvisR();
      b.x[i]=a.x;b.y[i]=a.y;b.vx[i]=a.vx;b.vy[i]=a.vy;
      b.yaw[i]=Math.atan2(r[3],r[0]);
      b.radius[i]=a.id==='bloated_giant'?.645:a.crawler?.48:.34;
      b.floorHeight[i]=+((!a.up&&!a.crawler)||s.out>0);
    }
    if(this.neighbours)this.flock.exchange(b,this.neighbours);
    this.flock.update(.2,p.x,p.y,b);
    for(let i=0;i<actors.length;i++){
      if(this.config.sight)this.search?.sample(i,actors[i],b.yaw[i],this.flock);
      this.pincer?.clear(i);
      if(b.floorHeight[i]>0){this.rest(i);this.trail?.clear(i);this.stride?.clear(i);this.risk[i]=0;continue}
      this.decide(i,b,this.flock,traits[i].ranges.speed![1]);
      if(!this.forecast||actors[i].crawler)continue;
      const x=this.sensors.read(i,actors,sims[i],traits[i],p,this);
      const y=this.forecast.predict(x);
      this.risk[i]=y[0];
      this.stride?.sense(i,sims[i],x,this);
      // Only a visible crossing permits a cut-off. Commit further ahead
      // on an open approach, then return aim to the real player for contact.
      if(!this.flock.seen[i]){this.trail?.clear(i);continue}
      const r=Math.hypot(actors[i].x-p.x,actors[i].y-p.y);
      const role=this.roles[i],long=(role===3?1:role===1?.28:0)*unit((r-1.2)/2);
      const forward=y[1]+long*(y[3]-y[1]),side=y[2]+long*(y[4]-y[2]);
      let bearing=Math.atan2(side,Math.max(.55*r,r+forward));
      if(role===3&&this.trail&&this.escape){
        const view=this.trail.read(i,p,this.sensors.ux,this.sensors.uy,x);
        if(view){
          bearing=this.escape.bearing(view,r);
          if(r>1.86){
            const {ux:u,uy:v}=this.sensors,{forward:f,lateral:l,seconds}=this.escape;
            this.aim![3*i]=p.x+f*u-l*v;
            this.aim![3*i+1]=p.y+f*v+l*u;
            this.aim![3*i+2]=seconds;
          }
        }
      }
      const lead=role===3?.93:role===1?.58:role===0?.22:0;
      this.angle[i]=(1-.34*lead)*this.angle[i]+lead*unit((r-.91)*1.4)*bearing;
      this.pincer?.sense(i,x,this,r);
    }
    this.traffic?.update(this,actors,sims,traits,p);
    if(this.pulse)this.surge?.update(this,actors,sims,traits,p);
  }
  pace(i:number,usual:number,limit:number) {
    if(this.bodies.floorHeight[i]>0)return usual;
    const top=.78*limit+.22*usual;
    const desire=top*(.12+.88*this.effort[i]);
    if(!this.forecast)return desire;
    // Relinquish the faster request if this stance seldom lasts another
    // second. Never withhold the original recovery controller after a fall.
    const danger=unit((this.risk[i]-.055)*3.8);
    let chase=this.roles[i]===1?Math.min(limit,desire*1.19):desire;
    if(this.stride)chase=Math.min(limit,chase*(1+.52*this.stride.drive[i]));
    if(this.pincer)chase=Math.min(limit,chase*(1+.34*this.pincer.drive[i]));
    const pace=chase+danger*(Math.min(chase,usual*.68)-chase);
    const base=this.traffic?pace*this.traffic.throttle[i]:pace;
    return this.surge?.pace(i,base)??base;
  }
}
