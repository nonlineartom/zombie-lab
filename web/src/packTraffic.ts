import {TrafficNet} from './trafficNet.ts';
import {TrafficSense,adjust,extent,duration,routes} from './trafficSense.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {Rect} from './crowdFlow.ts';

export interface Caution {
  risk:number; margin:number; gain:number; push:number;
}
export interface TrafficModel {weights:readonly number[];profile:Caution}
const appetite=[.91,.77,1.12,1.22];

// A 0.8 second commitment avoids the jitter of changing sides every tick.
// Reconsider immediately on a fall. Near contact defer to the attack.
export class PackTraffic{
  private readonly net:TrafficNet;
  private readonly view:TrafficSense;
  private countdown=0;
  readonly choice:Uint8Array;
  readonly throttle:Float32Array;
  readonly danger:Float32Array;
  profile:Caution;
  constructor(n:number,blocks:readonly Rect[],width:number,height:number,model:TrafficModel){
    this.net=new TrafficNet(model.weights);
    this.view=new TrafficSense(blocks,width,height);
    this.choice=new Uint8Array(n);
    this.danger=new Float32Array(n);
    this.throttle=new Float32Array(n).fill(1);
    this.profile=model.profile;
    this.use(model.profile);
  }
  use(profile:Caution){
    const {risk,margin,gain,push}=profile;
    if(![risk,margin,gain,push].every(Number.isFinite)||risk<0||margin<0||gain<0||gain>1||push<0)
      throw Error('Invalid traffic settings');
    this.profile=profile;
  }
  reset(){
    this.countdown=0;
    this.choice.fill(0);this.danger.fill(0);this.throttle.fill(1);
  }
  clear(i:number){this.choice[i]=0;this.throttle[i]=1;this.danger[i]=0}
  update(m:PhysicalHunt,actors:Actor[],sims:Sim[],traits:Traits[],p:Motion){
    const {risk,margin,gain,push}=this.profile;
    for(let i=0;i<actors.length;i++){
      const a=actors[i],amount=extent(i,a,sims[i],p,m);
      if(!amount){this.clear(i);continue}
      if(!this.countdown){
        // Request the unmodified pace so the previous action cannot
        // influence the current entry through a stale multiplier.
        this.throttle[i]=1;
        const t=traits[i],pace=m.pace(i,t.values.speed,t.ranges.speed![1]);
        const x=this.view.read(i,actors,sims,t,p,m,pace);
        const y=this.net.predict(x),penalty=risk*appetite[m.roles[i]];
        this.danger[i]=y[0];
        let best=-Infinity,route=0;
        for(let j=0;j<routes.length;j++){
          const k=5*j;
          // Estimate movement, reaching the inner ring on our feet and
          // losing balance. Pay a cost to change course, especially to run.
          const value=y[k+3]+.19*y[k+2]-penalty*(y[k]+.65*y[k+1])-
            (j===0?0:margin+(j===2?push:0));
          if(value>best){route=j;best=value}
        }
        this.choice[i]=route;
      }
      this.throttle[i]=adjust(m,i,this.choice[i],amount*gain);
    }
    this.countdown=(this.countdown+1)%duration;
  }
}
