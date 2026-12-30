import type {Sim} from './sim.ts';
import {personas,type Persona} from './persona.ts';

export type AttackStyles=Readonly<Partial<Record<Persona,{
  ids:readonly string[];weights:readonly number[];gains?:Readonly<Record<string,number>>;
}>>>;
export function styleFor(styles:AttackStyles|undefined,id:string,role:number){
  const option=styles?.[personas[role]];
  if(!option?.ids.includes(id))return;
  return scaleLunge(option.weights,option.gains?.[id]??1);
}

// A hand residual cannot move a body with no hands. This separate policy
// uses head pose, closing rate and stance. Every action goes through an
// existing joint, action filter, torque limit and the normal hit checks.
const features=23,cells=8;
const channels=['lumbar_y','lumbar_z','lumbar_x','neck_y','neck_z','neck_x',
  'hip_y','shoulder_y','shoulder_x','shoulder_z','elbow'];
const gains=[.93,.36,.35,1.48,.72,.44,.22,.79,.51,.47,.89];
const outputs=channels.length+1;
export const lungeSize=cells*(features+1)+(cells+1)*outputs;
// Calibrate the output head once, when binding a body. Scaling its
// logits preserves observation processing and the recurrent memory.
export function scaleLunge(weights:readonly number[],gain:number):readonly number[]{
  if(weights.length!==lungeSize||!(gain>0&&gain<=1))throw Error('Invalid lunge gain');
  return gain===1?weights:weights.map((w,i)=>i<cells*(features+1)?w:w*gain);
}
const sat=(v:number)=>Math.max(0,Math.min(1,v));
const clip=(v:number)=>Math.max(-1,Math.min(1,v));
export class Lunge {
  private readonly w:readonly number[];
  private readonly state=new Float32Array(cells);
  private readonly obs=new Float32Array(features);
  private readonly signal=new Float32Array(outputs);
  private readonly motors:Int8Array;
  private readonly head:number;
  private readonly body:number;
  private gap=NaN;
  constructor(s:Sim,weights:readonly number[]){
    this.w=weights;
    if(weights.length!==lungeSize||!weights.every(Number.isFinite))throw Error('Invalid lunge policy');
    const {mj,model,suffix}=s;
    this.head=mj.mj_name2id(model,5,'head'+suffix);
    if(this.head<0)throw Error('Missing head');
    this.body=s.geomBody[this.head];
    this.motors=Int8Array.from({length:s.nAct},(_,k)=>{
      const name=mj.mj_id2name(model,19,s.firstMotor+k)!.replace(suffix,'').slice(2);
      return channels.indexOf(name.replace(/^[lr]_/,''));
    });
  }
  clear(){
    this.gap=NaN;this.signal.fill(0);this.state.fill(0);
  }
  sense(s:Sim,role:number,dist:number,contact:boolean,deflected:boolean,since:number){
    const d=s.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array,g=d.geom_xpos as Float64Array;
    const px=q[s.pxQ],py=q[s.pyQ],k=this.head*3,b=this.body*9;
    const dx=px-g[k],dy=py-g[k+1],range=Math.max(.01,Math.hypot(dx,dy));
    const u=dx/range,z=dy/range,M=d.xmat as Float64Array,R=s.pelvisR();
    const gap=range-.22-Number(s.model.geom_size[this.head*3]);
    const x=this.obs,h=this.state,w=this.w;
    x[0]=1;x[1]=clip((dist-.82)*1.6);x[2]=clip((gap-.34)*2.8);
    x[3]=Number.isFinite(this.gap)?clip((this.gap-gap)*26):0;this.gap=gap;
    x[4]=u*M[b]+z*M[b+3];x[5]=u*M[b+1]+z*M[b+4];x[6]=u*M[b+2]+z*M[b+5];
    x[7]=clip((g[k+2]-s.groundZ-s.standingHead)*2.6);
    x[8]=clip(2*R[6]);x[9]=clip(2*R[7]);x[10]=clip((q[s.rootQ+2]-s.groundZ-s.standingPelvis)*4);
    x[11]=clip((v[s.pxV]-v[s.rootV])*u+(v[s.pyV]-v[s.rootV+1])*z);
    x[12]=clip((v[s.pyV]-v[s.rootV+1])*u-(v[s.pxV]-v[s.rootV])*z);
    x[13]=clip(.48*v[s.rootV+4]);x[14]=+contact;x[15]=+deflected;
    x[16]=sat(1-since*2.1);x[17]=clip(2*s.ctx[4]-1);x[18]=clip(v[s.rootV+2]);
    for(let j=0;j<4;j++)x[19+j]=+(role===j);
    let i=0;
    for(let j=0;j<cells;j++){
      let a=w[i++]*h[j];
      for(let t=0;t<features;t++)a+=w[i++]*x[t];
      h[j]+=(j<4?.59:.16)*(Math.tanh(a)-h[j]);
    }
    const near=sat((1.86-dist)/.91);
    for(let j=0;j<outputs;j++){
      let a=w[i++];
      for(let t=0;t<cells;t++)a+=w[i++]*h[t];
      this.signal[j]+=.38*(near*Math.tanh(a)-this.signal[j]);
    }
    return Math.exp(.82*this.signal[channels.length]);
  }
  apply(action:Float32Array){
    for(let i=0;i<action.length;i++){
      const j=this.motors[i];
      if(j>=0&&this.signal[j])action[i]=clip(action[i])+gains[j]*this.signal[j];
    }
    return action;
  }
}
