import type {PhysicalHunt} from './huntPhysical.ts';

// Mirror symmetry is built into the network. Even inputs control pace and
// two gates, odd inputs choose a signed turn for each gate. Reflecting the
// scene swaps left and right without changing who speeds up or hangs back.
const even=20,odd=12;
export const pincerSize=3*even+2*odd;
const unit=(x:number)=>Math.max(0,Math.min(1,x));

export class Pincer {
  readonly w:Float32Array;
  readonly drive:Float32Array;
  readonly turn:Float32Array;
  private readonly x=new Float32Array(even);
  private readonly d=new Float32Array(odd);
  private mask=15;
  constructor(n:number,w:readonly number[],mask=15){
    this.setRoles(mask);
    if(w.length!==pincerSize||!w.every(Number.isFinite))throw Error('Invalid pack gates');
    this.w=Float32Array.from(w);
    this.drive=new Float32Array(n);
    this.turn=new Float32Array(n);
  }
  setRoles(mask:number){
    if(!Number.isInteger(mask)||mask<0||mask>15)throw Error('Invalid flanking roles');
    this.mask=mask;
  }
  clear(i:number){this.drive[i]=this.turn[i]=0}
  sense(i:number,o:Float32Array,m:PhysicalHunt,r:number){
    if(!(this.mask&(1<<m.roles[i]))){this.clear(i);return}
    const f=m.flock,near=unit((r-1.28)/.86)*unit((5.9-r)/1.6);
    let ally=0;
    for(let j=40;j<48;j++)ally=Math.max(ally,o[j]);
    const crowd=unit(Math.max(f.density[i]*24,m.heard[i]*3,ally));
    const gain=o[0]*near*crowd;
    if(!gain){this.clear(i);return}
    const {w,x,d}=this;
    x[0]=1;x[1]=unit((4-r)*.5);x[2]=m.effort[i];x[3]=m.heard[i];
    x[4]=m.stamina[i];x[5]=unit(4*m.risk[i]);x[6]=o[21];x[7]=unit(f.density[i]*8);
    x[8]=o[4];x[9]=o[6];x[10]=o[2];x[11]=Math.abs(o[3]);
    x[12]=ally;x[13]=o[44];x[14]=o[22];x[15]=1-o[32];
    for(let j=0;j<4;j++)x[16+j]=+(m.roles[i]===j);
    d[0]=m.angle[i];d[1]=o[23];d[2]=o[3];d[3]=o[5];d[4]=o[7];
    for(let j=0;j<3;j++){
      d[5+j]=o[47-j]-o[41+j]; // open side at the target
      d[8+j]=o[33+j]-o[39-j]; // wall at an exit
    }
    d[11]=(o[25]+o[26]-o[31]-o[30])*.5;
    let speed=0,g=0,h=0,a=0,b=0;
    for(let j=0;j<even;j++){
      speed+=w[j]*x[j];
      g+=w[even+j]*x[j];
      h+=w[2*even+j]*x[j];
    }
    for(let j=0;j<odd;j++){
      a+=w[3*even+j]*d[j];b+=w[3*even+odd+j]*d[j];
    }
    this.drive[i]=gain*Math.tanh(speed);
    this.turn[i]=.39*gain*(Math.tanh(a)/(1+Math.exp(-g))+Math.tanh(b)/(1+Math.exp(-h)));
    m.angle[i]+=this.turn[i];
  }
}
