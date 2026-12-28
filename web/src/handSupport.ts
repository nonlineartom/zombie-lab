// A bilateral residual. Both sides share one set of weights. It receives the
// same muscle requests as locomotion and can only return bounded corrections.
// There is no episode clock, pose schedule, actor identity or waypoint input.
import type { Sim } from './sim.ts';
const joints=['shoulder_y','elbow','shoulder_x','shoulder_z','lumbar_y','hip_y','knee','ankle_y','hip_x','lumbar_x'];
const amp=[1.85,1.65,1.18,1.16,.68,.75,.76,.48,.25,.27];
export const handFeatures=21, handWeights=joints.length*handFeatures;
const limit=(n:number)=>Math.max(-1,Math.min(1,n));
const unit=(n:number)=>Math.max(0,Math.min(1,n));
export class HandSupport {
  private map;
  private limbs;
  private x = new Float64Array(handFeatures);
  private out=[new Float64Array(joints.length),new Float64Array(joints.length)];
  private memory=0;
  gate:number;
  range:number;
  weights:number[];
  constructor(s:Sim,w:number[],gate:number,range:number){
    this.gate=gate;this.range=range;this.weights=w;
    const {mj,model}=s;
    this.map=Array.from({length:s.nAct},(_,j)=>{
      const name=mj.mj_id2name(model,19,s.firstMotor+j)!.slice(2).replace(s.suffix,'');
      const k=joints.indexOf(name.replace(/^[lr]_/,''));
      return {j,k,side:name.startsWith('l_')?0:name.startsWith('r_')?1:-1};
    }).filter(a=>a.k>=0);
    this.limbs=['l','r'].map(side=>{
      const id=(suffix:string)=>mj.mj_name2id(model,1,side+'_'+suffix+s.suffix);
      const sensor=(suffix:string)=>{
        const index=s.touchNames.indexOf('s_'+side+'_'+suffix);
        return index===-1?-1:s.firstTouch+index;
      };
      return {p:3*id('hand'),f:3*id('foot'),hand:sensor('hand'),toe:sensor('toe'),heel:sensor('heel')};
    });
    this.reset(w);
  }
  reset(weights=this.weights){
    if(weights.length!==handWeights||!weights.every(Number.isFinite))throw Error('Invalid hand policy');
    this.weights=weights;this.memory=0;for(const z of this.out)z.fill(0);
  }
  activation(s:Sim){
    const q=s.data.qpos as Float64Array,r=s.rootQ;
    const d=Math.hypot(q[s.pxQ]-q[r],q[s.pyQ]-q[r+1]);
    return unit((this.range-d)*4)*unit((s.groundZ-this.gate)*16);
  }
  act(s:Sim,a:Float32Array){
    const {data:d,rootQ:r,rootV:u}=s;
    const h=Number(s.model.qpos0[r+2]);
    this.memory=Math.max(this.activation(s),this.memory*.969);
    if(this.memory<.00001)return a;
    const q=d.qpos as Float64Array,v=d.qvel as Float64Array,p=d.xpos as Float64Array,sensor=d.sensordata as Float64Array;
    const x=q[r],y=q[r+1],z=q[r+2],g=s.groundZ,R=s.pelvisR();
    const dx=q[s.pxQ]-x,dy=q[s.pyQ]-y,target=p[3*s.playerBody+2];
    const dist=Math.max(.001,Math.hypot(dx,dy)),weight=s.totalMass*9.81;
    const load=(j:number)=>j>=0?unit(2*sensor[j]/weight):0;
    const b=this.x;
    b[0]=1;b[1]=limit((z-h)*3);b[2]=limit(g*3);b[3]=limit((z-g-h)*4);
    b[4]=limit(v[u]*R[0]+v[u+1]*R[3]);b[5]=limit(v[u+2]);b[6]=limit(v[u+4]*.43);
    b[7]=limit(R[6]*2);b[8]=limit(dist-1);b[9]=limit(target-z);
    for(let k=0;k<2;k++){
      const limb=this.limbs[k],other=this.limbs[1-k],sign=k?-1:1;
      const l=limb.p<0?3*s.pelvis:limb.p,foot=limb.f<0?3*s.pelvis:limb.f;
      b[10]=load(limb.hand);b[11]=load(other.hand);b[12]=unit(load(limb.heel)+load(limb.toe));
      b[13]=limit((p[l]-x)*R[0]+(p[l+1]-y)*R[3]);b[14]=limit(p[l+2]-z);
      b[15]=limit((p[foot+2]-g-.1)*3);b[16]=limit((p[foot]-x)*R[0]+(p[foot+1]-y)*R[3]);
      b[17]=sign;b[18]=limit(sign*R[7]*3);b[19]=limit(sign*(dx*R[1]+dy*R[4])/dist);
      b[20]=limit((p[l+2]-target)*2);
      const out=this.out[k];
      for(let j=0;j<out.length;j++){
        let dot=0;
        for(let n=0;n<b.length;n++)dot+=b[n]*this.weights[j*b.length+n];
        out[j]+=.39*(this.memory*Math.tanh(dot)-out[j]);
      }
    }
    for(const {j,k,side} of this.map){
      const delta=side<0?(this.out[0][k]+this.out[1][k])*.5:this.out[side][k];
      if(delta!==0)a[j]=limit(a[j])+amp[k]*delta;
    }
    return a;
  }
}
