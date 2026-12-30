import {draw,roleSeed} from './persona.ts';
import type {Sim} from './sim.ts';

// The controller only changes the three shoulder axes and the elbow. It
// cannot change grip strength, attack cooldowns, drive speed or hit rules.
// The two hands share the weights and have separate recurrent states.
const cells=6,inputs=20,outputs=4;
export const leadSize=cells*(1+inputs)+(cells+1)*outputs;
export const fixedSize=outputs;
export const leadFeatures=cells*(1+inputs);
const clip=(v:number)=>Math.max(-1,Math.min(1,v));
const fresh=(t:number)=>Math.max(0,1-t*3);
type Hand={hand:{g:number;r:number};last:number};
export function preference(seed:number,id:number,shuffle=0){
  return +(draw(roleSeed(seed,shuffle),id,82115)>=.5);
}
export type LeadModel={type:'fixed'|'neural';weights:readonly number[];gain:number};
export function drawHands(model:LeadModel,seed:number,shuffle:number,sims:readonly Sim[],
  arms:readonly (readonly Hand[])[],invert=false){
  if((model.type==='fixed'?fixedSize:leadSize)!==model.weights.length)throw Error('Wrong hand model');
  const choice=new LeadHand(sims.length,model.weights,model.gain);
  for(let i=0;i<sims.length;i++)choice.assign(i,preference(seed,i,shuffle)^+invert,sims[i],arms[i]);
  return choice;
}
export class LeadHand{
  readonly side:Int8Array;
  readonly gain:number;
  private readonly w:Float64Array;
  private readonly x=new Float64Array(inputs);
  private readonly h:Float64Array[];
  private readonly previous:Float64Array;
  private readonly out=new Float64Array(outputs);
  constructor(n:number,weights:readonly number[],gain=1){
    if((weights.length!==leadSize&&weights.length!==fixedSize)||!weights.every(Number.isFinite)){
      throw Error('Invalid hand preference');
    }
    if(!Number.isFinite(gain)||gain<0||gain>1.25)throw Error('Invalid hand gain');
    this.gain=gain;
    this.w=Float64Array.from(weights);
    this.h=Array.from({length:2*n},()=>new Float64Array(cells));
    this.previous=new Float64Array(n*2).fill(NaN);
    this.side=new Int8Array(n).fill(-1);
  }
  clear(i:number){
    this.h[2*i].fill(0);this.h[2*i+1].fill(0);
    this.previous[2*i]=this.previous[2*i+1]=NaN;
  }
  assign(i:number,side:number,s:Sim,arms:readonly Hand[]){
    if(side!==0&&side!==1)throw Error('Invalid lead side');
    this.clear(i);
    this.side[i]=s.crawler||arms.some(a=>a.hand.g<0)?-1:side;
  }
  move(i:number,j:number,s:Sim,arms:readonly Hand[],role:number,base:readonly number[],
    gap:number,off:number,height:number,slip:number,deflected:boolean,since:number){
    if(this.side[i]<0||!this.gain)return;
    const {x,w,out}=this;
    const direction=j===this.side[i]?1:-1;
    // A working grip already has a job. Leave that hand alone.
    if(base[4]){
      this.previous[2*i+j]=NaN;this.h[2*i+j].fill(0);
      return;
    }
    const scale=direction*this.gain*1.85;
    if(w.length===fixedSize){
      for(let k=0;k<outputs;k++)out[k]=scale*Math.tanh(.66*w[k]);
      return out;
    }
    const index=2*i+j,h=this.h[index],d=s.data;
    const other=arms[1-j],g=d.geom_xpos as Float64Array,q=d.qpos as Float64Array;
    const a=3*other.hand.g;
    const away=Math.hypot(g[a]-q[s.pxQ],g[a+1]-q[s.pyQ])-.22-other.hand.r;
    x[0]=1;x[1]=base[1];x[2]=base[2];x[3]=base[5];x[4]=base[6];x[5]=base[8];
    x[6]=clip((gap-.28)*2);x[7]=clip((away-gap)*2.4);
    x[8]=clip(2.5*off);x[9]=clip(1.6*(height-1.05));
    x[10]=clip(slip);x[11]=+deflected;x[12]=fresh(since);x[13]=fresh(d.time-other.last);
    x[14]=Number.isFinite(this.previous[index])?clip(18*(this.previous[index]-gap)):0;
    this.previous[index]=gap;
    x[15]=direction;
    for(let k=0;k<4;k++)x[16+k]=+(role===k);
    let p=0;
    for(let k=0;k<cells;k++){
      let total=h[k]*w[p++];
      for(let t=0;t<inputs;t++)total+=x[t]*w[p++];
      h[k]+=(k<3?.58:.13)*(Math.tanh(total)-h[k]);
    }
    for(let k=0;k<outputs;k++){
      let z=w[p++];
      for(let t=0;t<cells;t++)z+=w[p++]*h[t];
      out[k]=scale*Math.tanh(.66*z);
    }
    return out;
  }
}
