import {trailInputs} from './trail.ts';

// Conditional player paths, in metres, at 0.8, 1.6 and 2.4 seconds.
// Path 0 breaks right, 1 stays within a 1.04 m channel, 2 breaks left.
// These are probabilities, not three more inputs from the player.
const hidden=64,code=44,outputs=21;
export const escapeSize=(trailInputs+1)*hidden+(hidden+1)*code+(code+1)*outputs;
const sat=(v:number)=>Math.min(1,Math.max(0,v));
export class EscapeNet {
  readonly probs=new Float32Array(3);
  readonly xy=new Float32Array(18);
  forward=0;
  lateral=0;
  seconds=0;
  private readonly first=new Float32Array(hidden);
  private readonly last=new Float32Array(code);
  private readonly result=new Float32Array(outputs);
  private readonly w:Float32Array;
  constructor(weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==escapeSize||!this.w.every(Number.isFinite))throw Error('Invalid escape forecast');
  }
  private layer(x:Float32Array,y:Float32Array,start:number,linear=false){
    const bias=start+y.length*x.length;
    for(let j=0;j<y.length;j++){
      let z=this.w[bias+j];
      for(let k=0;k<x.length;k++)z+=this.w[start++]*x[k];
      y[j]=linear?z:z/(1+Math.exp(-z));
    }
    return bias+y.length;
  }
  predict(x:Float32Array){
    const r=this.result,p=this.probs;
    let i=this.layer(x,this.first,0);
    i=this.layer(this.first,this.last,i);
    this.layer(this.last,r,i,true);
    const high=Math.max(r[0],r[1],r[2]);
    let total=0;
    for(let j=0;j<3;j++)total+=(p[j]=Math.exp(r[j]-high));
    for(let j=0;j<3;j++)p[j]/=total;
    for(let j=0;j<18;j++)this.xy[j]=(x[1+(j&1)]/.45+r[3+j])*.8*(1+Math.floor(j%6/2));
  }
  // A close pursuer needs an earlier intercept than one on the far side
  // of the yard. Discount exits a visible pack mate is already covering.
  bearing(x:Float32Array,range:number){
    this.predict(x);
    const time=sat((range-1.45)/2.05)+sat((range-3.5)/4);
    const index=time>1?2:0,t=time-index/2;
    let lateral=0,forward=0,total=0;
    for(let j=0;j<3;j++){
      const a=index+j*6;
      const covered=j===0?x[22]:j===2?x[18]:0;
      const w=this.probs[j]*(1-.72*covered);
      lateral+=w*((1-t)*this.xy[a+1]+t*this.xy[a+3]);
      forward+=w*((1-t)*this.xy[a]+t*this.xy[a+2]);
      total+=w;
    }
    this.forward=forward/total;
    this.lateral=lateral/total;
    this.seconds=.8*(1+time);
    return Math.atan2(this.lateral,Math.max(.55*range,range+this.forward));
  }
}
