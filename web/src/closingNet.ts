import {closingInputs,closingChoices} from './closingStep.ts';

// Shared base, change of pace, turn magnitude and turn direction. These
// are contrasts for *one* observation. The decoder reconstructs the four
// possible outcomes before choosing a stride.
const first=64,last=40,heads=9;
export const modelSize=(contrasts:number)=>2*closingInputs+(closingInputs+1)*first+(first+1)*last+(last+1)*heads*contrasts;
export const closingSize=modelSize(4);
export type ClosingProfile={fall:number;cost:number;caution:number};
export const closingHeads=['early','advance','close','ready','stumble','fall','hit','hp','assist'] as const;
export const sigmoid=(x:number)=>1/(1+Math.exp(-x));

export class ApproachEncoder {
  private readonly w:Float32Array;
  private readonly z=new Float32Array(closingInputs);
  private readonly a=new Float32Array(first);
  private readonly b=new Float32Array(last);
  private readonly logits:Float32Array;
  protected constructor(weights:readonly number[],contrasts:number){
    this.logits=new Float32Array(heads*contrasts);
    this.w=Float32Array.from(weights);
    if(this.w.length!==modelSize(contrasts)||!this.w.every(Number.isFinite))throw Error('Invalid closing model');
  }
  private layer(x:Float32Array,y:Float32Array,k:number,linear=false){
    const bias=k+y.length*x.length;
    for(let i=0;i<y.length;i++){
      let v=this.w[bias+i];
      for(let j=0;j<x.length;j++)v+=x[j]*this.w[k++];
      y[i]=linear?v:v*sigmoid(v);
    }
    return bias+y.length;
  }
  protected encode(x:Float32Array){
    if(x.length!==closingInputs)throw Error('Wrong closing inputs');
    const {z,a,b,w,logits:r}=this;
    for(let j=0;j<x.length;j++)z[j]=Math.max(-5,Math.min(5,(x[j]-w[j])*w[j+closingInputs]));
    const k=this.layer(z,a,2*closingInputs);
    const j=this.layer(a,b,k);
    this.layer(b,r,j,true);
    return r;
  }
}

export class ClosingNet extends ApproachEncoder {
  private readonly out=new Float32Array(closingChoices.length*heads);
  constructor(weights:readonly number[]){super(weights,4)}
  predict(x:Float32Array){
    const r=this.encode(x),out=this.out;
    const gain=x[51],turn=gain*(.32+.68*Math.min(1,3*Math.abs(x[20])));
    for(let j=0;j<heads;j++){
      const pace=r[j]+gain*r[j+heads],curve=r[j+2*heads],delta=r[j+3*heads];
      out[j]=r[j];out[j+heads]=pace;
      out[j+2*heads]=pace+turn*(curve-delta);
      out[j+3*heads]=pace+turn*(curve+delta);
      if(j>=2)for(let i=j;i<out.length;i+=heads)out[i]=sigmoid(out[i]);
    }
    return out;
  }
}

// Metres gained by the pursuer, fraction of time close, a clean entry,
// damaging contact, HP up to 20, and a teammate hitting during the approach.
// Penalise a loss of balance within two seconds and extra for an early loss.
export function closingValue(y:Float32Array,action:number,fall:number){
  const j=action*heads;
  return .18*y[j]+.33*y[j+1]+.76*y[j+2]+1.05*y[j+3]+1.27*y[j+6]+.78*y[j+7]+.42*y[j+8]
    -fall*(.45*y[j+4]+y[j+5]);
}
// Caution prices the total risk of the faster choice, in addition to
// any difference from staying on the normal route.
export function closingPick(y:Float32Array,{fall,cost,caution}:ClosingProfile){
  let choice=0,best=closingValue(y,0,fall)+cost;
  for(let j=1;j<closingChoices.length;j++){
    const value=closingValue(y,j,fall)-caution*y[heads*j+5];
    if(value>best){best=value;choice=j}
  }
  return choice;
}
