import {visible} from './approach.ts';
import {readStrike,strikeInputs} from './strike.ts';
import type {Actor} from './hordeWorld.ts';
import type {Rect} from './crowdFlow.ts';
import type {Sim} from './sim.ts';

// At the instant a second zombie enters reach, compare extending its
// arms immediately with keeping its walking pose for a few more ticks.
// This only defers a new motor plan. An existing grip has priority.
export const waitTicks=[0,7,16,27] as const;
export const pairInputs=strikeInputs+20;
type Arm={hand:{g:number;r:number};grip?:unknown};
export type TimingPolicy=(x:Float32Array,i:number)=>number;
const clip=(v:number)=>Math.min(1,Math.max(-1,v));

export class Tandem{
  private readonly blocks:readonly Rect[];
  private readonly actors:Actor[];
  private readonly choose:TimingPolicy;
  private readonly x=new Float32Array(pairInputs);
  readonly option:Int8Array;
  readonly remaining:Uint8Array;
  constructor(actors:Actor[],blocks:readonly Rect[],choose:TimingPolicy){
    this.blocks=blocks;this.actors=actors;this.choose=choose;
    this.option=new Int8Array(actors.length).fill(-1);
    this.remaining=new Uint8Array(actors.length);
  }
  clear(i:number){this.option[i]=-1;this.remaining[i]=0}
  wait(i:number,sims:readonly Sim[],arms:readonly (readonly Arm[])[],role:number,temperament:number,dist:number){
    const {actors,option,remaining}=this,a=actors[i];
    if(dist<=.9||a.touching||arms[i].some(z=>z.grip)){
      remaining[i]=0;if(option[i]<0)option[i]=0;
      return false;
    }
    if(option[i]<0){
      option[i]=0;
      if(!a.crawler&&dist>1.05&&arms[i].some(z=>z.hand.g>=0)){
        const s=sims[i],q=s.data.qpos as Float64Array;
        const px=q[s.pxQ],py=q[s.pyQ];
        // A nearer companion leads. Only the trailing attacker can wait.
        // Do not coordinate across a wall, with a fallen body or on a tie.
        let at=-1,nearest=dist-.025;
        for(let j=0;j<actors.length;j++){
          if(i===j)continue;
          const b=actors[j];
          if((!b.up&&!b.crawler)||sims[j].out>0||!visible(a,b,this.blocks))continue;
          const r=Math.hypot(px-b.x,py-b.y);
          if(r<nearest){at=j;nearest=r}
        }
        if(at>=0){
          const x=readStrike(s,arms[i],role,temperament,this.x);
          this.peer(sims[at],actors[at],arms[at],px,py,(px-q[s.rootQ])/dist,(py-q[s.rootQ+1])/dist);
          const j=this.choose(x,i);
          if(!Number.isInteger(j)||j<0||j>=waitTicks.length)throw Error('Unknown reach timing');
          option[i]=j;remaining[i]=waitTicks[j];
        }
      }
    }
    if(!remaining[i])return false;
    remaining[i]--;
    return true;
  }
  private peer(s:Sim,a:Actor,arms:readonly Arm[],px:number,py:number,u:number,w:number){
    // Use the same local axes as the entering zombie. No player input,
    // defence cooldown, body index or future motion is exposed.
    const x=this.x,d=s.data,r=s.pelvisR(),v=d.qvel as Float64Array,g=d.geom_xpos as Float64Array;
    const dx=a.x-px,dy=a.y-py;
    x[36]=clip(dx*u+dy*w);x[37]=clip(dy*u-dx*w);
    x[38]=clip(Math.hypot(dx,dy)-.9);
    x[39]=clip(.7*(v[s.rootV]*u+v[s.rootV+1]*w));
    x[40]=clip(.7*(v[s.rootV+1]*u-v[s.rootV]*w));
    x[41]=r[0]*u+r[3]*w;x[42]=r[1]*u+r[4]*w;
    x[43]=clip(2*r[6]);x[44]=clip(v[s.rootV+2]);
    x[45]=clip(Math.log(s.totalMass/70));x[46]=clip((s.standingHead-1.55)*2);
    x[47]=+a.crawler;x[48]=+a.touching;x[49]=+arms.some(z=>z.grip);
    for(let j=0;j<2;j++){
      const h=arms[j].hand,k=50+3*j;
      if(h.g<0){x.fill(0,k,k+3);continue}
      const n=3*h.g;
      x[k]=1;
      x[k+1]=clip(Math.hypot(g[n]-px,g[n+1]-py)-.22-h.r);
      x[k+2]=clip(g[n+2]-Number(d.xpos[3*s.playerBody+2])-.94);
    }
  }
}
