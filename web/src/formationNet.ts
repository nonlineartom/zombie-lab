import {deals,formationInputs} from './formation.ts';
import {draw,roleSeed} from './persona.ts';

const body=32,code=16,outcomes=16,roles=4,combinations=24;
const combined=160,hidden=48,last=32;
const linear=(width:number,n:number)=>(width+1)*n;
export const independentSize=linear(formationInputs,body)+linear(body,code)+linear(code,roles*outcomes);
export const formationSize=independentSize+linear(combined,hidden)+linear(hidden,last)+linear(last,outcomes);
const order=deals.map(a=>[0,1,2,3].map(r=>a.indexOf(r)));

export interface FormationModel{
  weights:readonly number[];utility:readonly number[];scale:number;independent:boolean;geometry:boolean;
}
const clip=(v:number)=>Math.min(1,Math.max(0,v));
// Reduce preference smoothly if one assignment would dominate the draw.
// Even a very confident model leaves some probability on every deal.
export function preference(v:ArrayLike<number>,scale:number){
  if(v.length!==combinations||!Number.isFinite(scale)||scale<0||scale>3)throw Error('Invalid assignment scale');
  let sum=0,variance=0,peak=-Infinity;
  const p=new Float64Array(combinations);
  for(let j=0;j<p.length;j++)sum+=v[j];
  if(!Number.isFinite(sum))throw Error('Invalid formation value');
  const mean=sum/p.length;
  for(let j=0;j<p.length;j++){
    variance+=(v[j]-mean)**2;
    peak=Math.max(peak,v[j]);
  }
  const factor=scale/Math.max(.1,Math.sqrt(variance/p.length));
  let total=0;
  for(let j=0;j<p.length;j++)total+=p[j]=Math.exp((v[j]-peak)*factor);
  const base=1/p.length;
  const w=Math.min(.8,(.16-base)/Math.max(.00001,1/total-base));
  for(let j=0;j<p.length;j++)p[j]=base+w*(p[j]/total-base);
  return p;
}

// Role order, never actor array order, defines the four inputs to the
// shared head. Each of the six pairs also contributes its code product.
export class FormationNet{
  private readonly model:FormationModel;
  private readonly w:Float32Array;
  private readonly scores=new Float64Array(combinations);
  private readonly output=new Float32Array(outcomes*combinations);
  constructor(model:FormationModel){
    this.model=model;this.w=Float32Array.from(model.weights);
    // The research checkpoint includes the joint head even when disabled.
    // A live independent scorer can omit those unused parameters.
    const compact=model.independent&&this.w.length===independentSize;
    if((!compact&&this.w.length!==formationSize)||!this.w.every(Number.isFinite)||
      !Number.isFinite(model.scale)||model.scale<0||model.scale>3||
      model.utility.length!==outcomes||!model.utility.every(Number.isFinite)||
      typeof model.geometry!=='boolean'||typeof model.independent!=='boolean')
      throw Error('Invalid assignment policy');
  }
  private layer(x:Float32Array,y:Float32Array,start:number,activate=true){
    const bias=start+y.length*x.length;
    for(let i=0;i<y.length;i++){
      let a=this.w[bias+i];
      for(let j=0;j<x.length;j++)a+=x[j]*this.w[start++];
      y[i]=activate?Math.tanh(a):a;
    }
    return bias+y.length;
  }
  predict(x:Float32Array){
    if(x.length!==formationInputs*roles||!x.every(Number.isFinite))throw Error('Invalid formation');
    const {independent,geometry,utility}=this.model;
    const f=new Float32Array(body),emb=[],bids=[];
    let k=0;
    for(let i=0;i<roles;i++){
      const features=x.slice(i*formationInputs,(i+1)*formationInputs);
      if(!geometry){features.fill(0,20,26);features[27]=0}
      const a=new Float32Array(code),b=new Float32Array(roles*outcomes);
      k=this.layer(features,f,0);
      k=this.layer(f,a,k);
      k=this.layer(a,b,k,false);
      emb.push(a);bids.push(b);
    }
    const together=new Float32Array(combined),a=new Float32Array(hidden);
    const b=new Float32Array(last),joint=new Float32Array(outcomes);
    for(let j=0;j<combinations;j++){
      const m=order[j];
      if(!independent){
        for(let r=0;r<roles;r++)together.set(emb[m[r]],r*code);
        let t=roles*code;
        for(let u=0;u<roles;u++)for(let v=u+1;v<roles;v++)
          for(let z=0;z<code;z++)together[t++]=emb[m[u]][z]*emb[m[v]][z];
        const p=this.layer(together,a,k);
        const q=this.layer(a,b,p);
        this.layer(b,joint,q,false);
      }
      let value=0;
      for(let z=0;z<outcomes;z++){
        let logit=joint[z];
        for(let r=0;r<roles;r++)logit+=bids[m[r]][r*outcomes+z];
        const prob=1/(1+Math.exp(-logit));
        this.output[j*outcomes+z]=prob;
        value+=utility[z]*prob;
      }
      this.scores[j]=value;
    }
    return this.output;
  }
  probabilities(x:Float32Array,scale=this.model.scale){
    this.predict(x);
    return preference(this.scores,scale);
  }
  pick(x:Float32Array,seed:number,shuffle:number){
    const p=this.probabilities(x);
    let n=draw(roleSeed(seed,shuffle),0,83);
    for(let i=0;i<p.length;i++){
      n-=clip(p[i]);
      if(n<0)return i;
    }
    return p.length-1;
  }
}
