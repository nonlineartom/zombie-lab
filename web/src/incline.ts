// Live counterpart of training/palms-lab.mjs. All terrain, control and telemetry
// use the same 50 Hz controller and four 200 Hz solver substeps as the search.
import type { MainModule } from '@mujoco/mujoco';
import { Horde, type BankBlock, type Binding, type Frame, type Manual, type TickTotals, type loadCast } from './hordeWorld.ts';
import type { Sim } from './sim.ts';

type Probe=(x:number,y:number)=>number;
type Loads={foot:Float64Array;palm:Float64Array};
type Mode=boolean|'pressure'|'balance';
type Tree=number[]|[number,number,Tree,Tree];
type ChoiceModel={layers:number[][];forest:Tree[]};
export interface InclineConfig {
  id:number; seed:number; x:number; y:number; yaw:number; speed:number; playerX:number; playerY:number;
  seconds:number; reference?:'soles'; height:number; origin:number; width:number; banks:BankBlock[];
  profile:{x:number;z:number;dx:number;dz:number}[];
  weights:number[]; flank?:number[]; route?:ChoiceModel; response?:number[]; push?:number[]; elevated?:Mode;
}

export function inclineStart(f:InclineConfig,seed:number) {
  if(seed===f.seed)return {x:f.x,y:f.y,yaw:f.yaw};
  let r=seed>>>0;
  const sample=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/2147483648-1};
  sample();
  return {x:f.x+.1*sample(),y:f.y+.12*sample(),yaw:f.yaw+.045*sample()};
}

function scenery(f:InclineConfig){
  const stones=f.banks.filter(b=>b.name.startsWith('bank_stone_'));
  const xml=f.banks.map(({name,pos,size,quat})=>{
    if(!/^(bank_(stone_)?|support_)\d+$/.test(name)||pos.length!==3||size.length!==3||quat.length!==4||
       ![...pos,...size,...quat].every(Number.isFinite)||!size.every(x=>x>0))throw Error('Invalid incline box');
    return '<geom class="world" type="box" name="'+name+'" pos="'+pos.join(' ')+'" size="'+size.join(' ')+'" quat="'+quat.join(' ')+'"/>';
  }).join('');
  const probe:Probe=(x,y)=>{
    let high=0;
    if(x>=0&&x<=3.6&&Math.abs(y)<=2.3)high=f.height;
    if(x>=f.origin&&x<0&&Math.abs(y)<=f.width/2)for(let i=f.profile.length-1;i>=0;i--){
      const a=f.profile[i];
      if(x>=a.x){high=a.z+a.dz*(x-a.x)/a.dx;break}
    }
    for(const {pos:p,size:r} of stones)if(Math.abs(x-p[0])<=r[0]&&Math.abs(y-p[1])<=r[1])high=Math.max(high,p[2]+r[2]);
    return high;
  };
  return {xml,probe};
}

// Bilateral action correction. The same weights act on each side, observing
// joint motion, original actions, contact load and local surface height.
// There is no trajectory, global position, desired limb position or timer.
const unit=(x:number)=>Math.max(0,Math.min(1,x)),clip=(x:number)=>Math.max(-1,Math.min(1,x));
const axes=['hip_y','knee','ankle_y','hip_x','lumbar_y','lumbar_x','shoulder_y','shoulder_x','elbow','shoulder_z'];
const amplitude=[.72,.72,.55,.26,.78,.26,1.34,.62,1.25,.48];
const inputs=32,outputs=axes.length,policySize=inputs*outputs;
const make=(s:Sim,side:number)=>{
  const prefix=side?'r_':'l_',names=Array.from({length:s.nAct},(_,j)=>s.mj.mj_id2name(s.model,19,s.firstMotor+j)!.slice(2).replace(s.suffix,''));
  const map=axes.map(n=>names.indexOf((n.startsWith('lumbar')?'':prefix)+n));
  const foot=s.mj.mj_name2id(s.model,1,prefix+'foot'+s.suffix);
  const hand=s.mj.mj_name2id(s.model,6,prefix+'hand_touch'+s.suffix);
  if(foot<0||map.slice(0,6).some(j=>j<0))throw Error('Unsupported gait');
  return {neck:names.indexOf('neck_y'),foot:foot*3,hand:hand*3,map,f:new Float64Array(inputs),out:new Float64Array(outputs)};
};
class Palms {
 readonly s:Sim;
 readonly sides:ReturnType<typeof make>[];
 readonly headIndex:number;
 readonly restHead:number;
 weights:readonly number[]=[];
 constructor(s:Sim,weights:readonly number[]=[]){
   this.headIndex=3*s.mj.mj_name2id(s.model,6,'head_ref'+s.suffix);
   this.restHead=Number(s.data.site_xpos[this.headIndex+2]);
   this.s=s;
   this.sides=[make(s,0),make(s,1)];
   this.reset(weights);
 }
 reset(weights=this.weights){
   if(weights.length&&(![policySize,policySize+1].includes(weights.length)||!weights.every(Number.isFinite)))throw Error('Bad palm parameters');
   this.weights=weights;
   for(const side of this.sides)side.out.fill(0);
 }
 modulate(action:Float32Array,probe:Probe,load:Loads,excitation=1,retained:Mode=false){
   const s=this.s,w=this.weights;
   if(w.length===0)return action;
   const d=s.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array,p=d.xpos as Float64Array,site=d.site_xpos as Float64Array,m=s.pelvisR();
   const x=q[s.rootQ],y=q[s.rootQ+1],z=q[s.rootQ+2],g=s.groundZ,h=Number(s.model.qpos0[s.rootQ+2]);
   const balance=retained==='balance',head=balance?(site[this.headIndex+2]-g)/this.restHead:0;
   const vx=v[s.rootV],vy=v[s.rootV+1],forward=vx*m[0]+vy*m[3],lateral=vx*m[1]+vy*m[4];
   const inv=1/Math.max(.42,Math.hypot(m[0],m[3])),fx=m[0]*inv,fy=m[3]*inv;
   let range=0,high=0;
   for(let i=0;i<2;i++){
     const {foot:j,hand:b,f,map}=this.sides[i],other=this.sides[1-i];
     const sign=1-2*i,a=sign*.152;
     f[0]=1;
     for(let k=1;k<=4;k++){
       const t=(k-1)*.284*h,dz=probe(x+fx*t-fy*a,y+fy*t+fx*a)-g;
       f[k]=clip(dz*1.7);range=Math.max(range,dz);
     }
     const footX=p[j],footY=p[j+1];
     const handX=b>=0?site[b]:x,handY=b>=0?site[b+1]:y,handZ=b>=0?site[b+2]:z;
     f[5]=clip((probe(footX+.18*fx,footY+.18*fy)-p[j+2]+.12)*3);
     f[6]=clip((handZ-probe(handX,handY)-.30)*1.9);
     f[7]=clip((handZ-probe(handX+.275*fx,handY+.275*fy)-.24)*1.9);
     f[8]=unit(load.foot[i]);f[9]=unit(load.foot[1-i]);
     f[10]=unit(load.palm[i]*3.6);f[11]=unit(load.palm[1-i]*3.6);
     f[12]=clip((z-g-h)*3.25);f[13]=clip(m[6]*1.85);f[14]=clip(sign*m[7]*2.75);
     f[15]=clip(v[s.rootV+4]*.59);f[16]=clip(v[s.rootV+3]*sign*.55);
     f[17]=clip(forward-.65);f[18]=clip(lateral*sign*1.65);f[19]=clip(v[s.rootV+2]*1.2);
     f[20]=clip(((footX-x)*fx+(footY-y)*fy)*2.7);
     f[21]=clip((p[j+2]-p[other.foot+2])*3.1);
     f[22]=clip((handX-x)*fx+(handY-y)*fy);
     f[23]=clip(((handY-y)*fx-(handX-x)*fy)*sign*2-.45);
     f[24]=clip(action[map[0]]);f[25]=clip(action[map[1]]);
     f[26]=clip(v[s.jv[map[0]]]*.39);
     f[27]=map[6]>=0?clip(action[map[6]]):0;
     f[28]=map[8]>=0?clip(action[map[8]]):0;
     f[29]=clip(f[10]-f[11]);
     f[30]=clip(f[8]-f[9]);
     f[31]=clip((z-handZ)*1.8);
     if(balance){
       const neck=this.sides[i].neck;
       f[27]=clip((head-.62)*4.2);
       f[28]=neck<0?0:clip(q[s.jq[neck]]*1.9);
       f[29]=clip(v[s.jv[map[4]]]*.6);
       f[30]=clip((p[j+2]-g)*3-.32);
     }
   }
   const horizon=w.length===policySize?.045:w[policySize];
   const gate=balance?unit((horizon-head)*7)*(s.out>0?0:1):
      excitation*(retained?1:unit((range-horizon)*4.6))*unit((z-g-.25*h)/(.25*h))*unit((m[8]+.1)*3)*(s.out>0?0:1);
   for(const {out,f} of this.sides)for(let k=0;k<outputs;k++){
     let u=0;
     if(gate>0)for(let j=0;j<inputs;j++)u+=w[k*inputs+j]*f[j];
     out[k]+=.31*(gate*Math.tanh(u)-out[k]);
     high=Math.max(high,Math.abs(out[k]));
   }
   if(high>.0001)for(let i=0;i<2;i++){
     const {map,out}=this.sides[i];
     for(let k=0;k<outputs;k++){
       const neck=balance&&k===9,j=neck?this.sides[i].neck:map[k];if(j<0)continue;
       let change=out[k];
       if(k===4||k===5||neck){
         if(i===1)continue;
         change=.5*(change+(k===5?-1:1)*this.sides[1].out[k]);
       }
       action[j]=clip(action[j])+(neck?1.1:amplitude[k]*(balance?1.5:1))*change;
     }
   }
   return action;
 }
}

// A second learner turns on only in response to actual vertical
// palm force. The decaying pressure estimate is a filtered sensor, not a
// timed sequence. A third learner can respond to a low head or elevated foot.
class PalmResponse {
 readonly strong:boolean;
 readonly reflex:Palms;
 trace:number;
 constructor(s:Sim,strong=false){
    this.strong=strong;
    this.reflex=new Palms(s);
    this.trace=0;
 }
 reset(weights:readonly number[]){this.trace=0;this.reflex.reset(weights)}
 modulate(action:Float32Array,probe:Probe,load:Loads,footing:Mode=false){
    if(footing==='balance')return this.reflex.modulate(action,probe,load,1,'balance');
    if(footing){
      // Support height is read from the filtered, measured sole forces.
      const above=unit((this.reflex.s.groundZ-this.reflex.weights[policySize])*17);
      if(footing==='pressure'){
        this.trace=Math.max(.965*this.trace,unit((load.palm[0]+load.palm[1]-.025)*5.8));
        return this.reflex.modulate(action,probe,load,above*this.trace,true);
      }
      return this.reflex.modulate(action,probe,load,above,true);
    }
    const threshold=this.strong?this.reflex.weights[policySize]:.032;
    this.trace=Math.max((this.strong?.973:.955)*this.trace,unit((load.palm[0]+load.palm[1]-threshold)*5.8));
    if(this.trace<1e-6)return action;
    return this.reflex.modulate(action,probe,load,this.trace,this.strong);
 }
}

// Shared local arm and trunk residual. Surface height samples extend beyond
// the foot corridor to either side and measure the current hand's clearance.
// The policy sees no global coordinates, level index, target pose or clock.
const senses=24,flankAxes=6,flankSize=senses*flankAxes;
const mult=[1.28,.62,1.24,.54,.36,.22];
class Flank {
 readonly s:Sim;
 readonly head:number;
 readonly sides:{indices:number[];hand:number;obs:Float64Array;out:Float64Array;surface:number;demand:number}[];
 weights:readonly number[]=[];
 quiet=true;
 constructor(palm:Palms){
   this.s=palm.s;
   this.head=3*this.s.mj.mj_name2id(this.s.model,6,'head_ref'+this.s.suffix);
   this.sides=palm.sides.map(({map:m,hand})=>({
     indices:[m[6],m[7],m[8],m[9],m[4],m[5]],hand,obs:new Float64Array(senses),out:new Float64Array(flankAxes),
     surface:0,demand:0
   }));
   this.reset([]);
 }
 reset(weights:readonly number[]){
   if(weights.length&&(!(weights.length===flankSize)||!weights.every(Number.isFinite)))throw Error('Invalid flank weights');
   this.weights=weights;this.quiet=true;
   for(const side of this.sides)side.out.fill(0);
 }
 sense(probe:Probe){
   const s=this.s,d=s.data,q=d.qpos as Float64Array,r=s.rootQ,m=s.pelvisR();
   const x=q[r],y=q[r+1],g=s.groundZ,len=1/Math.max(.5,Math.hypot(m[0],m[3])),fx=m[0]*len,fy=m[3]*len;
   let active=false;
   for(let i=0;i<2;i++){
     const side=this.sides[i],f=side.obs,sign=1-2*i;
     let high=0;
     for(let j=0;j<6;j++){
       const along=(j%3)*.31-.075,across=sign*(j<3?.25:.445);
       const delta=probe(x+fx*along-fy*across,y+fy*along+fx*across)-g;
       f[1+j]=clip((delta-.25)*2);
       high=Math.max(high,delta);
     }
     side.surface=g+high;
     side.demand=unit((high-.29)*4);
     active ||= side.demand>0;
   }
   return active;
 }
 modulate(action:Float32Array,probe:Probe,load:Loads){
   const w=this.weights;
   if(!w.length||!this.sense(probe)&&this.quiet)return action;
   const s=this.s,d=s.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array,p=d.site_xpos as Float64Array,m=s.pelvisR(),r=s.rootQ,l=s.rootV;
   const x=q[r],y=q[r+1],z=q[r+2],g=s.groundZ,vx=v[l],vy=v[l+1];
   const forward=vx*m[0]+vy*m[3],across=vx*m[1]+vy*m[4];
   let high=0;
   for(let i=0;i<2;i++){
     const {indices,hand:j,obs:f,out,surface,demand}=this.sides[i],sign=1-2*i;
     f[0]=1;
     f[7]=clip((p[j+2]-surface-.14)*3.2);
     f[8]=clip((z-surface-.27)*2.8);
     f[9]=clip(((p[j]-x)*m[0]+(p[j+1]-y)*m[3]) * 2.15);
     f[10]=clip((((p[j]-x)*m[1]+(p[j+1]-y)*m[4])*sign-.29)*3.3);
     f[11]=unit(load.palm[i]*4.8);f[12]=unit(load.palm[1-i]*4.8);
     f[13]=clip(load.foot[i]-load.foot[1-i]);f[14]=clip((p[this.head+2]-g-1.36)*2);
     f[15]=clip(m[6]*2.7);f[16]=clip(sign*m[7]*3.25);
     f[17]=clip(forward-.58);f[18]=clip(across*sign*1.5);f[19]=clip(v[l+2]*1.42);
     f[20]=clip(v[l+4]*.53);f[21]=clip(action[indices[0]]);
     f[22]=clip(action[indices[2]]);f[23]=clip((z-g-.85)*3.2);
     const k=demand*(s.out>0?0:1)*unit((z-g-.25)*2.7)*unit((m[8]+.08)*2.1);
     for(let a=0;a<flankAxes;a++){
       let u=0;
       if(k)for(let j=0;j<senses;j++)u+=w[a*senses+j]*f[j];
       out[a]+=.37*(k*Math.tanh(u)-out[a]);
       high=Math.max(high,Math.abs(out[a]));
     }
   }
   this.quiet=high<1e-5;
   if(this.quiet)return action;
   for(let i=0;i<2;i++){
     const {out,indices}=this.sides[i];
     for(let k=0;k<(i?4:flankAxes);k++){
       const j=indices[k];if(j<0)continue;
       const correction=k<4?out[k]:clip(out[k]+(k===4?1:-1)*this.sides[1].out[k]);
       action[j]=clip(action[j])+mult[k]*correction;
     }
   }
   return action;
 }
}

// Candidate selection uses only body-relative quantities observed as a
// raised shoulder first comes into range. A learner is selected once per
// approach. Its actions still respond to the changing contacts and body.
function approach(s:Sim,palm:Palms,probe:Probe,load:Loads){
 const d=s.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array,p=d.site_xpos as Float64Array,m=s.pelvisR(),r=s.rootQ,u=s.rootV;
 const g=s.groundZ,x=q[r],y=q[r+1],z=q[r+2],len=1/Math.max(.5,Math.hypot(m[0],m[3])),fx=m[0]*len,fy=m[3]*len;
 const vx=v[u],vy=v[u+1],tx=q[s.pxQ]-x,ty=q[s.pyQ]-y;
 const h=[z-g,m[6],m[7],m[8],vx*fx+vy*fy,-vx*fy+vy*fx,v[u+2],v[u+3],v[u+4],v[u+5],tx*fx+ty*fy,ty*fx-tx*fy];
 const top=(a:number,b:number)=>probe(x+a*fx-b*fy,y+a*fy+b*fx)-g;
 for(const a of [.05,.30,.55,.75])h.push(top(a,0));
 for(let side=0;side<2;side++){
   const sign=1-2*side,{map,hand:j,foot:k}=palm.sides[side];
   const handX=(p[j]-x)*fx+(p[j+1]-y)*fy,handY=(p[j+1]-y)*fx-(p[j]-x)*fy;
   const b=d.xpos as Float64Array;
   h.push(handX,handY*sign,p[j+2]-g,(b[k]-x)*fx+(b[k+1]-y)*fy,b[k+2]-g,load.foot[side],load.palm[side]);
   for(const m of [0,1,6,8])h.push(q[s.jq[map[m]]],v[s.jv[map[m]]]);
   for(const a of [.28,.45,.55,.75]){
     let hi=0,near=.76;
     for(let j=0;j<12;j++){
       const cross=.10+.055*j,t=top(a,sign*cross);
       hi=Math.max(t,hi);
       if(t>.29)near=Math.min(near,cross);
     }
     h.push(hi,near);
   }
 }
 return h;
}
function selectRoute(route:ChoiceModel,h:number[]){
 const q=new Float64Array(route.layers.length);
 for(const tree of route.forest){
   let node:Tree=tree;
   while(node.length===4&&Array.isArray(node[2])){
     const branch=node as [number,number,Tree,Tree];
     node=h[branch[0]]<branch[1]?branch[2]:branch[3];
   }
   const scores=node as number[];
   for(let j=0;j<q.length;j++)q[j]+=scores[j];
 }
 let best=0;
 for(let j=1;j<q.length;j++)if(q[j]>q[best])best=j;
 return best;
}

export class Incline extends Horde {
  private readonly fixture:InclineConfig;
  private readonly initial:Binding;
  private readonly bare:boolean;
  private readonly probe:Probe;
  private readonly palm:Palms;
  private readonly flank?:Flank;
  private choice=-1;
  private readonly react:PalmResponse;
  private readonly push:PalmResponse;
  private readonly targetSpeed:number;
  private readonly deck:number;
  private readonly floorGeom:number;
  private readonly restPelvis:number;
  private readonly bodyPart:number[];
  private readonly terrainIds:boolean[];
  private readonly load={foot:new Float64Array(2),palm:new Float64Array(2)};
  private readonly limb=new Float64Array(7);
  private readonly slip=new Float64Array(4);
  private readonly altitude=new Float64Array(4);
  private readonly marks=new Float64Array(8);
  private readonly plant=new Float64Array(2);
  private readonly initialZ=new Float64Array(2);
  private palms:NonNullable<Frame['palm']>={load:0,peak:0,lift:0};
  private plants=0;
  private steps=0;
  private streak=0;
  private longest=0;
  private highest=0;
  private lastGround=0;
  private ground=0;
  private fall=0;

  constructor(mj:MainModule,assets:Awaited<ReturnType<typeof loadCast>>,cfg:InclineConfig,bare=false) {
    const actor=assets.cast[cfg.id],{xml,probe}=scenery(cfg);
    if(actor?.id!=='hoodie_teen'||!(cfg.height>0)||!cfg.profile.length||
       ![cfg.x,cfg.y,cfg.yaw,cfg.speed,cfg.playerX,cfg.playerY,cfg.height].every(Number.isFinite))
       throw Error('Invalid incline fixture');
    super(mj,{...assets,cast:[actor]},0,{h:cfg.height},false,0,false,undefined,false,false,{settledBodies:xml});
    this.initial={...super.binding(),banks:cfg.banks};
    this.fixture=cfg;
    this.bare=bare;
    this.probe=probe;
    const {model:m,sims:[s]}=this.pack,t=this.traits[0];
    this.targetSpeed=Math.min(t.ranges.speed![1],t.values.speed*cfg.speed);
    this.palm=new Palms(s);
    if(cfg.flank||cfg.route)this.flank=new Flank(this.palm);
    this.react=new PalmResponse(s);
    this.push=new PalmResponse(s,true);
    this.deck=mj.mj_name2id(m,5,'deck');
    this.floorGeom=mj.mj_name2id(m,5,'floor');
    this.restPelvis=Number(m.qpos0[s.rootQ+2]);
    this.terrainIds=Array.from({length:m.ngeom},(_,j)=>/^(bank_|support_)/.test(mj.mj_id2name(m,5,j)??''));
    this.bodyPart=Array.from({length:m.ngeom},(_,j)=>{
      const body=s.geomBody[j];
      if(s.bodyRoot[body]!==s.pelvis)return -1;
      const name=this.joints[body].replace(s.suffix,'');
      const part=['l_foot','r_foot','l_hand','r_hand'].indexOf(name);
      return part>=0?part:/head|pelvis|chest/.test(name)?4:/shin|knee/.test(name)?6:5;
    });
  }

  override binding():Binding {return this.initial}
  override reset(seed=this.fixture.seed) {
    const f=this.fixture,s=this.pack.sims[0];
    super.reset(seed);
    this.pack.reset(f.playerX,f.playerY,[inclineStart(f,seed)],f.height,true);
    this.traits[0].apply(s);
    this.sense();
    this.palm.reset(f.weights);
    this.flank?.reset(f.flank??[]);
    this.choice=-1;
    this.react.reset(f.response??[]);
    this.push.reset(f.push??[]);
    this.load.foot.fill(0);
    this.load.palm.fill(0);
    this.plant.fill(0);
    this.palms={load:0,peak:0,lift:0};
    this.streak=this.longest=this.steps=this.plants=this.highest=this.fall=0;
    this.lastGround=this.ground=s.groundZ=0;
  }

  override tick(_manual:Manual=null,cost?:TickTotals) {
    const s=this.pack.sims[0],start=cost?performance.now():0;
    const route=this.fixture.route;
    if(route&&this.choice<0&&this.flank?.sense(this.probe)){
      this.choice=selectRoute(route,approach(s,this.palm,this.probe,this.load));
      this.flank.reset(route.layers[this.choice]);
    }
    const action=this.engines[0].act(s.observe(this.targetSpeed));
    const before=this.bare?action.slice():null;
    this.palm.modulate(action,this.probe,this.load);
    if(this.fixture.response)this.react.modulate(action,this.probe,this.load);
    if(this.fixture.push)this.push.modulate(action,this.probe,this.load,this.fixture.elevated);
    this.flank?.modulate(action,this.probe,this.load);
    // Keep the original network's shoulder/elbow outputs for the paired control.
    if(before)for(const side of this.palm.sides)for(let k=6;k<side.map.length;k++){
      const j=side.map[k];if(j>=0)action[j]=before[j];
    }
    s.setAction(s.stir(action,this.random));
    const begin=cost?performance.now():0;
    if(cost)cost.neural+=begin-start;
    this.load.foot.fill(0);
    this.load.palm.fill(0);
    for(let k=0;k<this.spec.substeps;k++){
      this.pack.step(0,0,this.spec.player.walk_force_cap);
      this.trial!.watchTouch(this.f6);
      this.measure();
    }
    if(cost)cost.solve+=performance.now()-begin;
    this.ground+=.55*(this.lastGround-this.ground);
    this.ticks++;
    this.sense();
    // The original trial uses Horde's flat/deck height observation. In the
    // second curriculum this is replaced by measured sole height after sense.
    if(this.fixture.reference==='soles'){
      s.groundZ=this.ground;
      this.actors[0].up=s.posture().up;
    }
    this.contactsNow();
  }

  private measure() {
    const {mj,model:m,data:d,sims:[s]}=this.pack,weight=s.totalMass*9.81;
    const {limb,slip,altitude,bodyPart,deck,load,marks,fixture:f}=this;
    limb.fill(0);slip.fill(0);altitude.fill(0);marks.fill(0);
    let onDeck=0,total=0,alt=0;
    const contacts=d.contact,cv=d.cvel as Float64Array,cm=d.subtree_com as Float64Array;
    for(let k=0;k<d.ncon;k++){
      const c=contacts.get(k)!;
      try{
        if(c.dist>0)continue;
        const a=c.geom1,b=c.geom2,sign=bodyPart[b]>=0?1:bodyPart[a]>=0?-1:0;
        if(!sign)continue;
        const body=sign===1?b:a,other=sign===1?a:b,bankFace=this.terrainIds[other];
        if(other!==deck&&other!==this.floorGeom&&!bankFace)continue;
        const part=bodyPart[body],R=c.frame as Float64Array,p=c.pos as Float64Array;
        mj.mj_contactForce(m,d,k,this.f6);
        const force=this.f6.GetView() as Float64Array;
        const up=sign*(R[2]*force[0]+R[5]*force[1]+R[8]*force[2])/weight;
        if(up<=.005)continue;
        if(part>=4){limb[part]+=up;continue}
        if(part<2){
          if(sign*R[2]<.25)continue;
          total+=up;alt+=p[2]*up;
          if(other===deck&&p[0]>.003&&p[2]>f.height-.018)onDeck+=up;
        }else{
          if(!bankFace&&other!==deck||p[2]<.04||other===deck&&p[2]<f.height-.018||sign*R[2]<.30)continue;
          // Tangential contact velocity at the point on the hand. A brush or
          // fast slide is a sensor reading but never counts as a planted palm.
          const ci=s.geomBody[body]*6,o=s.pelvis*3;
          const x=p[0]-cm[o],y=p[1]-cm[o+1],z=p[2]-cm[o+2];
          const vx=cv[ci+3]+cv[ci+1]*z-cv[ci+2]*y,vy=cv[ci+4]+cv[ci+2]*x-cv[ci]*z,vz=cv[ci+5]+cv[ci]*y-cv[ci+1]*x;
          const normal=R[0]*vx+R[1]*vy+R[2]*vz;
          slip[part]+=Math.sqrt(Math.max(0,vx*vx+vy*vy+vz*vz-normal*normal))*up;
          altitude[part]+=p[2]*up;
          const j=(part-2)*4;
          if(up>marks[j]){marks[j]=up;marks[j+1]=p[0];marks[j+2]=p[1];marks[j+3]=p[2]}
        }
        limb[part]+=up;
      }finally{c.delete()}
    }
    contacts.delete();
    if(total>.1)this.lastGround=alt/total;
    const q=d.qpos as Float64Array,r=s.rootQ,x=q[r],y=q[r+1],z=q[r+2];
    const site=d.site_xpos as Float64Array,head=this.palm.headIndex;
    const headZ=site[head+2]-this.probe(site[head],site[head+1]);
    const clearance=Math.min(z-this.probe(x,y),z-this.ground+.11)/this.restPelvis;
    const up=s.pelvisR()[8];
    if(headZ<.24*this.palm.restHead||clearance<.17||up<.08)this.fall||=d.time;
    const braced=limb[0]+limb[1]+limb[6]>.12&&limb[4]<.10&&headZ>.12&&clearance>.18&&up>.08;
    const palms=this.palms;
    palms.left=palms.right=undefined;
    palms.load=0;
    for(let i=0;i<2;i++){
      const j=i+2,u=limb[j];
      load.foot[i]+=Math.min(3,limb[i])*.25;
      load.palm[i]+=Math.min(2,u)*.25;
      if(braced&&u>.06&&u<3.5&&slip[j]/u<.48&&altitude[j]/u>.035){
        if(!this.plant[i])this.initialZ[i]=z;
        this.plant[i]+=s.dt;
        if(this.plant[i]===5*s.dt)this.plants++;
        palms.peak=Math.max(palms.peak,this.plant[i]);
        palms.lift=Math.max(palms.lift,z-this.initialZ[i]);
        palms.load+=u;
        this.highest=Math.max(this.highest,altitude[j]/u);
        const k=i*4;
        palms[i?'right':'left']={x:marks[k+1],y:marks[k+2],z:marks[k+3]};
      }else this.plant[i]=0;
    }
    if(onDeck>.15&&x>=.025&&z>f.height+.72*this.restPelvis&&s.posture().up&&Math.abs(y)<2.28){
      this.steps++;
      this.longest=Math.max(this.longest,++this.streak);
    }else this.streak=0;
  }

  override frame():Frame {
    return {...super.frame(),palm:{...this.palms},pile:{
      loaded:this.plants,steps:this.steps,box:this.fixture.height,z:this.highest,
      standing:this.streak>0,longest:this.longest*this.spec.physics_dt,fall:this.fall
    }};
  }
}
