// The live counterpart of sprint-learn and sprint-balance. Each decision is
// a motor request on the teenager's own body. No looped poses, extra traction,
// velocities, contact patches or changes to anyone else's forces.
import type { Sim } from './sim.ts';
import type { Motion } from './hordeWorld.ts';
import { platformBearing } from './spawnTrig.ts';
import type { Spawn } from './pack.ts';

const joints=[16,17,18,14,15,19,1,2,6,9];
const amp=[.73,.66,1.1,.38,.28,.42,.42,.25,.55,.44];
const sat=(x:number)=>Math.min(1,Math.max(0,x));
const clip=(x:number)=>Math.min(1,Math.max(-1,x));
type Engine={act:(obs:Float32Array)=>Float32Array};
export type SprintPolicy={
  rig:number;target:number;on:number;gain:number;scale:number;
  boost:{base:number[];threshold:number};reflex:{base:number[];units:number[][];width:number};
  weights:number[];catch:{weights:number[];gate:{w:number[];bias:number;margin:number};decay:number};
};

// Let the pack and the runner start on the same flat floor, with a real
// run-up even at the back of the dense group. All start from rest.
export function rearStart(spawns:Spawn[],i:number,player:{x:number;y:number},rnd:()=>number){
  const x=-9.22+.26*rnd(),y=player.y+(rnd()-.5)*1.16;
  const yaw=platformBearing(player.y-y,player.x-x);
  spawns[i]={x,y,yaw};
}

export class TeenSurge{
  readonly index:number;
  readonly s:Sim;
  readonly net:SprintPolicy;
  enabled=true;
  private fast=0;
  private amount=0;
  private alert=0;
  private readonly input=new Float64Array(23);
  private readonly x=new Float64Array(19);
  private readonly original=new Float32Array(26);
  private readonly sprint=new Float32Array(26);
  private feet:number[];
  blend=0;
  constructor(i:number,s:Sim,net:SprintPolicy){
    if(net.rig!==5||s.nAct!==26||net.weights.length!==26*net.reflex.units.length||
      net.boost.base.length!==191||net.reflex.base.length!==191||net.catch.gate.w.length!==23||
      net.catch.weights.length!==191)throw Error('Invalid teenager sprint policy');
    this.index=i;this.s=s;this.net=net;
    this.feet=[3*(s.pelvis+11),3*(s.pelvis+14)];
  }
  reset(){
    this.amount=this.fast=this.alert=this.blend=0;
  }
  private sense(c:number,sn:number){
    const s=this.s,{rootQ:r,rootV:v,data:d}=s,R=s.pelvisR();
    const q=d.qpos as Float64Array,V=d.qvel as Float64Array,p=d.xpos as Float64Array;
    const b=this.input;
    b[0]=V[v]*c+V[v+1]*sn;b[1]=V[v+1]*c-V[v]*sn;b[2]=V[v+2]*.6;
    b[3]=R[6]*2;b[4]=R[7]*2;b[5]=(q[r+2]-s.standingPelvis)*6;
    let k=6;
    for(const f of this.feet){
      const dx=p[f]-q[r],dy=p[f+1]-q[r+1];
      b[k++]=(dx*c+dy*sn)*2.5;b[k++]=(dy*c-dx*sn)*2;b[k++]=(p[f+2]-q[r+2])*3;
    }
    for(const j of [16,17,22,23]){
      b[k++]=q[s.jq[j]]*.75;b[k++]=V[s.jv[j]]*.075;
    }
    b[20]=s.posture().head/s.standingHead*4;b[21]=V[v+4]*.44;b[22]=q[s.jq[1]]*1.2;
    const {gate,decay}=this.net.catch;
    let dot=0;
    for(let j=0;j<b.length;j++)dot+=gate.w[j]*b[j];
    this.alert=Math.max(this.alert*decay,sat((dot-gate.bias)/gate.margin));
  }
  // Both learned bilateral layers use the original 19 features. The balance
  // expert uses forward and sideways motion in the approach frame.
  private legs(a:Float32Array,recover:boolean,c:number,sn:number){
    const {s,net,feet,x}=this,{data:d,rootQ:r,rootV:v}=s;
    const q=d.qpos as Float64Array,V=d.qvel as Float64Array,p=d.xpos as Float64Array;
    const R=s.pelvisR(),S=d.sensordata as Float64Array;
    const forward=recover?V[v]*c+V[v+1]*sn:V[v]*R[0]+V[v+1]*R[3];
    const bw=s.totalMass*9.81;
    const base=recover?net.catch.weights:net.boost.base;
    if(!recover){
      this.amount=Math.max(sat((forward-net.on)/net.scale),this.amount*.974);
      this.fast=Math.max(sat((forward-net.boost.threshold)/.24),this.fast*.985);
      if(!this.amount)return;
    }
    x[0]=1;x[1]=clip(forward-1.4);x[2]=clip(V[v+2]);x[3]=clip(4*R[6]);
    x[4]=clip((q[r+2]-s.standingPelvis+(recover?.09:.045))*(recover?5:7));x[5]=clip(.5*V[v+4]);
    const touch=(force:number)=>sat(recover?force/420:force*1.6/bw);
    for(let j=0;j<2;j++){
      const f=feet[j],o=feet[1-j],h=16+j*6,t=s.firstTouch+2+j*3,other=s.firstTouch+(j?2:5),sign=j?-1:1;
      x[6]=clip(sign*R[7]*(recover?3:4));x[7]=clip(sign*V[v+3]*.5);
      x[8]=clip(sign*(recover?(V[v+1]*c-V[v]*sn)*2:(R[1]*V[v]+R[4]*V[v+1])*1.7));
      x[9]=touch(S[t]);x[10]=touch(S[t+1]);x[11]=touch(S[other]+S[other+1]);
      x[12]=clip(((p[f]-q[r])*(recover?c:R[0])+(p[f+1]-q[r+1])*(recover?sn:R[3]))*2.3);
      x[13]=clip((p[f+2]-p[o+2])*(recover?4:5));x[14]=clip(q[s.jq[h+1]]-.4);
      x[15]=clip(q[s.jq[h+2]]*1.7);x[16]=clip(V[s.jv[h]]*.2);x[17]=clip(V[s.jv[h+1]]*.14);x[18]=sign;
      for(let k=0;k<joints.length;k++){
        let z=0,extra=0;
        for(let l=0;l<19;l++)z+=x[l]*base[k*19+l];
        if(!recover&&this.fast)for(let l=0;l<19;l++)extra+=x[l]*net.reflex.base[k*19+l];
        const trunk=k===6||k===7,motor=joints[k]+(trunk?0:j*(k>=8?4:6));
        const scale=recover?1:net.gain*this.amount;
        a[motor]=clip(a[motor])+(k===7?sign:1)*scale*amp[k]*(Math.tanh(z)+this.fast*Math.tanh(extra))*(trunk?.5:1);
      }
    }
    if(!recover&&this.fast){
      for(let i=0;i<net.reflex.units.length;i++){
        const unit=net.reflex.units[i];
        let d2=0;
        for(let k=0;k<20;k++)d2+=(this.input[k]-unit[k])**2;
        const t=1-d2/net.reflex.width;
        if(t<=0)continue;
        const act=t*t*this.fast;
        for(let k=0;k<26;k++)a[k]+=act*net.weights[i*26+k];
      }
    }
  }
  run(engine:Engine,x:number,y:number,c:number,sn:number,brace=0){
    const {net,s}=this;
    this.sense(c,sn);
    this.alert=Math.max(this.alert,brace);
    const request=net.target+clip(net.boost.base[190])*.55;
    const action=engine.act(s.observe(request,x,y,0));
    this.legs(action,false,c,sn);
    if(this.alert===0)return action;
    this.sprint.set(action);
    const catchStep=engine.act(s.observe(1.18+.62*clip(net.catch.weights[190]),x,y,0));
    this.legs(catchStep,true,c,sn);
    for(let i=0;i<26;i++)catchStep[i]=this.sprint[i]+this.alert*(catchStep[i]-this.sprint[i]);
    return catchStep;
  }
  act(engine:Engine,walk:Float32Array,actor:Motion,goal:Motion,effort=1,brace=0,turn=0){
    const dx=goal.x-actor.x,dy=goal.y-actor.y,d=Math.max(.001,Math.hypot(dx,dy));
    let c=dx/d,sn=dy/d;
    if(turn){
      const co=Math.cos(turn),si=Math.sin(turn);
      c=Math.fround((co*dx-si*dy)/d);sn=Math.fround((si*dx+co*dy)/d);
    }
    const s=this.s,R=s.pelvisR();
    const height=Number(s.data.qpos[s.rootQ+2])/s.standingPelvis;
    const upright=sat((height-.50)*4.5)*sat((R[8]-.34)*2.25);
    // Ease back into the climbing policy at the face, or recover after a
    // fall. A walker in the way never changes the runner's position here.
    const demand=this.enabled?sat((d-.91)*1.54)*upright*effort:0;
    this.blend=demand>this.blend?demand:Math.max(demand,this.blend-.18);
    if(this.blend<=0){this.reset();return walk}
    this.original.set(walk);
    const a=this.run(engine,actor.x+25*c,actor.y+25*sn,c,sn,brace);
    if(this.blend<1)for(let j=0;j<26;j++)a[j]=this.original[j]+this.blend*(a[j]-this.original[j]);
    return a;
  }
}
