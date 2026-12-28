import { SwarmNet } from './swarmNet.ts';
import { feverWeights } from './feverWeights.ts';

const sat=(v:number)=>Math.max(0,Math.min(1,v));

// A small gating network over four frozen experts. Every body carries
// continuous proportions of all four. The packet exposes only the strongest
// one for colouring. A change of colour has no physical effect of its own.
export class Fever {
  readonly net=new SwarmNet(feverWeights);
  readonly weights:Float32Array;
  readonly dominant:Uint8Array;
  readonly exposure:Float32Array;
  private readonly received:Float32Array;
  private readonly strength:Float32Array;
  private readonly momentum:Float32Array;
  private readonly out=new Float32Array(5);
  constructor(n:number){
    this.weights=new Float32Array(4*n);this.dominant=new Uint8Array(n);
    this.received=new Float32Array(4*n);this.strength=new Float32Array(n);
    this.momentum=new Float32Array(n);this.exposure=new Float32Array(n);
  }
  adopt(i:number,type:number){
    this.begin(i);
    this.dominant[i]=type;this.momentum[i]=this.exposure[i]=0;
    this.weights.fill(0,4*i,4*i+4);this.weights[4*i+type]=1;
  }
  begin(i:number){
    this.received.fill(0,4*i,4*i+4);this.strength[i]=0;
  }
  // Body language at shoulder range. Closing speed, body size and
  // committed weight determine which encounters carry the most influence.
  // Only unobstructed neighbours admitted by the sensory pass reach here.
  peer(i:number,j:number,gap:number,closing:number,radius:number,brace:number){
    if(gap>=.42)return;
    const near=sat((.42-gap)*2.72);
    const q=near*near*(.31+sat(closing*1.4)+.38*sat(.5+.5*brace))*Math.min(1.6,radius/.33);
    this.strength[i]+=q;
    for(let k=0;k<4;k++)this.received[4*i+k]+=q*this.weights[4*j+k];
  }
  blend(i:number,home:number,obs:Float32Array,experts:SwarmNet[],gain:number){
    const q=this.strength[i],inv=q>0?1/q:0,h=4*i;
    const w=this.weights,m=this.received,net=this.net,b=net.obs;
    b.set(obs);
    const exposure=this.exposure[i]=sat(q);
    b[1]=exposure*2-1;b[3]=this.momentum[i];b[10]=w[h+home]*2-1;
    for(let k=0;k<4;k++)b[11+k]=(m[h+k]*inv-w[h+k])*exposure;
    const a=net.run();
    // Zero weights are the fixed-mix control, including at a hard impact.
    // The learned response determines susceptibility and persistence.
    const pressure=sat(.5+.5*obs[5]),coupling=sat(gain*exposure*(.42+.58*pressure));
    const impulse=a[0]*coupling;
    const memory=this.momentum[i]+=(impulse-this.momentum[i])*(.61+.33*a[1]);
    const adopt=inv?Math.min(.46,.44*Math.max(0,memory)*coupling+.16*Math.max(0,impulse)):0;
    const restore=.034*(1+a[2])*(1-exposure);
    let most=-1,big=0;
    for(let k=0;k<4;k++){
      const v=w[h+k]*(1-adopt)+m[h+k]*inv*adopt;
      const amount=w[h+k]=v*(1-restore)+(k===home?restore:0);
      if(amount>big){big=amount;most=k}
    }
    this.dominant[i]=most;
    const out=this.out;out.fill(0);
    let sum=0;
    for(let k=0;k<4;k++){
      const amount=w[h+k];if(amount<.002)continue;
      const expert=experts[k];expert.obs.set(obs);
      const act=expert.run();sum+=amount;
      for(let j=0;j<5;j++)out[j]+=act[j]*amount;
    }
    for(let j=0;j<5;j++)out[j]/=sum;
    // Resistance and arousal still go through the ordinary foot and
    // contact solver. Neither output can displace a resting body.
    const brace=out[3],voice=out[4];
    out[3]+=coupling*a[3]*(1-Math.abs(brace));
    out[4]+=coupling*a[4]*(1-Math.abs(voice));
    return out;
  }
}
