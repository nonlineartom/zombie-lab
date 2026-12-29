import type {PhysicalHunt} from './huntPhysical.ts';
import type {Sim} from './sim.ts';

// Two small motor gates trained on full 11-body chases. The graph policy
// supplies intent, the pose forecast supplies risk. Credit is shared over
// the pack. Only local measurements are available at decision time.
const width=18;
export const strideSize=width*2;
const unit=(x:number)=>Math.max(0,Math.min(1,x));
const signed=(x:number)=>Math.max(-1,Math.min(1,x));
export class Stride {
  private readonly x=new Float32Array(width);
  readonly w:Float32Array;
  readonly drive:Float32Array;
  readonly space:Float32Array;
  constructor(n:number,w:readonly number[]){
    if(w.length!==strideSize||!w.every(Number.isFinite))throw Error('Invalid stride gates');
    this.w=Float32Array.from(w);
    this.drive=new Float32Array(n);
    this.space=new Float32Array(n);
  }
  clear(i:number){this.drive[i]=this.space[i]=0}
  sense(i:number,s:Sim,o:Float32Array,m:PhysicalHunt){
    const x=this.x,f=m.flock;
    // Bias, approach, pressure, readiness, physical limits and intent.
    x[0]=1;x[1]=o[0]*unit(-o[1]*3);x[2]=1-o[0];
    x[3]=o[21];x[4]=unit(f.density[i]*3);
    x[5]=unit(4*m.risk[i]);x[6]=1-unit(o[6]);
    x[7]=signed(2.5*(o[18]-.72));x[8]=unit((.93-Math.min(o[16],o[17]))*3);
    x[9]=signed((s.standingHead-1.7)*2.6);
    x[10]=signed(Math.log(s.totalMass/70));
    x[11]=signed(2*(m.effort[i]-.6));x[12]=o[4];x[13]=m.heard[i];
    for(let j=0;j<4;j++)x[14+j]=+(m.roles[i]===j);
    let throttle=0,gap=0;
    for(let j=0;j<width;j++){
      throttle+=this.w[j]*x[j];
      gap+=this.w[j+width]*x[j];
    }
    this.drive[i]=Math.tanh(throttle);
    this.space[i]=Math.tanh(gap);
    // Add room on the side that is already clearer. Make no change to
    // obstacle routing, collision, joint strength or the last metre.
    m.angle[i]+=o[0]*.51*this.space[i]*o[23]*unit((o[1]+.47)*4);
  }
}
