// Retarget the district's local decisions to the articulated rigs. The high
// platform has a single, visible goal. There is no ground route onto its top.
// This layer changes only the bearing and speed seen by the walking network.
import { SwarmFlock, type FlockBodies } from './swarmFlock.ts';
import { SwarmWaves } from './swarmWaves.ts';
import { WildCrowd, type Strain } from './wildCrowd.ts';
import type { Actor, Motion } from './hordeWorld.ts';
import type { Sim } from './sim.ts';
import { RADII } from './crowdFlow.ts';

// Additional standard-sized rigs, keeping only one teenager in the trial.
export const extraRigs=[0,1,2,3,6,9,0,1,2,3,6,9];
// A second shuffled roster has five crawlers, two giants and the same single
// teenager. They retain their original policies and muscle limits.
export const mixedRigs=[4,1,2,10,3,4,6,4,7,0,4,9];
export const bigRigs=[...mixedRigs,...extraRigs,...mixedRigs];
export function siegeCast<T extends {cast:unknown[]}>(assets:T,rigs:number,mixed=false){
  if(rigs!==23&&rigs!==47)return assets;
  const additions=rigs===47?bigRigs:mixed?mixedRigs:extraRigs;
  return {...assets,cast:[...assets.cast,...additions.map(k=>assets.cast[k])]} as T;
}

const sat=(x:number)=>Math.max(0,Math.min(1,x));
const signed=(x:number)=>Math.max(-1,Math.min(1,x));
export type Intent={x:number;y:number;speed:number};
export class PackIntent {
  readonly count:number;
  readonly flock:SwarmFlock;
  readonly waves:SwarmWaves;
  readonly wild?:WildCrowd;
  readonly contacts:{compression:Float32Array};
  private bodies:FlockBodies;
  private theta:Float64Array;
  private pace:Float64Array;
  private obs=new Float32Array(18);
  private samples=0;
  private turns=0;
  private efforts=0;
  constructor(indices:number[],strain?:Strain){
    const n=this.count=indices.length,f=()=>new Float32Array(n);
    this.flock=new SwarmFlock(n,0);
    this.waves=new SwarmWaves(n);
    this.wild=strain?new WildCrowd(n,strain):undefined;
    this.bodies={x:f(),y:f(),vx:f(),vy:f(),floorHeight:f(),yaw:f(),radius:Float32Array.from(indices,k=>RADII[k]),wild:this.wild};
    this.contacts={compression:f()};
    this.theta=new Float64Array(n);this.pace=new Float64Array(n);
  }
  reset(seed:number,actors:Actor[]){
    this.flock.reset(seed);
    this.samples=this.turns=this.efforts=0;
    this.theta.fill(0);this.pace.fill(1);this.contacts.compression.fill(0);
    let word=seed^0xdba21;
    const rnd=()=>((word=(Math.imul(word,1664525)+1013904223)>>>0)/4294967296);
    const patches=new Map<number,number>();
    for(let i=0;i<this.count;i++){
      const a=actors[i],w=this.waves;
      // Neighbours can share the original temperament. Only sample positions
      // at reset. The same reset and the same drives are used for every model.
      const key=Math.floor((a.x+10)/1.85)+16*Math.floor((a.y+8)/1.85);
      const u=rnd();
      if(!patches.has(key))patches.set(key,u);
      w.patch[i]=key;w.drive[i]=sat(patches.get(key)!+.11*(rnd()-.5));
      w.lone[i]=+(rnd()<.08);w.runner[i]=0;
      w.adopt(i);
    }
    this.wild?.reset(this,seed);
  }
  // Real inter-body penetrations sampled after the solve, for pressure only.
  depth(i:number,j:number,d:number){
    const v=this.contacts.compression;
    v[i]=Math.max(v[i],d);v[j]=Math.max(v[j],d);
  }
  sample(actors:Actor[],sims:Sim[],p:Motion,usual:number[]){
    const b=this.bodies,f=this.flock,m=this.obs,w=this.waves;
    for(let i=0;i<this.count;i++){
      const a=actors[i],r=sims[i].pelvisR();
      b.x[i]=a.x;b.y[i]=a.y;b.vx[i]=a.vx;b.vy[i]=a.vy;b.yaw[i]=Math.atan2(r[3],r[0]);
      b.floorHeight[i]=+(sims[i].posture().low&&!a.crawler);
    }
    // One simultaneous 5 Hz batch. Calls from this batch arrive on the next.
    f.update(.20,p.x,p.y,b);
    for(let i=0;i<this.count;i++){
      const a=actors[i];
      if(b.floorHeight[i]>0){
        this.wild?.adopt(i);w.adopt(i);this.theta[i]=0;this.pace[i]=1;continue;
      }
      const dx=f.goalX[i]-a.x,dy=f.goalY[i]-a.y,d=Math.max(.02,Math.hypot(dx,dy)),x=dx/d,y=dy/d;
      const sign=f.bias[i]<0?-1:1;
      m[0]=1;m[1]=signed(d/12-1);m[2]=2*f.confidence[i]-1;m[3]=2*f.seen[i]-1;
      m[4]=signed((f.trackX[i]*x+f.trackY[i]*y)*.38);
      m[5]=signed((f.trackY[i]*x-f.trackX[i]*y)*.38)*sign;
      m[6]=2*f.density[i]-1;m[7]=2*f.pressure[i]-1;
      m[8]=f.alignX[i]*x+f.alignY[i]*y;m[9]=(f.alignY[i]*x-f.alignX[i]*y)*sign;
      m[10]=f.avoidX[i]*x+f.avoidY[i]*y;
      m[14]=signed((a.vx*x+a.vy*y)/Math.max(.10,usual[i]));
      w.sense(i,f,m,d);
      const room=sat((d-2.1)*.26);
      let u=x+.33*f.socialX[i]+w.bond*f.cohereX[i]+w.alignment*f.alignX[i];
      let v=y+.33*f.socialY[i]+w.bond*f.cohereY[i]+w.alignment*f.alignY[i];
      let effort=w.pace[i];
      if(this.wild){
        this.wild.sense(i,this,f,m,u,v,1,room);
        u=this.wild.dx;v=this.wild.dy;
        effort=this.wild.effort(i,effort);
        // Under pressure a positive brace keeps the forward effort up.
        // Opposing efforts still go through ordinary capped muscle torques.
        effort*=1+.36*f.pressure[i]*this.wild.brace[i];
      }
      this.theta[i]=Math.atan2(x*v-y*u,x*u+y*v);
      this.pace[i]=effort;
      this.samples++;this.turns+=Math.abs(this.theta[i]);this.efforts+=effort;
    }
    this.contacts.compression.fill(0);
  }
  intent(i:number,a:Actor,aim:Intent){
    const angle=this.theta[i],c=Math.cos(angle),s=Math.sin(angle),dx=aim.x-a.x,dy=aim.y-a.y;
    aim.x=a.x+c*dx-s*dy;aim.y=a.y+s*dx+c*dy;
    aim.speed*=this.pace[i];
  }
  report(){return {samples:this.samples,turn:this.turns/Math.max(this.samples,1),effort:this.efforts/Math.max(this.samples,1)}}
}
