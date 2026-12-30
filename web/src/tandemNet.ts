import {pairInputs,waitTicks} from './tandem.ts';
import {strikeInputs} from './strike.ts';

const code=32,own=48,merged=64,hidden=48,labels=12,options=waitTicks.length;
export const timingSize=(strikeInputs+1)*own+(own+1)*code+(pairInputs-strikeInputs+1)*code+
  (3*code+1)*merged+(merged+1)*hidden+(hidden+1)*options*labels;
export interface TimingModel{
  weights:readonly number[];
  utility:readonly (readonly number[])[];
  cost:number|null;
}

// Products between the two embeddings can distinguish, for example,
// reaching across a companion's arm from having the same pose in space.
// Each later head predicts a change relative to extending immediately.
export class TandemNet{
  private readonly w:Float32Array;
  private readonly utility:TimingModel['utility'];
  private readonly cost:number|null;
  private readonly self=new Float32Array(own);
  private readonly pair=new Float32Array(3*code);
  private readonly a=new Float32Array(merged);
  private readonly b=new Float32Array(hidden);
  private readonly output=new Float32Array(options*labels);
  constructor(model:TimingModel){
    const {weights,utility,cost}=model;
    this.w=Float32Array.from(weights);
    if(this.w.length!==timingSize||!this.w.every(Number.isFinite)||utility.length!==4||
      !utility.every(row=>row.length===labels&&row.every(Number.isFinite))||
      !(cost===null||Number.isFinite(cost)&&cost>=0))throw Error('Invalid timing policy');
    this.utility=utility;this.cost=cost;
  }
  private layer(x:Float32Array,width:number,y:Float32Array,n:number,k:number,src=0,dst=0,linear=false){
    const bias=k+n*width;
    for(let i=0;i<n;i++){
      let s=this.w[bias+i];
      for(let j=0;j<width;j++)s+=x[src+j]*this.w[k++];
      y[dst+i]=linear?s:Math.tanh(s);
    }
    return bias+n;
  }
  predict(x:Float32Array){
    if(x.length!==pairInputs)throw Error('Invalid paired pose');
    const {pair,self,a,b,output}=this;
    let k=this.layer(x,strikeInputs,self,own,0);
    k=this.layer(self,own,pair,code,k);
    k=this.layer(x,pairInputs-strikeInputs,pair,code,k,strikeInputs,code);
    for(let j=0;j<code;j++)pair[2*code+j]=pair[j]*pair[code+j];
    k=this.layer(pair,3*code,a,merged,k);
    k=this.layer(a,merged,b,hidden,k);
    this.layer(b,hidden,output,options*labels,k,0,0,true);
    for(let j=output.length-1;j>=0;j--){
      const logit=output[j]+(j<labels?0:output[j%labels]);
      output[j]=1/(1+Math.exp(-logit));
    }
    return output;
  }
  choose(x:Float32Array,role:number,cost=this.cost){
    if(cost===null)return 0;
    const v=this.predict(x),w=this.utility[role];
    let action=0,best=-Infinity;
    for(let j=0;j<options;j++){
      let value=-cost*waitTicks[j]/16;
      for(let k=0;k<labels;k++)value+=v[j*labels+k]*w[k];
      if(value>best){best=value;action=j}
    }
    return action;
  }
}
