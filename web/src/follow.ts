import {readStrike,strikeInputs} from './strike.ts';
import {visible} from './approach.ts';
import type {Hit} from './interaction.ts';
import type {Actor} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Rect} from './crowdFlow.ts';

// A single chance to change hand policy on the same approach. The first
// posture stays in memory. Contact outcomes come from resolved events.
// Current grip, impulse, actuator smoothing and cooldowns are never reset.
type Arm={hand:{g:number;r:number};last:number;grip?:unknown;signal:Float64Array};
export const reasons=['miss','blocked','strike','release'] as const;
export type FollowPolicy=(x:Float32Array,i:number,prior:number,reason:number)=>number|undefined;
export const followSelf=2*strikeInputs+16,followInputs=followSelf+16;
const events=['hand','mouth','grip','parry','shove'] as const;
const clip=(v:number)=>Math.min(1,Math.max(-1,v));
const sat=(v:number)=>Math.min(1,Math.max(0,v));
const make=()=>({age:-1,flags:0,done:false,start:new Float32Array(strikeInputs)});

export class FollowThrough{
  private readonly actors:readonly Actor[];
  private readonly blocks:readonly Rect[];
  private readonly policy:FollowPolicy;
  private readonly state:ReturnType<typeof make>[];
  private readonly x=new Float32Array(followInputs);
  constructor(actors:readonly Actor[],blocks:readonly Rect[],policy:FollowPolicy){
    this.actors=actors;this.blocks=blocks;this.policy=policy;
    this.state=actors.map(make);
  }
  clear(i:number){
    const a=this.state[i];
    a.age=-1;a.flags=0;a.done=false;
  }
  start(i:number,x:Float32Array){
    this.clear(i);
    const a=this.state[i];
    // A body without a working hand cannot change hand technique.
    if(x[14]||!(x[24]||x[28]))return;
    a.age=0;a.start.set(x);
  }
  observe(e:Hit){
    const a=this.state[e.i];
    if(a.age>=0&&!a.done)a.flags|=1<<events.indexOf(e.kind);
  }
  next(i:number,sims:readonly Sim[],arms:readonly (readonly Arm[])[],role:number,
    temperament:number,prior:number,dist:number){
    const a=this.state[i];
    if(a.age<0||a.done)return prior;
    a.age++;
    if(arms[i].some(arm=>arm.grip))return prior;
    // Give a clean approach a chance to reach its target. A deflection,
    // hit or released grip allows a decision at the next control step.
    if(!a.flags&&(a.age<63||dist>1.1&&a.age<101))return prior;
    a.done=true;
    const reason=a.flags&24?1:a.flags&4?3:a.flags&3?2:0;
    const s=sims[i],t=s.data.time,x=readStrike(s,arms[i],role,temperament,this.x);
    x.set(a.start,strikeInputs);
    let k=2*strikeInputs;
    for(let j=0;j<4;j++)x[k++]=+(j===prior);
    x[k++]=sat(a.age/70);
    for(let j=0;j<events.length;j++)x[k++]=(a.flags>>j)&1;
    for(const arm of arms[i]){
      x[k++]=sat(1-3*(t-arm.last));
      x[k++]=clip(arm.signal[7]);x[k++]=clip(arm.signal[8]);
    }
    this.peer(i,sims,arms);
    const chosen=this.policy(x,i,prior,reason)??prior;
    if(!Number.isInteger(chosen)||chosen<0||chosen>=4)throw Error('Unknown follow-up action');
    return chosen;
  }
  private peer(i:number,sims:readonly Sim[],arms:readonly (readonly Arm[])[]){
    const {actors,x}=this,s=sims[i],q=s.data.qpos as Float64Array;
    const a=actors[i],px=q[s.pxQ],py=q[s.pyQ];
    x.fill(0,followSelf);
    let at=-1,nearest=2.25;
    for(let j=0;j<actors.length;j++){
      const b=actors[j];
      if(j===i||(!b.up&&!b.crawler)||sims[j].out>0||!visible(a,b,this.blocks))continue;
      const r=Math.hypot(b.x-px,b.y-py);
      if(r<nearest){at=j;nearest=r}
    }
    if(at<0)return;
    const d=Math.max(.01,Math.hypot(px-a.x,py-a.y)),u=(px-a.x)/d,v=(py-a.y)/d;
    const b=actors[at],other=sims[at],g=s.data.geom_xpos as Float64Array;
    const dx=b.x-px,dy=b.y-py,r=other.pelvisR();
    let k=followSelf;
    x[k++]=1;x[k++]=clip(nearest-1.25);
    x[k++]=clip(dx*u+dy*v);x[k++]=clip(dy*u-dx*v);
    x[k++]=clip((b.vx*u+b.vy*v)*.7);x[k++]=clip((b.vy*u-b.vx*v)*.7);
    x[k++]=r[0]*u+r[3]*v;x[k++]=r[1]*u+r[4]*v;
    x[k++]=clip(Math.log(other.totalMass/70));x[k++]=+b.crawler;
    x[k++]=+b.touching;x[k++]=+arms[at].some(z=>z.grip);
    let near=Infinity;
    for(const arm of arms[at]){
      if(arm.hand.g<0)continue;
      const h=arm.hand.g*3,ox=g[h]-px,oy=g[h+1]-py;
      const distance=Math.hypot(ox,oy);
      if(distance>=near)continue;
      near=distance;
      x[k]=1;x[k+1]=clip(ox*u+oy*v);x[k+2]=clip(oy*u-ox*v);
      x[k+3]=clip(g[h+2]-Number(s.data.xpos[3*s.playerBody+2])-.94);
    }
  }
}
