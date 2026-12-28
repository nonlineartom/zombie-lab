// Optional pressure feedback for the platform lab and training harness.
// The same bilateral parameters are shared across the entire cast.
// Inputs are true touch, foot sites, hip orientation, velocity and the player.
// No notion of scene time, anatomy ID, preselected role or animation phase.
import type { Pack } from './pack.ts';
import type { DoubleBuffer } from '@mujoco/mujoco';
import { Footing, footingSize } from './footing.ts';
const names=['hip_y','knee','ankle_y','hip_x','lumbar_y','shoulder_y','shoulder_x','shoulder_z','elbow'];
const amp=[.72,.78,.56,.26,.55,1.38,.84,.88,1.06];
const F=16,K=names.length;
export const pressureSize=K*F;
export const assistSize=footingSize+pressureSize;
// One extra scalar selects the force threshold for distributed pressure
// over both legs. Inputs are read from the solved contacts at decision rate.
export const reactionSize=assistSize+1;
// A second response for compression from above, available on every physique.
export const braceSize=assistSize+pressureSize;
const pos=(x:number)=>Math.min(1,Math.max(0,x));
const unit=(x:number)=>Math.min(1,Math.max(-1,x));
export class AssistPolicy{
  private pack:Pack;
  private weights:number[];
  readonly walk:Footing;
  private legs;
  private map;
  private trace:Float64Array;
  private signals:Float64Array[];
  private features=new Float64Array(F);
  private load:Float64Array;
  private sampled=NaN;
  private buffer?:DoubleBuffer;
  private index;
  private palms;
  private compression:Float64Array;
  private counter:Float64Array[];
  constructor(pack:Pack,weights:number[],buffer?:DoubleBuffer){
    this.pack=pack;
    this.walk=new Footing(pack,weights.slice(0,footingSize));
    const {mj,model,sims}=pack;
    this.legs=sims.map(s=>s.crawler?[]:['l','r'].map(prefix=>({
      heel:s.firstTouch+s.touchNames.indexOf('s_'+prefix+'_heel'),toe:s.firstTouch+s.touchNames.indexOf('s_'+prefix+'_toe'),
      h:3*mj.mj_name2id(model,6,prefix+'_heel_touch'+s.suffix),
      t:3*mj.mj_name2id(model,6,prefix+'_toe_touch'+s.suffix)
    })));
    this.map=sims.map(s=>Array.from({length:s.nAct},(_,j)=>{
      const name=mj.mj_id2name(model,19,s.firstMotor+j)!.slice(2).replace(s.suffix,'');
      return {k:names.indexOf(name.replace(/^[lr]_/,'')),l:name.startsWith('l_')?0:name.startsWith('r_')?1:-1};
    }));
    this.trace=new Float64Array(2*sims.length);
    this.load=this.trace.slice();
    this.compression=this.trace.slice();
    this.counter=Array.from(this.trace,()=>new Float64Array(K));
    this.palms=sims.map(s=>['l','r'].map(prefix=>{
      const idx=s.touchNames.indexOf('s_'+prefix+'_hand');
      const id=mj.mj_name2id(model,1,prefix+'_hand'+s.suffix);
      return {sensor:idx<0?-1:s.firstTouch+idx,hand:id<0?s.pelvis:id};
    }));
    this.buffer=buffer;
    this.index=Array.from({length:model.nbody},(_,id)=>{
      const i=sims.findIndex(s=>s.pelvis===s.bodyRoot[id]);
      const name=mj.mj_id2name(model,1,id)??'';
      return {i,leg:/foot|shin|thigh|pelvis/.test(name),side:name.startsWith('l_')?0:name.startsWith('r_')?1:-1};
    });
    this.signals=Array.from(this.trace,()=>new Float64Array(K));
    this.weights=weights;this.reset();
  }
  reset(weights=this.weights){
    if(![assistSize,reactionSize,braceSize].includes(weights.length)||!weights.every(Number.isFinite))throw Error('Invalid pressure policy');
    if(weights.length!==assistSize&&(!this.buffer||weights.length===reactionSize&&weights[assistSize]<0))throw Error('Invalid pressure sensing');
    this.weights=weights;this.walk.reset(weights.slice(0,footingSize));
    this.trace.fill(0);this.signals.forEach(u=>u.fill(0));
    this.load.fill(0);this.sampled=NaN;
    this.compression.fill(0);this.counter.forEach(u=>u.fill(0));
  }
  replace(i:number){
    this.walk.replace(i);
    this.sampled=NaN;
    for(let j=i*2;j<i*2+2;j++){this.trace[j]=this.compression[j]=0;this.signals[j].fill(0);this.counter[j].fill(0)}
  }
  occupied(i:number){return this.walk.occupied(i)||this.trace[2*i]>.0001||this.trace[2*i+1]>.0001||
    this.compression[2*i]>.0001||this.compression[2*i+1]>.0001}
  private sense(){
    const {sims,model,mj,data}=this.pack;
    // The timestamp only invalidates the cache. No clock reaches the policy.
    if(this.sampled===data.time)return;
    this.load.fill(0);
    this.sampled=data.time;
    const contacts=data.contact,body=sims[0].geomBody;
    for(let j=0;j<data.ncon;j++){
      const c=contacts.get(j)!;
      try{
        if(c.dist>0)continue;
        const a=this.index[body[c.geom1]],b=this.index[body[c.geom2]];
        if(a.i<0||b.i<0||a.i===b.i||!a.leg&&!b.leg)continue;
        mj.mj_contactForce(model,data,j,this.buffer!);
        const f=this.buffer!.GetView(),r=c.frame as Float64Array;
        const up=r[2]*f[0]+r[5]*f[1]+r[8]*f[2];
        const top=up>0?b:a;
        if(!top.leg)continue;
        const t=this.weights.length===braceSize?(up>0?a:b):top;
        const s=sims[t.i],scale=pos((Number(c.pos[2])-s.groundZ-.08)*12);
        const load=scale*Math.abs(up)/(s.totalMass*9.81);
        if(t.side>=0)this.load[t.i*2+t.side]+=load;
        else{this.load[t.i*2]+=.5*load;this.load[t.i*2+1]+=.5*load}
      }finally{c.delete()}
    }
    contacts.delete();
  }
  // Snapshot readers never write to MuJoCo. The branch trainer restores this
  // cache because contact buffers themselves belong to the last solve.
  snapshot(){
    if(this.weights.length!==assistSize)this.sense();
    return {load:this.load.slice(),trace:this.trace.slice(),signals:this.signals.map(u=>u.slice()),
      compression:this.compression.slice(),counter:this.counter.map(u=>u.slice())};
  }
  restore(reading:ReturnType<AssistPolicy['snapshot']>){
    this.load.set(reading.load);this.sampled=this.pack.data.time;
    this.trace.set(reading.trace);this.signals.forEach((o,i)=>o.set(reading.signals[i]));
    this.compression.set(reading.compression);this.counter.forEach((o,i)=>o.set(reading.counter[i]));
  }
  // Used by the offline optimizer for branch selection. It reads sensors only.
  activation(i:number,l:number){
    if(this.weights.length!==braceSize)return this.pressure(i,l);
    this.sense();
    return this.pack.sims[i].out>0?0:pos((this.load[i*2+l]-.046)/.40);
  }
  pressure(i:number,l:number){
    const s=this.pack.sims[i],leg=this.legs[i][l];
    if(!leg||s.out>0)return 0;
    if(this.weights.length===reactionSize){
      this.sense();
      return pos((this.load[i*2+l]-this.weights[assistSize])/.46);
    }
    const d=this.pack.data,site=d.site_xpos as Float64Array,touch=d.sensordata as Float64Array;
    const heel=touch[leg.heel]*pos((site[leg.h+2]-s.groundZ-.08)*10);
    const toe=touch[leg.toe]*pos((site[leg.t+2]-s.groundZ-.08)*10);
    return pos((heel+toe)/(.54*9.81*s.totalMass));
  }
  modulate(i:number,action:Float32Array){
    const a=this.lower(i,this.walk.modulate(i,action));
    if(this.weights.length!==braceSize)return a;
    const {sims,data:d}=this.pack,s=sims[i],e=i*2;
    for(let l=0;l<2;l++){
      const t=Math.max(.946*this.compression[e+l],this.activation(i,l));
      this.compression[e+l]=t>.0001&&s.out<=0?t:0;
    }
    const gate=Math.max(this.compression[e],this.compression[e+1]);
    if(!gate){this.counter[e].fill(0);this.counter[e+1].fill(0);return a}
    const b=this.features,q=d.qpos as Float64Array,v=d.qvel as Float64Array,site=d.xpos as Float64Array,touch=d.sensordata as Float64Array;
    const x=q[s.rootQ],y=q[s.rootQ+1],z=q[s.rootQ+2],r=s.pelvisR();
    const dx=q[s.pxQ]-x,dy=q[s.pyQ]-y,dist=Math.max(.1,Math.hypot(dx,dy));
    b[0]=1;b[1]=unit((z-s.groundZ-.35)*2);b[2]=unit(1.25*v[s.rootV+2]);
    b[3]=r[6];b[4]=r[8];b[5]=unit((dist-1)*2);
    for(let l=0;l<2;l++){
      const {hand,sensor}=this.palms[i][l],other=this.palms[i][1-l],sign=l?-1:1,out=this.counter[e+l];
      b[6]=sign;b[7]=this.compression[e+l];b[8]=this.compression[e+1-l];
      b[9]=sensor<0?0:pos(touch[sensor]/(s.totalMass*9.81));
      b[10]=other.sensor<0?0:pos(touch[other.sensor]/(s.totalMass*9.81));
      b[11]=unit((site[3*hand+2]-z)*3);
      b[12]=unit(((site[3*hand]-x)*r[0]+(site[3*hand+1]-y)*r[3])*2);
      b[13]=unit(sign*(dx*r[1]+dy*r[4])/dist);b[14]=unit(sign*r[7]*3);
      b[15]=unit(v[s.rootV+4]*.43);
      for(let j=0;j<K;j++){
        let t=0;
        for(let f=0;f<F;f++)t+=b[f]*this.weights[assistSize+j*F+f];
        out[j]+=.3*(gate*Math.tanh(t)-out[j]);
      }
    }
    return this.apply(i,a,this.counter);
  }
  private lower(i:number,a:Float32Array){
    const s=this.pack.sims[i],legs=this.legs[i];
    if(!legs.length)return a;
    const {data:d,model:m}=this.pack,q=d.qpos as Float64Array,v=d.qvel as Float64Array,site=d.site_xpos as Float64Array;
    const e=i*2;
    for(let l=0;l<2;l++){
      const t=Math.max(.945*this.trace[e+l],this.pressure(i,l));
      this.trace[e+l]=t>.0001&&s.out<=0?t:0;
    }
    const gate=Math.max(this.trace[e],this.trace[e+1]);
    if(!gate){this.signals[e].fill(0);this.signals[e+1].fill(0);return a}
    const x=q[s.rootQ],y=q[s.rootQ+1],z=q[s.rootQ+2]-s.groundZ,rit=s.pelvisR();
    const dx=q[s.pxQ]-x,dy=q[s.pyQ]-y,dist=Math.max(.1,Math.hypot(dx,dy));
    const b=this.features;
    b[0]=1;b[1]=unit(5*(z-Number(m.qpos0[s.rootQ+2])));b[2]=unit(1.25*v[s.rootV+2]);
    b[3]=unit(rit[6]*2);b[4]=unit(v[s.rootV]*rit[0]+v[s.rootV+1]*rit[3]);
    b[5]=unit((dist-1)*2);
    for(let l=0;l<2;l++){
      const leg=legs[l],other=legs[1-l],sign=l? -1:1,out=this.signals[e+l];
      const u=(site[leg.h]+site[leg.t])*.5-x,w=(site[leg.h+1]+site[leg.t+1])*.5-y;
      b[6]=sign;b[7]=this.trace[e+l];b[8]=this.trace[e+1-l];
      b[9]=this.pressure(i,l);b[10]=this.pressure(i,1-l);
      b[11]=unit((site[leg.h+2]-site[other.h+2])*5);
      b[12]=unit((u*rit[0]+w*rit[3])*2.5);
      b[13]=unit(sign*(dx*rit[1]+dy*rit[4])/dist);
      b[14]=unit(sign*rit[7]*3);b[15]=unit(v[s.rootV+4]*.43);
      for(let j=0;j<K;j++){
        let t=0;
        for(let f=0;f<F;f++)t+=b[f]*this.weights[footingSize+j*F+f];
        out[j]+=.32*(gate*Math.tanh(t)-out[j]);
      }
    }
    return this.apply(i,a,this.signals);
  }
  private apply(i:number,a:Float32Array,signals:Float64Array[]){
    const e=i*2;
    for(let j=0;j<a.length;j++){
      const {k,l}=this.map[i][j];if(k<0)continue;
      const delta=l<0?.5*(signals[e][k]+signals[e+1][k]):signals[e+l][k];
      if(delta)a[j]=unit(a[j])+amp[k]*delta;
    }
    return a;
  }
}
