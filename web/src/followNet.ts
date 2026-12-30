import {followInputs,followSelf} from './follow.ts';
import {strikeInputs} from './strike.ts';

const poses=48,code=32,signals=16,combined=128,hidden=80,last=48,modes=4,labels=12;
const linear=(n:number,m:number)=>(n+1)*m;
export const followSize=linear(strikeInputs,poses)+linear(poses,code)+linear(signals,signals)+
  linear(combined,hidden)+linear(hidden,last)+linear(last,(modes+1)*labels);

export interface FollowModel{
  weights:readonly number[];
  utility:readonly (readonly number[])[];
  memory:boolean;
  peer:boolean;
  margin:number|null;
}
function valid(m:number|null){
  return m===null||Number.isFinite(m)&&m>=0;
}

// Same encoder at the start and at the reaction. The final layer estimates
// shared log odds plus four deviations whose mean is exactly zero.
export class FollowNet{
  private readonly model:FollowModel;
  private readonly weights:Float32Array;
  private readonly view=new Float32Array(poses);
  private readonly z=new Float32Array(combined);
  private readonly now=this.z.subarray(0,code);
  private readonly first=this.z.subarray(code,2*code);
  private readonly peer=this.z.subarray(combined-signals);
  private readonly a=new Float32Array(hidden);
  private readonly b=new Float32Array(last);
  private readonly h=new Float32Array((modes+1)*labels);
  private readonly y=new Float32Array(modes*labels);
  constructor(model:FollowModel){
    this.model=model;
    this.weights=Float32Array.from(model.weights);
    if(this.weights.length!==followSize||!this.weights.every(Number.isFinite)||
      model.utility.length!==modes||!model.utility.every(u=>u.length===labels&&u.every(Number.isFinite))||
      typeof model.memory!=='boolean'||typeof model.peer!=='boolean'||!valid(model.margin))
      throw Error('Invalid follow-up model');
  }
  private layer(x:Float32Array,y:Float32Array,k:number,tanh=true){
    const w=this.weights,bias=k+x.length*y.length;
    for(let j=0;j<y.length;j++){
      let a=w[bias+j];
      for(let f=0;f<x.length;f++)a+=x[f]*w[k++];
      y[j]=tanh?Math.tanh(a):a;
    }
    return bias+y.length;
  }
  private pose(x:Float32Array,out:Float32Array){
    return this.layer(this.view,out,this.layer(x,this.view,0));
  }
  predict(x:Float32Array){
    if(x.length!==followInputs||!x.every(Number.isFinite))throw Error('Invalid follow-up view');
    const {z,h,y,now,first,peer,model}=this;
    const k=this.pose(x.subarray(0,strikeInputs),now);
    if(model.memory){
      this.pose(x.subarray(strikeInputs,2*strikeInputs),first);
      for(let j=0;j<code;j++)z[2*code+j]=now[j]*first[j];
    }
    z.set(x.subarray(2*strikeInputs,model.memory?followSelf:2*strikeInputs+4),3*code);
    if(model.peer)this.layer(x.subarray(followSelf),peer,k);
    const p=this.layer(z,this.a,k+linear(signals,signals));
    const q=this.layer(this.a,this.b,p);
    this.layer(this.b,h,q,false);
    for(let j=0;j<labels;j++){
      let avg=0;
      for(let m=0;m<modes;m++)avg+=h[(m+1)*labels+j]/modes;
      for(let m=0;m<modes;m++){
        const logit=h[j]+h[(m+1)*labels+j]-avg;
        y[m*labels+j]=1/(1+Math.exp(-logit));
      }
    }
    return y;
  }
  choose(x:Float32Array,prior:number,margin=this.model.margin){
    if(!valid(margin)||!Number.isInteger(prior)||prior<0||prior>=modes||x[72+prior]!==1)
      throw Error('Inconsistent follow-up action');
    if(margin===null)return prior;
    const role=x.indexOf(1,32)-32;
    if(role<0||role>=modes)throw Error('Unknown follow-up persona');
    const p=this.predict(x),w=this.model.utility[role];
    let best=-Infinity,choice=prior;
    for(let m=0;m<modes;m++){
      let v=m===prior?margin:0;
      for(let j=0;j<labels;j++)v+=p[m*labels+j]*w[j];
      if(v>best){best=v;choice=m}
    }
    return choice;
  }
}
