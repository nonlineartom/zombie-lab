import {ownWidth,peerWidth,peerCount,routes,trafficInputs} from './trafficSense.ts';

const first=16,message=12,situation=ownWidth+2*message,hidden=64,code=40;
const channels=5,terms=6;
export const trafficSize=(peerWidth+1)*first+(first+1)*message+(situation+1)*hidden+
  (hidden+1)*code+(code+1)*channels*terms;
const basis=routes.map(([speed,turn])=>{
  const u=(speed-1)/.37,v=turn/.38;
  return Float32Array.of(1,.43*u,.30*v,.24*Math.abs(v),.28*u*u,.16*u*v);
});

// The four neighbours all use the same small MLP. Pool their messages
// before estimating action consequences. No slot number, body identifier,
// layout seed or player control is available to this network.
export class TrafficNet {
  private readonly w:Float32Array;
  private readonly pair=new Float32Array(first);
  private readonly msg=new Float32Array(message);
  private readonly context=new Float32Array(situation);
  private readonly a=new Float32Array(hidden);
  private readonly b=new Float32Array(code);
  private readonly factors=new Float32Array(terms*channels);
  readonly y=new Float32Array(routes.length*channels);
  constructor(weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==trafficSize||!this.w.every(Number.isFinite))throw Error('Invalid traffic model');
  }
  private layer(x:Float32Array,y:Float32Array,k:number,start=0,width=x.length,linear=false){
    const bias=k+y.length*width;
    for(let i=0;i<y.length;i++){
      let s=this.w[bias+i];
      for(let j=0;j<width;j++)s+=this.w[k++]*x[start+j];
      y[i]=linear?s:Math.tanh(s);
    }
    return bias+y.length;
  }
  predict(x:Float32Array){
    if(x.length!==trafficInputs)throw Error('Invalid traffic observation');
    const h=this.context;
    for(let i=0;i<ownWidth;i++)h[i]=x[i];
    h.fill(0,ownWidth);
    for(let i=0;i<peerCount;i++){
      const start=ownWidth+peerWidth*i;
      if(!x[start])continue;
      const j=this.layer(x,this.pair,0,start,peerWidth);
      this.layer(this.pair,this.msg,j);
      for(let c=0;c<message;c++){
        h[ownWidth+c]+=.5*this.msg[c];
        h[ownWidth+message+c]=Math.max(h[ownWidth+message+c],this.msg[c]);
      }
    }
    let k=this.layer(h,this.a,(peerWidth+1)*first+(first+1)*message);
    k=this.layer(this.a,this.b,k);
    this.layer(this.b,this.factors,k,0,code,true);
    k=0;
    for(const row of basis){
      for(let j=0;j<channels;j++){
        let out=0;
        for(let i=0;i<terms;i++)out+=row[i]*this.factors[channels*i+j];
        this.y[k++]=j<3?1/(1+Math.exp(-out)):out;
      }
    }
    return this.y;
  }
}
