import {windowSteps,type RushWindow} from './rushWindow.ts';
import {visible} from './approach.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Rect} from './crowdFlow.ts';

// Diagnostic only. Compare two non-overlapping 0.8 s displacements.
// Measure at the 5 Hz sense boundary. No requested speeds or predicted
// positions here, and none of these values go back into the controller.
export class SurgeTrace{
  private readonly blocks:readonly Rect[];
  private readonly history:Float64Array;
  private readonly ok:Uint8Array;
  private frame=0;
  private readonly pickedAt:Int32Array;
  private readonly picked:Uint8Array;
  readonly eligible:Uint8Array;
  readonly rising:Uint8Array;
  readonly near:Int16Array;
  readonly speed:Float32Array;
  readonly advance:Float32Array;
  readonly change:Float32Array;
  constructor(n:number,blocks:readonly Rect[]){
    this.blocks=blocks;
    this.pickedAt=new Int32Array(n).fill(-1);this.picked=new Uint8Array(n);
    this.history=new Float64Array(16*n);this.ok=new Uint8Array(n);
    this.eligible=new Uint8Array(n);this.rising=new Uint8Array(n);
    this.near=new Int16Array(n).fill(-1);
    this.speed=new Float32Array(n);this.advance=new Float32Array(n);this.change=new Float32Array(n);
  }
  reset(){
    this.pickedAt.fill(-1);this.picked.fill(0);
    this.frame=0;this.ok.fill(0);this.eligible.fill(0);this.rising.fill(0);this.near.fill(-1);
    this.speed.fill(0);this.advance.fill(0);this.change.fill(0);
  }
  // The countdown decrements on the selection step. A withdrawal on a
  // later step must not overwrite the response that was actually chosen.
  observeChoices(ms:number,window:RushWindow){
    for(let i=0;i<this.picked.length;i++){
      if(window.remaining[i]!==windowSteps-1)continue;
      this.pickedAt[i]=ms;this.picked[i]=window.choices[i];
    }
  }
  choices(){return {ms:this.pickedAt.slice(),action:this.picked.slice()}}
  snapshot(){
    const {rising,near}=this,pairs:number[]=[];
    for(let i=0;i<near.length;i++){
      const j=near[i];
      if(rising[i]&&j>=0&&rising[j]&&(j>i||near[j]!==i))pairs.push(i,j);
    }
    const speed=Float32Array.from(this.speed,(v,i)=>this.eligible[i]?v:-1);
    return {rising:rising.slice(),pairs,speed};
  }
  sample(actors:Actor[],sims:Sim[],p:Motion){
    const {ok,history:x,eligible,rising,near}=this,n=actors.length;
    const prior=2*n*(this.frame%8),middle=2*n*((this.frame+4)%8);
    this.frame++;
    for(let i=0;i<n;i++){
      const z=actors[i],dx=p.x-z.x,dy=p.y-z.y,r=Math.hypot(dx,dy);
      const a=prior+2*i,b=middle+2*i;
      const free=z.up&&!z.crawler&&!z.touching&&sims[i].out===0&&r>1.86;
      ok[i]=free?Math.min(9,ok[i]+1):0;
      eligible[i]=+(ok[i]>=9);
      near[i]=-1;rising[i]=0;
      this.speed[i]=this.advance[i]=this.change[i]=0;
      if(eligible[i]){
        const vx=(z.x-x[b])/.8,vy=(z.y-x[b+1])/.8;
        const speed=Math.hypot(vx,vy),advance=(vx*dx+vy*dy)/r;
        const change=speed-Math.hypot(x[b]-x[a],x[b+1]-x[a+1])/.8;
        this.speed[i]=speed;this.advance[i]=advance;this.change[i]=change;
        rising[i]=+(speed>.62&&change>.22&&advance>.42);
      }
      x[a]=z.x;x[a+1]=z.y;
    }
    for(let i=0;i<n;i++)if(eligible[i]){
      const z=actors[i];
      let best=9;
      for(let j=0;j<n;j++)if(j!==i&&eligible[j]){
        const a=actors[j],d=(a.x-z.x)**2+(a.y-z.y)**2;
        if(d<best&&visible(z,a,this.blocks)){best=d;near[i]=j}
      }
    }
  }
}
