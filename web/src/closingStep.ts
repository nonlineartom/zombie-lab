import {ApproachSensors,visible} from './approach.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Traits} from './traits.ts';
import type {Sim} from './sim.ts';
import type {Rect} from './crowdFlow.ts';

// Decide on one second of approach. The existing pursuit planner still
// chooses a clear stride. No change to the target, attack range or motors.
export const closingChoices=['hold','press','short','wide'] as const;
export const closingInputs=64,closingPeriod=5;
export type ClosingMove=readonly [boost:number,turn:-1|0|1];
export const originalMoves:readonly ClosingMove[]=[[0,0],[.85,0],[.85,-1],[.85,1]];
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const signed=(x:number)=>Math.min(1,Math.max(-1,x));
export type Pick=(i:number,x:Float32Array)=>number;

export function opening(i:number,m:PhysicalHunt,z:Actor,s:Sim,p:Motion){
  if(m.roles[i]!==3||!z.up||z.crawler||z.touching||s.out>0||!m.flock.seen[i]||
      !m.aim?.[3*i+2])return 0;
  const d=Math.hypot(z.x-p.x,z.y-p.y);
  // Fade out before the contact router takes charge. Let the traffic
  // controller keep braking in tight quarters, especially after a fall.
  return clamp((d-1.86)/.8)*clamp((7.6-d)/1.5)*clamp(1.34-3.6*m.risk[i])*
    clamp(1.6*(m.traffic?.throttle[i]??1)-.6);
}

export class ClosingStep {
  readonly action:Uint8Array;
  readonly left:Uint8Array;
  readonly boost:Float32Array;
  private readonly x=new Float32Array(closingInputs);
  private readonly sensor:ApproachSensors;
  private readonly blocks:readonly Rect[];
  private readonly moves:readonly ClosingMove[];
  constructor(n:number,blocks:readonly Rect[],w:number,h:number,moves=originalMoves){
    if(!moves.length||moves.length>256||moves.some(([v,t])=>!(v>=0&&v<=1)||![-1,0,1].includes(t))){
      throw Error('Invalid closing moves');
    }
    this.moves=moves;
    this.action=new Uint8Array(n);this.left=new Uint8Array(n);this.boost=new Float32Array(n);
    this.blocks=blocks;this.sensor=new ApproachSensors(blocks,w,h);
  }
  reset(){this.action.fill(0);this.left.fill(0);this.boost.fill(0)}
  clear(i:number){this.action[i]=this.left[i]=this.boost[i]=0}
  pace(i:number,base:number,limit:number){
    return base+this.boost[i]*Math.max(0,limit-base);
  }
  // All inputs refer to the current sighting or to this body. The two
  // clearance values compare an intercept path with the direct line.
  read(i:number,m:PhysicalHunt,a:Actor[],s:Sim,t:Traits,p:Motion,gain:number){
    const {x,sensor}=this,z=a[i];
    const o=sensor.read(i,a,s,t,p,m);
    x.set(o);
    const u=sensor.ux,v=sensor.uy;
    const limit=t.ranges.speed![1];
    const dx=m.aim![3*i]-p.x,dy=m.aim![3*i+1]-p.y;
    x[48]=m.risk[i];x[49]=m.pace(i,t.values.speed,limit)/Math.max(.1,limit);
    x[50]=limit*.6;x[51]=gain;x[52]=m.stamina[i];x[53]=m.heard[i];
    x[54]=signed(Math.log(s.totalMass/70));x[55]=signed((s.standingHead-1.65)*1.5);
    x[56]=signed((dx*u+dy*v)/3);x[57]=signed((dy*u-dx*v)/3);
    x[58]=m.aim![3*i+2]/2.4;x[59]=m.traffic?.danger[i]??0;
    x[60]=m.traffic?.throttle[i]??1;x[61]=m.flock.density[i];
    const c=Math.cos(o[20]),h=Math.sin(o[20]);
    const du=c*u-h*v,dv=h*u+c*v;
    let direct=4,cut=4;
    for(const other of a){
      if(other===z||!visible(z,other,this.blocks))continue;
      const x=other.x-z.x+.42*other.vx,y=other.y-z.y+.42*other.vy;
      direct=Math.min(direct,(x-u)**2+(y-v)**2);
      cut=Math.min(cut,(x-du)**2+(y-dv)**2);
    }
    x[62]=.5*Math.sqrt(direct);x[63]=.5*Math.sqrt(cut);
    return x;
  }
  // Enter after both the turn forecast and the ordinary traffic brakes.
  // Abort a choice immediately at a missed sighting, stumble or approach.
  update(m:PhysicalHunt,a:Actor[],sims:Sim[],traits:Traits[],p:Motion,pick:Pick){
    for(let i=0;i<a.length;i++){
      const gain=opening(i,m,a[i],sims[i],p);
      if(!gain){this.clear(i);continue}
      if(!this.left[i]){
        if(gain<.1){this.clear(i);continue}
        const action=pick(i,this.read(i,m,a,sims[i],traits[i],p,gain));
        if(!Number.isInteger(action)||action<0||action>=this.moves.length)throw Error('Unknown closing step');
        this.action[i]=action;this.left[i]=closingPeriod;
      }
      this.left[i]--;
      const [boost,turn]=this.moves[this.action[i]];
      this.boost[i]=boost*gain;
      if(turn<0)m.angle[i]*=1-.74*gain;
      if(turn>0)m.angle[i]+=gain*Math.min(.28,Math.max(-.28,.68*m.angle[i]));
    }
  }
}
