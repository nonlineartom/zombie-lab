import type {Sim} from './sim.ts';

// One decision per approach. Only the pose and motion at the instant the
// arms start working are available. No access to buttons or intentions.
export const strikeInputs=36;
const clip=(v:number)=>Math.max(-1,Math.min(1,v));
export function readStrike(s:Sim,arms:readonly {hand:{g:number;r:number}}[],role:number,
  temperament:number,x=new Float32Array(strikeInputs)){
  const d=s.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array;
  const px=q[s.pxQ],py=q[s.pyQ],dx=px-q[s.rootQ],dy=py-q[s.rootQ+1];
  const dist=Math.max(.01,Math.hypot(dx,dy)),u=dx/dist,w=dy/dist;
  const r=s.pelvisR(),g=d.geom_xpos as Float64Array;
  x[0]=clip((dist-1.25)*1.55);x[1]=r[0]*u+r[3]*w;x[2]=r[1]*u+r[4]*w;
  x[3]=clip(r[6]*2);x[4]=clip(r[7]*2);
  x[5]=clip(.7*(v[s.rootV]*u+v[s.rootV+1]*w));
  x[6]=clip(.7*(v[s.rootV+1]*u-v[s.rootV]*w));
  x[7]=clip(v[s.pxV]*u+v[s.pyV]*w);
  x[8]=clip(v[s.pyV]*u-v[s.pxV]*w);
  x[9]=clip(v[s.rootV+2]);x[10]=clip(v[s.rootV+5]*.6);
  x[11]=clip((q[s.rootQ+2]-s.groundZ)/s.standingPelvis*4-4);
  x[12]=clip((s.standingHead-1.5)*2);
  x[13]=clip(Math.log(s.totalMass/70));x[14]=+s.crawler;x[15]=temperament;
  for(let k=0;k<8;k++)x[16+k]=clip(2*s.ctx[k]-1);
  for(let j=0;j<2;j++){
    const h=arms[j].hand,k=24+j*4;
    if(h.g<0){x.fill(0,k,k+4);continue}
    const a=3*h.g;
    x[k]=1;
    x[k+1]=clip(1.2*(Math.hypot(g[a]-px,g[a+1]-py)-.22-h.r-.7));
    x[k+2]=clip((g[a+1]-py)*u-(g[a]-px)*w);
    x[k+3]=clip(g[a+2]-Number(d.xpos[3*s.playerBody+2])-.94);
  }
  for(let j=0;j<4;j++)x[32+j]=+(role===j);
  return x;
}

export interface StrikeOptions {
  weights: readonly number[];
  // The three extra choices are a bare reflex (index 0) and these two
  // specialists (2, 3). Index 1 is the mixed hand policy.
  hold: readonly number[];
  bite: readonly number[];
}
const hidden=64, code=48, modes=4, outcomes=8;
export const strikeSize=(strikeInputs+1)*hidden+(hidden+1)*code+(code+1)*modes*outcomes;

export class StrikeNet{
  private readonly w:Float32Array;
  readonly x=new Float32Array(strikeInputs);
  private readonly first=new Float32Array(hidden);
  private readonly last=new Float32Array(code);
  private readonly p=new Float32Array(modes*outcomes);
  constructor(weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==strikeSize||!this.w.every(Number.isFinite))throw Error('Invalid strike forecast');
  }
  private layer(x:Float32Array,y:Float32Array,index:number,end=false){
    const bias=index+x.length*y.length;
    for(let i=0;i<y.length;i++){
      let sum=this.w[bias+i];
      for(let j=0;j<x.length;j++)sum+=this.w[index++]*x[j];
      y[i]=end?1/(1+Math.exp(-sum)):Math.tanh(sum);
    }
    return bias+y.length;
  }
  predict(x:Float32Array){
    let i=this.layer(x,this.first,0);
    i=this.layer(this.first,this.last,i);
    this.layer(this.last,this.p,i,true);
    return this.p;
  }
  choose(role:number){
    // Each specialist predicts hit, early contact, capped damage, a hold,
    // a bite, loss of balance, repeated hand impacts and a loaded grip.
    const p=this.predict(this.x),w=utility[role];
    let best=-Infinity,who=0;
    for(let k=0;k<modes;k++){
      let score=0;
      for(let i=0;i<outcomes;i++)score+=p[k*outcomes+i]*w[i];
      if(score>best){who=k;best=score}
    }
    return who;
  }
}
const utility=[
  [1.2,.35,1.9,.27,2.1,-1.05,1.35,.1],
  [1.5,3.6,.8,.18,.4,-1,.5,.1],
  [1,.3,.9,2.1,.6,-1,.7,1.7],
  [2,.45,1.4,.85,.8,-3.2,.7,.85],
];
