import {visible} from './approach.ts';
import type {Actor} from './hordeWorld.ts';
import type {Rect} from './crowdFlow.ts';
import type {Sim} from './sim.ts';

// One recurrent controller for every working hand. The two arms look at
// mirrored scenes, but an elbow occupied on one side needn't affect both.
// Pool visible neighbours in the player's vicinity by distance from this
// wrist. No actor index, controller choice or defence state is exchanged.
type Arm={hand:{g:number;r:number};grip?:unknown};
const own=16,peer=9,cells=6,outputs=9;
const clip=(v:number)=>Math.max(-1,Math.min(1,v));
const unit=(v:number)=>Math.max(0,Math.min(1,v));
export const reachSize=(own+peer+2)*cells+(cells+1)*outputs;

export class PackReach{
  readonly weights:Float64Array;
  readonly active:Float32Array;
  private readonly actors:readonly Actor[];
  private readonly blocks:readonly Rect[];
  private readonly memory:Float64Array[];
  private readonly x=new Float64Array(own+peer);
  private readonly out=new Float64Array(outputs);
  detail=true;
  gain=1;
  constructor(actors:readonly Actor[],blocks:readonly Rect[],weights:readonly number[]){
    this.actors=actors;this.blocks=blocks;
    this.active=new Float32Array(actors.length);
    this.memory=Array.from({length:actors.length*2},()=>new Float64Array(cells));
    if(weights.length!==reachSize||!weights.every(Number.isFinite))throw Error('Invalid shared reach');
    this.weights=Float64Array.from(weights);
  }
  clear(i:number){
    this.memory[2*i].fill(0);this.memory[2*i+1].fill(0);
    this.active[i]=0;
  }
  // Weight the approach of a whole body as well as the closest working
  // hand. A neighbour without arms still contributes its pose and motion.
  sense(i:number,side:number,sims:readonly Sim[],arms:readonly (readonly Arm[])[],
    role:number,base:readonly number[],gap:number,off:number,height:number,slip:number,
    deflected:boolean,since:number){
    const {actors,blocks,x}=this,a=actors[i],s=sims[i],d=s.data;
    const g=d.geom_xpos as Float64Array,q=d.qpos as Float64Array;
    const p=q[s.pxQ],r=q[s.pyQ],dx=p-q[s.rootQ],dy=r-q[s.rootQ+1];
    const dist=Math.max(.01,Math.hypot(dx,dy)),u=dx/dist,v=dy/dist,sign=1-2*side;
    const k=3*arms[i][side].hand.g,hx=g[k],hy=g[k+1],hz=g[k+2];
    let total=0,gate=0;
    x.fill(0,own);
    for(let j=0;j<actors.length;j++){
      const b=actors[j];
      if(i===j||(!b.up&&!b.crawler)||sims[j].out>0)continue;
      const ox=b.x-p,oy=b.y-r,range=Math.hypot(ox,oy);
      if(range>=2.05||!visible(a,b,blocks))continue;
      const amount=unit((2.05-range)*1.65);
      gate=Math.max(gate,amount);
      if(!this.detail)continue;
      let nearest=Infinity,across=0,lift=0,holding=0;
      for(const z of arms[j]){
        const t=3*z.hand.g;
        if(t<0)continue;
        if(z.grip)holding=1;
        const fx=g[t]-hx,fy=g[t+1]-hy,fz=g[t+2]-hz;
        const sep=fx*fx+fy*fy+fz*fz;
        if(sep<nearest){nearest=sep;across=sign*(fy*u-fx*v);lift=fz}
      }
      const proximity=1/(1+4*nearest);
      const weight=amount*(.3+proximity+.25*holding);
      total+=weight;
      x[16]+=weight*clip(ox*u+oy*v);
      x[17]+=weight*clip(sign*(oy*u-ox*v));
      x[18]+=weight*clip(range-1);
      x[19]+=weight*clip((b.vx*u+b.vy*v)*.7);
      x[20]+=weight*+b.touching;
      x[21]+=weight*holding;
      x[22]+=weight*proximity;
      x[23]+=weight*clip(across*2);
      x[24]+=weight*clip(lift*2);
    }
    this.active[i]=gate*this.gain;
    const mem=this.memory[2*i+side];
    if(!gate||!this.gain){mem.fill(0);return}
    if(total)for(let j=own;j<x.length;j++)x[j]/=total;
    x[0]=1;x[1]=base[1];x[2]=base[2];x[3]=clip((gap-.3)*2);
    x[4]=base[4];x[5]=base[5];x[6]=base[6];x[7]=clip(2.5*off);
    x[8]=clip(1.6*(height-1.05));x[9]=clip(slip);
    x[10]=+deflected;x[11]=unit(1-3*since);
    for(let j=0;j<4;j++)x[12+j]=+(role===j);
    return this.run(x,mem,gate*this.gain);
  }
  private run(x:Float64Array,h:Float64Array,gain:number){
    const {weights:w,out}=this;
    let k=0;
    for(let j=0;j<cells;j++){
      let self=w[k++]*h[j],other=0;
      const interaction=w[k++];
      for(let f=0;f<own;f++)self+=x[f]*w[k++];
      for(let f=own;f<own+peer;f++)other+=x[f]*w[k++];
      const y=Math.tanh(self+other+interaction*Math.tanh(self)*Math.tanh(other));
      h[j]+=(j<3?.65:.14)*(y-h[j]);
    }
    for(let j=0;j<outputs;j++){
      let a=w[k++];
      for(let f=0;f<cells;f++)a+=w[k++]*h[f];
      out[j]=gain*1.8*Math.tanh(.67*a);
    }
    return out;
  }
}
