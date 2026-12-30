import type {Hunt} from './hunt.ts';
import type {SwarmFlock} from './swarmFlock.ts';
import type {SwarmWaves} from './swarmWaves.ts';

// The older wave controller holds walkers back until its alert threshold.
// Learn when to join a rush and how hard to pursue using measurements of
// the reduced bodies themselves. No change to travel, collision or stride.
const width=16;
export const rallySize=2*width;
const sat=(v:number)=>Math.max(0,Math.min(1,v));
const logistic=(v:number)=>1/(1+Math.exp(-v));
export class Rally {
  readonly w:Float32Array;
  readonly ready:Float32Array;
  private readonly x=new Float32Array(width);
  constructor(n:number,weights:readonly number[]){
    this.ready=new Float32Array(n);
    this.w=Float32Array.from(weights);
    if(this.w.length!==rallySize||!this.w.every(Number.isFinite))throw Error('Invalid rally network');
  }
  run(i:number,m:Hunt,f:SwarmFlock,w:SwarmWaves,nominal:number){
    const x=this.x;
    x[0]=1;x[1]=m.effort[i];x[2]=m.heard[i];x[3]=m.stamina[i];
    x[4]=this.ready[i];x[5]=f.confidence[i];x[6]=f.seen[i];
    x[7]=f.pressure[i];x[8]=sat(f.density[i]*3);
    x[9]=w.sound[i];x[10]=w.drive[i];x[11]=nominal-.6;
    for(let j=0;j<4;j++)x[12+j]=+(m.roles[i]===j);
    let a=0,b=0;
    for(let j=0;j<width;j++){
      a+=this.w[j]*x[j];
      b+=this.w[width+j]*x[j];
    }
    const alert=logistic(a);
    const ready=this.ready[i]+=(alert-this.ready[i])*(alert>this.ready[i]?.61:.24);
    // In the absence of news a walker can still get restless, but only
    // follows the local search heading. Near a crush the wave keeps priority.
    const signal=sat(f.confidence[i]*1.5+w.sound[i]+m.heard[i]);
    const drive=ready*(.39+.61*signal)*(1-.8*f.pressure[i]);
    const request=.25+1.58*logistic(b);
    w.pace[i]+=drive*(request-w.pace[i]);
  }
}
