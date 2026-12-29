import {Hunt, type HuntConfig} from './hunt.ts';
import {SwarmFlock, type FlockBodies} from './swarmFlock.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {Rect} from './crowdFlow.ts';

// The articulated pool uses the same local graph as the district walkers.
// Only route preference and requested pace are exposed to locomotion.
export class PhysicalHunt extends Hunt {
  readonly flock:SwarmFlock;
  private readonly bodies:FlockBodies;
  constructor(n:number,config:HuntConfig,blocks:readonly Rect[],half:number) {
    super(n,config);
    this.flock=new SwarmFlock(n,0,blocks,half);
    const f=()=>new Float32Array(n);
    this.bodies={x:f(),y:f(),vx:f(),vy:f(),radius:f(),floorHeight:f(),yaw:f(),hunt:this};
  }
  override reset(seed:number){
    this.flock.reset(seed);
    super.reset(seed);
  }
  override replace(i:number,id:number){
    this.flock.adopt(i);
    super.replace(i,id);
  }
  sense(actors:Actor[],sims:Sim[],traits:Traits[],p:Motion){
    const b=this.bodies;
    for(let i=0;i<actors.length;i++){
      const a=actors[i],s=sims[i],r=s.pelvisR();
      b.x[i]=a.x;b.y[i]=a.y;b.vx[i]=a.vx;b.vy[i]=a.vy;
      b.yaw[i]=Math.atan2(r[3],r[0]);
      b.radius[i]=a.id==='bloated_giant'?.645:a.crawler?.48:.34;
      b.floorHeight[i]=+((!a.up&&!a.crawler)||s.out>0);
    }
    this.flock.update(.2,p.x,p.y,b);
    for(let i=0;i<actors.length;i++){
      if(b.floorHeight[i]>0)this.rest(i);
      else this.decide(i,b,this.flock,traits[i].ranges.speed![1]);
    }
  }
  pace(i:number,usual:number,limit:number) {
    if(this.bodies.floorHeight[i]>0)return usual;
    const top=.78*limit+.22*usual;
    return top*(.12+.88*this.effort[i]);
  }
}
