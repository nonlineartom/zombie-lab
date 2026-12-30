import type { CrowdAttention } from './crowdAttention.ts';
import { CAPACITY, RETAIN, type Reading, type SoundSignature } from './attentionTracks.ts';
import { HISTORY, WIDTH, RecallNet } from './recallNet.ts';
import type { RenewalNet } from './renewalNet.ts';
import { draw } from './persona.ts';

type Episode={
  key:number; x:number; y:number; signature?:SoundSignature;
  last:number; lastX:number; lastY:number; result:-1|0|1;
  count:number; summary?:Float32Array; renewal?:number;
};
type Listener={id:number; records:Episode[]};
export type RecallOptions={
  plasticity?:number; renewal?:RenewalNet; excitement?:number; joining?:number;
};

function validate(x:number){
  if(!Number.isFinite(x)||x<0||x>1)throw Error('Invalid sound plasticity');
  return x;
}

// Draws are independent of attention profile, pursuit role and physics RNG.
// One third tend to keep falling for it, one third are very responsive.
export function plasticity(seed:number,id:number){
  const band=draw(seed,id,189),u=draw(seed,id,190);
  return band<1/3?.055*u:band<2/3?.27+.25*u:.85+.15*u;
}

function duplicate(r:Reading,e:Episode){
  const a=r.signature,b=e.signature;
  return a&&b&&a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]&&
    (r.x-e.lastX)**2+(r.y-e.lastY)**2<=1.44;
}

// Episodes are personal and bounded. Only direct observations create one.
// Neither the association key nor the owner's id reaches the network.
export class SoundMemory {
  readonly rate:Float32Array;
  readonly expected:Float32Array;
  readonly affinity:Float32Array;
  private readonly renewal?:RenewalNet;
  private excitement:number;
  private joining:number;
  readonly adjustment:Float32Array;
  readonly comparisons:Uint8Array;
  private readonly net:RecallNet;
  private readonly listeners:Listener[];
  private readonly parked=new Map<number,Listener>();
  private readonly overrides=new Map<number,number>();
  private readonly live:(Episode|undefined)[];
  private readonly boundKey:Int32Array;
  private readonly common?:number;
  private seed:number;

  constructor(ids:Uint32Array,net:RecallNet,seed:number,options:RecallOptions={}){
    this.net=net;this.seed=seed;
    if(options.plasticity!==undefined)this.common=validate(options.plasticity);
    const n=ids.length,slots=CAPACITY*n;
    this.rate=new Float32Array(n);this.affinity=new Float32Array(n);
    this.renewal=options.renewal;this.excitement=validate(options.excitement??1);
    this.joining=validate(options.joining??1);
    this.expected=new Float32Array(slots);this.adjustment=new Float32Array(slots);
    this.comparisons=new Uint8Array(slots);
    this.listeners=new Array(n);this.live=new Array(slots);this.boundKey=new Int32Array(slots);
    for(let i=0;i<n;i++)this.replace(i,ids[i]);
  }

  reset(seed:number){
    this.seed=seed;this.parked.clear();
    for(let i=0;i<this.listeners.length;i++){
      this.listeners[i].records.length=0;this.clear(i);
      this.deal(i,this.listeners[i].id);
    }
  }

  private deal(i:number,id:number){
    const rate=this.rate[i]=this.overrides.get(id)??this.common??plasticity(this.seed,id);
    // A skewed distribution leaves a small excitable tail, concentrated
    // among those who put little weight on earlier failures.
    this.affinity[i]=this.renewal?this.excitement*draw(this.seed,id,191)**1.6*(1-rate)**6:0;
  }

  // Change one or both rewards without rewriting personal observations.
  setMotivation(excitement:number,joining:number){
    validate(excitement);validate(joining);
    this.excitement=excitement;this.joining=joining;
    for(let i=0;i<this.listeners.length;i++)this.deal(i,this.listeners[i].id);
  }

  assign(id:number,value?:number){
    if(value===undefined)this.overrides.delete(id);
    else this.overrides.set(id,validate(value));
    const i=this.listeners.findIndex(entry=>entry.id===id);
    if(i>=0)this.deal(i,id);
  }

  replace(i:number,id:number){
    this.clear(i);
    const prev=this.listeners[i];
    if(prev?.id===id)return;
    const next=this.parked.get(id);
    this.parked.delete(id);
    if(prev?.records.length){
      this.parked.set(prev.id,prev);
      if(this.parked.size>Math.max(24,this.listeners.length))
        this.parked.delete(this.parked.keys().next().value!);
    }
    this.listeners[i]=next??{id,records:[]};
    this.deal(i,id);
  }

  clear(i:number){
    for(let k=i*CAPACITY;k<(i+1)*CAPACITY;k++){
      this.live[k]=undefined;this.boundKey[k]=0;
      this.comparisons[k]=this.expected[k]=this.adjustment[k]=0;
    }
  }

  private encode(r:Reading,records:Episode[],time:number){
    let count=0,summary:Float32Array|undefined;
    const a=r.signature,x=this.net.comparison;
    this.renewal?.begin();
    for(const e of records){
      const age=time-e.last;
      if(age<=RETAIN)continue;
      if(age>240||count===HISTORY)break;
      const b=e.signature;
      x[0]=a&&b?1:0;
      for(let d=0;d<3;d++)x[d+1]=a&&b?Math.abs(a[d]-b[d]):0;
      x[4]=Math.min(1,Math.hypot(r.x-e.x,r.y-e.y)/20);
      x[5]=Math.sqrt(age/240);x[6]=+(e.result===-1);x[7]=+(e.result===1);
      this.net.accumulate(summary??=new Float32Array(WIDTH));
      this.renewal?.accumulate(x);
      count++;
    }
    return {count,summary,renewal:count?this.renewal?.probability():undefined};
  }

  hear(i:number,k:number,r:Reading,time:number){
    const records=this.listeners[i].records;
    let e=this.live[k];
    // Same-key pulses and simultaneous matching sensor reports share one
    // encounter. A gap starts a fresh comparison, even with a recycled key.
    // Once an alias is bound it can keep moving with the original even
    // when a later pulse travels farther than the duplicate match radius.
    if(!e||this.boundKey[k]!==r.key||time-e.last>RETAIN){
      e=records.find(old=>time-old.last<=RETAIN&&(old.key===r.key||duplicate(r,old)));
    }
    if(!e){
      e={key:r.key,x:r.x,y:r.y,last:time,lastX:r.x,lastY:r.y,result:0,
        signature:r.signature?[...r.signature]:undefined,...this.encode(r,records,time)};
      records.unshift(e);
      if(records.length>HISTORY+CAPACITY)records.pop();
    }else{
      const j=records.indexOf(e);
      if(j>0){records.splice(j,1);records.unshift(e)}
      e.last=time;e.lastX=r.x;e.lastY=r.y;
    }
    this.boundKey[k]=r.key;
    if(this.live[k]!==e){
      this.live[k]=e;this.comparisons[k]=e.count;
      this.expected[k]=this.adjustment[k]=0;
    }
  }

  outcome(k:number,result:-1|1){
    const e=this.live[k];
    if(!e||(e.result&&e.result!==result))return false;
    e.result=result;
    return true;
  }

  score(i:number,k:number,calls:number,social:number,support:number,features?:Float32Array){
    const episode=this.live[k],z=episode?.summary;
    if(!z)return;
    const output=this.net.score(z,this.rate[i],calls,social,support);
    if(this.renewal&&episode.renewal!==undefined&&features){
      const extra=this.renewal.score(episode.renewal,this.affinity[i],calls,social*this.joining,
        features[5],features[4],features[2],features[3]);
      output[0]+=extra[0];output[1]+=extra[1];
    }
    this.expected[k]=output[2];this.adjustment[k]=output[0];
    return output;
  }
}

// Attach before the first sound. Existing attention and all default scenes
// are independent of this module unless a host explicitly opts in.
export function attachRecall(a:CrowdAttention,weights:unknown,seed:number,options?:RecallOptions){
  return a.recall=new SoundMemory(a.id,new RecallNet(weights),seed,options);
}
