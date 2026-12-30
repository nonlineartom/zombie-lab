import { HIDDEN, type AttentionModel } from './attentionModel.ts';

// Each stream owns its own GRU state. Keys are local association handles.
// Independent sensors may declare different nonzero provenance values.
// Normalised tone, roughness and cadence estimated by the listener's sensor.
export type SoundSignature=readonly [number,number,number];
export type Reading = {
  key:number; x:number; y:number; level:number; origin?:number; signature?:SoundSignature;
};
export const CAPACITY=3;
export const RETAIN=2.4;

export class AttentionTracks {
  readonly key:Int32Array;
  readonly x:Float32Array;
  readonly y:Float32Array;
  readonly level:Float32Array;
  private readonly origin:Uint32Array;
  private readonly stamp:Float64Array;
  private readonly fresh:Uint8Array;
  private readonly checked:Uint8Array;
  private readonly rejected:Uint8Array;
  private readonly known:Uint8Array;
  private readonly gap:Uint8Array;
  private readonly priorX:Float32Array;
  private readonly priorY:Float32Array;
  private readonly dx:Float32Array;
  private readonly dy:Float32Array;
  private readonly hidden:Float32Array;

  constructor(n:number){
    const count=n*CAPACITY,f=()=>new Float32Array(count);
    this.key=new Int32Array(count);this.origin=new Uint32Array(count);
    this.x=f();this.y=f();this.level=f();this.priorX=f();this.priorY=f();
    this.dx=f();this.dy=f();this.stamp=new Float64Array(count);
    this.fresh=new Uint8Array(count);this.checked=new Uint8Array(count);
    this.rejected=new Uint8Array(count);this.known=new Uint8Array(count);this.gap=new Uint8Array(count);
    this.hidden=new Float32Array(count*HIDDEN);
  }

  clear(i:number){this.key.fill(0,i*CAPACITY,(i+1)*CAPACITY)}

  // When all slots are occupied, displace the stalest report. At equal
  // times keep the loudest. Multiple same-key readings coalesce per look.
  hear(i:number,r:Reading,time:number){
    const {key,x,y,level,origin=0}=r;
    if(!Number.isInteger(key)||key<1||key>0x7fffffff||!Number.isInteger(origin)||
       origin<0||origin>0xffffffff||!Number.isFinite(Math.fround(x))||
       !Number.isFinite(Math.fround(y))||!(level>0&&level<=1))throw Error('Bad local reading');
    const s=r.signature;
    if(s!==undefined&&(!Array.isArray(s)||s.length!==3||
      ![s[0],s[1],s[2]].every(v=>Number.isFinite(v)&&v>=0&&v<=1)))throw Error('Bad sound signature');
    const begin=i*CAPACITY,end=begin+CAPACITY;
    let slot=begin,free=-1;
    for(let k=begin;k<end;k++){
      if(this.key[k]===key){slot=k;break}
      if(!this.key[k])free=k;
      if(this.stamp[k]<this.stamp[slot]||
        (this.stamp[k]===this.stamp[slot]&&this.level[k]<this.level[slot]))slot=k;
    }
    if(this.key[slot]!==key&&free>=0)slot=free;
    if(this.key[slot]!==key&&this.key[slot]&&this.stamp[slot]===time&&this.level[slot]>=level)return;
    if(this.key[slot]!==key || time-this.stamp[slot]>RETAIN){
      this.hidden.fill(0,slot*HIDDEN,(slot+1)*HIDDEN);
      this.gap[slot]=this.known[slot]=this.checked[slot]=this.rejected[slot]=0;
      this.dx[slot]=this.dy[slot]=0;
    }
    this.key[slot]=key;this.origin[slot]=origin;this.x[slot]=x;this.y[slot]=y;
    this.level[slot]=level;this.fresh[slot]=1;this.stamp[slot]=time;
    return slot;
  }

  find(i:number,key:number,time:number){
    for(let k=i*CAPACITY;k<(i+1)*CAPACITY;k++){
      if(key>0&&this.key[k]===key&&time-this.stamp[k]<=RETAIN)return k;
    }
    return -1;
  }

  reject(i:number,key:number){
    for(let k=i*CAPACITY;k<(i+1)*CAPACITY;k++){
      if(this.key[k]===key&&key>0){this.checked[k]=this.rejected[k]=1;return true}
    }
    return false;
  }

  expire(i:number,time:number){
    for(let k=i*CAPACITY;k<(i+1)*CAPACITY;k++){
      if(time-this.stamp[k]>RETAIN)this.key[k]=0;
    }
  }

  corroborated(k:number,time:number){
    if(this.rejected[k]||!this.origin[k]||time-this.stamp[k]>.65)return 0;
    const start=k-k%CAPACITY;
    for(let j=start;j<start+CAPACITY;j++){
      if(!this.key[j]||this.rejected[j]||!this.origin[j]||this.origin[j]===this.origin[k]||time-this.stamp[j]>.65)continue;
      const dx=this.x[k]-this.x[j],dy=this.y[k]-this.y[j];
      if(dx*dx+dy*dy<2.25)return 1;
    }
    return 0;
  }

  observe(k:number,net:AttentionModel){
    const s=net.sensor,pulse=this.fresh[k],pair=pulse*this.known[k];
    s[0]=pulse;s[1]=pulse*this.level[k];s[2]=pair;s[3]=s[4]=0;s[5]=this.checked[k];
    if(pair){
      const u=this.x[k]-this.priorX[k],v=this.y[k]-this.priorY[k];
      const a=this.dx[k],b=this.dy[k],length=Math.hypot(u,v);
      s[3]=Math.min(1,length/(1+this.gap[k]));
      s[4]=(a*u+b*v)/(.04+length*Math.hypot(a,b));
      this.dx[k]=u;this.dy[k]=v;
    }
    if(pulse){
      this.known[k]=1;this.gap[k]=0;
      this.priorX[k]=this.x[k];this.priorY[k]=this.y[k];
    }else this.gap[k]++;
    this.fresh[k]=this.checked[k]=0;
    return net.observe(this.hidden,k*HIDDEN);
  }
}
