import {draw} from './persona.ts';
import type {Hunt} from './hunt.ts';
import type {SwarmFlock} from './swarmFlock.ts';

// Coupled neural oscillators. Each walker has its own rate and phase.
// Visible neighbours pass a point on the unit circle, never their goal.
// The learned heads control rate, attraction or repulsion and amplitude.
const width=20;
export const pulseSize=width*3;
const sat=(v:number)=>Math.min(1,Math.max(0,v));
const full=2*Math.PI;

export class PackPulse{
  private readonly w:Float32Array;
  private readonly natural:Float32Array;
  private readonly phase:Float64Array;
  private readonly obs=new Float32Array(width);
  private readonly mass:Float64Array;
  private readonly real:Float64Array;
  private readonly imag:Float64Array;
  readonly cos:Float32Array;
  readonly sin:Float32Array;
  readonly pace:Float32Array;
  // Zeroing only the phase messages retains calls and sensory input.
  coupling=1;
  constructor(n:number,weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==pulseSize||!this.w.every(Number.isFinite))throw Error('Invalid pack pulse');
    this.natural=new Float32Array(n);
    this.phase=new Float64Array(n);this.cos=new Float32Array(n);this.sin=new Float32Array(n);
    // Accumulate in double precision. Rounding after every sender can
    // make two otherwise identical neighbourhoods depend on visit order.
    this.real=new Float64Array(n);this.imag=new Float64Array(n);this.mass=new Float64Array(n);
    this.pace=new Float32Array(n).fill(1);
  }
  replace(i:number,seed:number,id:number){
    this.natural[i]=1.49+.76*draw(seed,id,312579);
    this.set(i,full*draw(seed,id,312580));
    this.rest(i);
  }
  rest(i:number){this.begin(i);this.pace[i]=1}
  begin(i:number){this.mass[i]=this.real[i]=this.imag[i]=0}
  peer(i:number,j:number,weight:number,call:number){
    const w=weight*(.5+call);
    this.mass[i]+=w;this.real[i]+=w*this.cos[j];this.imag[i]+=w*this.sin[j];
  }
  private set(i:number,angle:number){
    this.phase[i]=angle%full;this.cos[i]=Math.cos(angle);this.sin[i]=Math.sin(angle);
  }
  step(i:number,m:Hunt,f:SwarmFlock,motion:Float32Array){
    const {obs:x,w}=this,c=this.cos[i],s=this.sin[i];
    const inv=this.coupling/Math.max(.65,this.mass[i]);
    // The cosine and sine of the phase difference remain continuous
    // when crossing the wrap point. Distant neighbours have less pull.
    const along=(this.real[i]*c+this.imag[i]*s)*inv;
    const lead=(this.imag[i]*c-this.real[i]*s)*inv;
    x[0]=1;x[1]=c;x[2]=s;x[3]=along;x[4]=lead;
    x[5]=motion[10];x[6]=f.confidence[i];x[7]=f.seen[i];x[8]=f.pressure[i];
    x[9]=m.effort[i];x[10]=m.call[i];x[11]=m.heard[i];x[12]=m.stamina[i];
    x[13]=motion[2];x[14]=motion[13];x[15]=motion[16];
    for(let j=0;j<4;j++)x[16+j]=+(m.roles[i]===j);
    let rate=0,pull=0,level=0;
    for(let j=0;j<width;j++){
      rate+=w[j]*x[j];pull+=w[j+width]*x[j];level+=w[j+2*width]*x[j];
    }
    const speed=this.natural[i]+.64*Math.tanh(rate)+1.65*lead*Math.tanh(pull);
    this.set(i,this.phase[i]+.2*Math.max(.35,speed));
    // Bound the request before the learned travel controller. Crowd
    // pressure damps surges. A close, visible lunge always has priority.
    const amp=(.32+.68*sat(f.confidence[i]+m.heard[i]))*(1-.78*sat(f.pressure[i]))/(1+Math.exp(-level));
    this.pace[i]=1+amp*(.76*Math.tanh(2*this.cos[i])+.15);
  }
}
