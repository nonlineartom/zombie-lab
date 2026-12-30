import {PackPulse} from './packPulse.ts';
import {Rally} from './rally.ts';
import {HuntNet} from './huntNet.ts';
import {draw, letters, persona, roleSeed, type Temperament} from './persona.ts';
import type {SwarmFlock, FlockBodies} from './swarmFlock.ts';

export interface HuntConfig {
  steering: readonly number[];
  attack?: readonly number[];
  approach?: readonly number[];
  pincer?: readonly number[];
  flankers?:number;
  formation?:import('./formationNet.ts').FormationModel;
  traffic?: import('./packTraffic.ts').TrafficModel;
  stride?: readonly number[];
  trail?: readonly number[];
  search?: readonly number[];
  sight?: boolean;
  styles?:import('./lunge.ts').AttackStyles;
  lunges?: Readonly<Record<string,readonly number[]>>;
  rally?: readonly number[];
  pulse?:readonly number[];
  surgeGate?:readonly number[];
  rushPolicy?:import('./windowNet.ts').WindowPolicy;
  rhythm?:boolean;
  soloTiming?:boolean;
  strike?: import('./strike.ts').StrikeOptions;
  rush?: import('./policy.ts').PolicyBundle;
  dash?: import('./policy.ts').PolicyBundle;
  mix?: Temperament;
  lineup?:string;
  shuffle?: number;
  quiet?: boolean;
}
const clamp = (x:number) => Math.max(0,Math.min(1,x));
const signed = (x:number) => Math.max(-1,Math.min(1,x));

// All meanings are local to one agent. A call carries only intensity.
// The flock's existing 3 m occlusion test also applies to calls. Sampling
// finishes before updating senders, so no one sees their own signal echoed.
export class Hunt {
  readonly net:HuntNet;
  readonly rally?:Rally;
  private readonly oscillator?:PackPulse;
  pulse?:PackPulse;
  readonly config:HuntConfig;
  readonly roles:Uint8Array;
  readonly effort:Float32Array;
  readonly angle:Float32Array;
  readonly call:Float32Array;
  readonly heard:Float32Array;
  readonly outside:Float32Array;
  readonly stamina:Float32Array;
  private readonly intent:Float32Array;
  private readonly bold:Float32Array;
  private readonly side:Float32Array;
  private readonly impulse:Float32Array;
  private readonly identity:Uint32Array;
  private readonly sample:Uint32Array;
  private readonly start:number;
  private seed=0;

  constructor(count:number,config:HuntConfig,start=0,reduced=false) {
    this.config=config;
    if(config.rally)this.rally=new Rally(count,config.rally);
    if((reduced||config.surgeGate)&&config.pulse)this.oscillator=new PackPulse(count,config.pulse);
    this.net=new HuntNet(count,config.steering);
    this.roles=new Uint8Array(count);
    this.identity=new Uint32Array(count);
    this.sample=new Uint32Array(count);
    this.start=start;
    const f=()=>new Float32Array(count);
    this.effort=f();this.angle=f();this.call=f();this.heard=f();this.outside=f();
    this.intent=f();this.stamina=f();this.bold=f();this.side=f();this.impulse=f();
  }
  reset(seed:number){
    this.seed=roleSeed(seed,this.config.shuffle);
    this.pulse=this.config.rhythm?this.oscillator:undefined;
    if(this.pulse&&this.config.surgeGate)this.pulse.coupling=this.config.soloTiming?0:1;
    for(let i=0;i<this.roles.length;i++)this.replace(i,this.start+i);
  }
  replace(i:number,id:number){
    this.identity[i]=id;
    this.pulse?.replace(i,this.seed,id);
    this.roles[i]=persona(this.seed,id,this.config.mix);
    this.sample[i]=0;
    this.side[i]=draw(this.seed,id,4)<.5?-1:1;
    this.bold[i]=2*draw(this.seed,id,5)-1;
    this.impulse[i]=2*draw(this.seed,id,6)-1;
    this.stamina[i]=.45+.55*draw(this.seed,id,7);
    this.rest(i);
  }
  // A wild start draws uneven groups in space. Only the draw changes.
  // Movement, sensing and combat still use the same four trained roles.
  patches(patch:Uint16Array,lone:Uint8Array){
    if(this.config.mix!=='wild')return;
    for(let i=0;i<this.roles.length;i++){
      if(lone[i])continue;
      const key=patch[i],cohesion=.45+draw(this.seed,key,21)*.44;
      if(draw(this.seed,this.identity[i],22)<cohesion)this.roles[i]=persona(this.seed,key);
    }
  }
  clusters(actors:readonly {x:number;y:number}[]){
    if(this.config.mix!=='wild'||actors.length<4)return;
    // Farthest point sampling seeds four separate neighbourhoods in the
    // yard. Each has one guaranteed leader. The others may follow the
    // local temperament or retain their independent initial preference.
    const d=new Float32Array(actors.length).fill(Infinity);
    const group=new Uint8Array(actors.length);
    let at=Math.floor(draw(this.seed,0,23)*actors.length);
    for(let j=0;j<4;j++){
      const a=actors[at];
      let far=0;
      for(let i=0;i<actors.length;i++){
        const b=actors[i],r=(a.x-b.x)**2+(a.y-b.y)**2;
        if(r<d[i]){d[i]=r;group[i]=j}
        if(d[i]>far){far=d[i];at=i}
      }
    }
    for(let i=0;i<actors.length;i++){
      const j=group[i],cohesion=.54+draw(this.seed,j,24)*.37;
      if(!d[i]||draw(this.seed,this.identity[i],25)<cohesion)this.roles[i]=persona(this.seed,j);
    }
  }
  lineup(){
    const order=this.config.lineup;
    if(!order)return;
    if(order.length!==this.roles.length||!/^[afbc]+$/.test(order))throw Error('Invalid personality order');
    for(let i=0;i<order.length;i++)this.roles[i]=letters.indexOf(order[i]);
  }
  rest(i:number){
    this.net.clear(i);
    this.pulse?.rest(i);
    if(this.rally)this.rally.ready[i]=0;
    this.intent[i]=this.angle[i]=this.call[i]=this.heard[i]=this.outside[i]=0;
    this.effort[i]=.5;
  }
  begin(i:number){this.heard[i]=this.config.quiet?0:this.outside[i];this.pulse?.begin(i)}
  peer(i:number,j:number,weight:number){
    if(!this.config.quiet){
      this.heard[i]=Math.max(this.heard[i],this.call[j]*weight);
      this.pulse?.peer(i,j,weight,this.call[j]);
    }
  }
  decide(i:number,b:FlockBodies,f:SwarmFlock,peak:number,focus?:FlockBodies['attention']){
    const goal=focus??f,confidence=goal.confidence[i];
    const dx=goal.goalX[i]-b.x[i],dy=goal.goalY[i]-b.y[i],r=Math.max(.05,Math.sqrt(dx*dx+dy*dy));
    const x=dx/r,y=dy/r,sign=this.side[i],obs=this.net.obs;
    const noise=draw(this.seed,this.identity[i],8+this.sample[i]++);
    obs[0]=signed(r/6-1);obs[1]=signed((r-1.5)*.76);
    obs[2]=signed(x*b.vx[i]+y*b.vy[i]);
    obs[3]=signed(sign*(x*b.vy[i]-y*b.vx[i]));
    obs[4]=focus?0:signed(.72*(x*f.trackX[i]+y*f.trackY[i]));
    obs[5]=focus?0:signed(.72*sign*(x*f.trackY[i]-y*f.trackX[i]));
    obs[6]=x*f.avoidX[i]+y*f.avoidY[i];
    obs[7]=sign*(x*f.avoidY[i]-y*f.avoidX[i]);
    obs[8]=x*f.alignX[i]+y*f.alignY[i];
    obs[9]=sign*(x*f.alignY[i]-y*f.alignX[i]);
    obs[10]=clamp(f.density[i]*4.5);
    obs[11]=this.heard[i];obs[12]=confidence;
    obs[13]=this.impulse[i]=signed(.88*this.impulse[i]+(noise-.5)*.83);
    obs[14]=this.bold[i];obs[15]=this.stamina[i];obs[16]=signed((peak-1)*2);
    obs[17]=this.intent[i];obs[18]=this.effort[i];
    for(let j=0;j<4;j++)obs[19+j]=+(j===this.roles[i]);
    const a=this.net.run(i);
    this.intent[i]=a[0];
    this.angle[i]=sign*a[0]*clamp((r-.88)*.88)*confidence;
    this.effort[i]=a[1];
    this.call[i]=a[2]*confidence;
    this.stamina[i]=clamp(this.stamina[i]+.2*(.45-.625*a[1]));
    this.pulse?.step(i,this,f,obs);
  }
  snapshot(){
    return {roles:this.roles.slice(), angle:this.angle.slice(), effort:this.effort.slice(),
      call:this.call.slice(), heard:this.heard.slice()};
  }
}
