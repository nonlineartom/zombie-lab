// Small motor residual trained in the same simulator. Aim at the observation
// rather than a locomotion waypoint, including a report while searching.
// Its only outputs are the three neck action channels, before the usual action
// filter, joint stops, character torque limits and muscle force-speed law.
import type { Sim } from './sim.ts';
import type { Estimate } from './search.ts';

const inputs=11;
export const neckSize=inputs*3;
export const attentionSize=neckSize+9;
export const attentionWeights:number[] = [
  0.32817172839102426,-0.5504759082657326,0.5167710856481413,-0.21830941570874435,-0.42828867226050815,0.49319963037268233,0.597800936530822,-0.4834716592988877,-0.0929169672159946,0.876938231248336,-0.06813870326493944,
  -0.6505070519441899,-0.9436410946322512,-0.6684802167610053,0.23505947299003838,-0.6753773832054786,0.1614104415654607,-0.5402157843587374,0.41937795841967057,-0.23680309509179082,-0.04104363227383842,-0.2414314935344689,
  -0.18881559175638718,0.751447318160641,0.6886428020764386,0.22809657400530886,-0.777047046553184,-0.09863644579977597,0.5238217743116487,0.6135207851844446,0.2558401879978971,-0.23358247444295116,-0.20669569445848757,
  0.14694434050105012,-0.11311530824265244,-0.43206724294641996,-0.3921686125301874,-0.8998796490716321,-0.008392148394282725,0.0922867282913093,0.11817241201623702,-0.35508794496720897,
];
const unit=(v:number)=>Math.min(1,Math.max(-1,v));

class Head {
  s:Sim;
  skull:number;
  geom:number;
  radius:number;
  axes:number[];
  neck:number;
  drive:number;
  x=new Float64Array(inputs);
  state=new Float64Array(3);
  forward=0;
  side=0;
  up=0;
  dist=0;
  roll=0;
  pitch=0;

  constructor(sim:Sim){
    this.s=sim;
    const {mj,model,suffix,ctxLayout}=sim;
    this.skull=mj.mj_name2id(model,1,'head'+suffix);
    this.geom=mj.mj_name2id(model,5,'head'+suffix);
    this.radius=Number(model.geom_size[3*this.geom]);
    this.axes=['z','y','x'].map(axis=>mj.mj_name2id(model,19,'a_neck_'+axis+suffix)-sim.firstMotor);
    this.neck=ctxLayout.indexOf('neck');this.drive=ctxLayout.indexOf('vigour');
    if(this.skull<0||this.geom<0||this.axes.some(i=>i<0||i>=sim.nAct))throw Error('Missing neck channels');
  }

  sense(report?:Estimate){
    const {s}=this,d=s.data,m=d.xmat as Float64Array,p=d.xpos as Float64Array,g=d.geom_xpos as Float64Array;
    const k=9*this.skull,b=3*s.playerBody,j=this.geom*3;
    const dx=(report?.x??p[b])-g[j],dy=(report?.y??p[b+1])-g[j+1];
    const dz=(report?.ground??p[b+2])+s.spec.player.eye_height-g[j+2];
    const x=m[k]*dx+m[k+3]*dy+m[k+6]*dz-.7*this.radius;
    const y=m[k+1]*dx+m[k+4]*dy+m[k+7]*dz;
    const z=m[k+2]*dx+m[k+5]*dy+m[k+8]*dz-.07*this.radius;
    const r=this.dist=Math.max(.01,Math.sqrt(x*x+y*y+z*z));
    this.forward=x/r;this.side=y/r;this.up=z/r;
    this.roll=m[k+7];this.pitch=-m[k+6];
  }
}

export class Attention {
  readonly heads:Head[];
  weights:number[];
  constructor(sims:readonly Sim[],weights=attentionWeights){
    this.heads=sims.map(s=>new Head(s));
    this.weights=weights;
    this.reset();
  }
  reset(weights=this.weights){
    if(weights.length&& (![neckSize,attentionSize].includes(weights.length)||!weights.every(Number.isFinite)))throw Error('Invalid attention weights');
    this.weights=weights;
    for(const h of this.heads)h.state.fill(0);
  }
  /** Drop only this slot's filtered neck response after a change of owner. */
  replace(i:number) {
    const h=this.heads[i];
    h.state.fill(0);h.x.fill(0);
    h.sense();
  }
  modulate(i:number,action:Float32Array,report?:Estimate){
    const h=this.heads[i],s=h.s,w=this.weights;
    if(!w.length)return action;
    if(s.out>0||!s.posture().up){
      h.state.fill(0);return action;
    }
    h.sense(report);
    const x=h.x,q=s.data.qpos as Float64Array,v=s.data.qvel as Float64Array;
    x[0]=1;
    x[1]=h.up;x[2]=h.side;x[3]=h.forward;
    x[4]=h.pitch;x[5]=h.roll;
    x[6]=unit((h.dist-1.3)*.7);
    x[7]=h.neck<0?0:2*s.ctx[h.neck]-.9;
    x[8]=h.drive<0?0:2*s.ctx[h.drive]-1;
    // A second optimisation in the crowded yard learns when to give the
    // original controller more authority, e.g. during a lunge or recovery.
    let gain=1;
    if(w.length===attentionSize){
      const j=neckSize;
      const a=w[j]+w[j+1]*x[6]+w[j+2]*x[7]+w[j+3]*x[8]+w[j+4]*x[4]+
        w[j+5]*x[3]+w[j+6]*unit(Math.log(s.totalMass/70))+w[j+7]*Math.abs(h.roll)+
        w[j+8]*unit(v[s.rootV+2]);
      gain=Math.min(1,Math.max(0,.5+.5*a));
    }
    for(let a=0;a<3;a++){
      const k=h.axes[a];
      x[9]=q[s.jq[k]];x[10]=unit(v[s.jv[k]]*.20);
      let t=0;
      for(let j=0;j<inputs;j++)t+=x[j]*w[a*inputs+j];
      h.state[a]+=.30*(gain*Math.tanh(t)-h.state[a]);
      if(h.state[a])action[k]=unit(action[k])+(a===1?1.46:a===0?.83:.40)*h.state[a];
    }
    return action;
  }
}
