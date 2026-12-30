import type {PhysicalHunt} from './huntPhysical.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';

// Two recurrent amplitude gates on the district oscillator. The first
// governs acceleration into a gap, the second how far to ease off.
// Neither can raise the top speed allowed by the traffic controller.
const width=18;
export const surgeSize=2*width;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const limit=(x:number)=>Math.max(-1,Math.min(1,x));

export class SurgeGate{
  window?:import('./rushWindow.ts').RushWindow;
  readonly weights:Float32Array;
  readonly scale:Float32Array;
  private readonly ceiling:Float64Array;
  private readonly x=new Float32Array(width);
  // Traffic asks for the ordinary pace during sensing.
  enabled=false;
  constructor(n:number,w:readonly number[]){
    this.weights=Float32Array.from(w);
    if(this.weights.length!==surgeSize||!this.weights.every(Number.isFinite))throw Error('Invalid surge gates');
    this.scale=new Float32Array(n);this.ceiling=new Float64Array(n);
  }
  reset(){this.window?.reset();this.scale.fill(0);this.ceiling.fill(0);this.enabled=false}
  clear(i:number){this.scale[i]=this.ceiling[i]=0}
  update(m:PhysicalHunt,actors:Actor[],sims:Sim[],traits:Traits[],p:Motion){
    this.enabled=false;
    const {x,weights:w}=this;
    const {flock:f,pulse}=m;
    if(!pulse){this.reset();return}
    for(let i=0;i<actors.length;i++){
      const z=actors[i],s=sims[i];
      if(!z.up||z.crawler||z.touching||s.out>0||!f.seen[i]){this.clear(i);continue}
      const dx=p.x-z.x,dy=p.y-z.y,d=Math.hypot(dx,dy);
      const throttle=m.traffic?.throttle[i]??1;
      const risk=m.risk[i],room=clamp((d-1.95)*1.25)*clamp(1.2-3*risk)*clamp(2*throttle-1);
      if(!room){this.clear(i);continue}
      const t=traits[i],top=t.ranges.speed![1],rhythm=pulse.pace[i]-1;
      this.ceiling[i]=Math.min(1,throttle)*top;
      const base=m.pace(i,t.values.speed,top);
      x[0]=1;x[1]=limit((d-5)/3);x[2]=limit(top-1);
      x[3]=clamp(base/Math.max(.05,top));
      x[4]=limit((z.vx*dx+z.vy*dy)/d);x[5]=clamp(Math.abs(z.vy*dx-z.vx*dy)/d);
      x[6]=clamp(5*risk);x[7]=clamp(2*(1-throttle));
      x[8]=clamp(3*(1-s.pelvisR()[8]));x[9]=clamp(f.density[i]*4.5);
      x[10]=clamp(f.pressure[i]);x[11]=m.heard[i];
      x[12]=pulse.sin[i];x[13]=this.scale[i];
      for(let j=0;j<4;j++)x[14+j]=+(m.roles[i]===j);
      const start=rhythm>0?0:width;
      let logit=0;
      for(let j=0;j<width;j++)logit+=x[j]*w[start+j];
      this.scale[i]=room*rhythm/(1+Math.exp(-logit));
    }
    this.window?.apply(m,actors,sims,traits,p,this.scale);
    this.enabled=true;
  }
  pace(i:number,base:number){
    if(!this.enabled)return base;
    const g=this.scale[i];
    return g>0?base+g*Math.max(0,this.ceiling[i]-base):base*(1+g);
  }
}
