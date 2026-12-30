// Optional capacity trial. A fixed set of solver slots can serve different
// off-screen members of the same rig. Neither the HUD nor a camera cuts the
// trajectory of a character. A slot number is NOT a persistent character ID.
import { PackAcceleration } from './packAcceleration.ts';
import type { MjData } from '@mujoco/mujoco';
import type { Horde } from './hordeWorld.ts';
import { CrowdFlow, type NearBody } from './crowdFlow.ts';
import { LiveShoves, type ShoveReading } from './shoveChain.ts';
import { PhysicalGround } from './physicalGround.ts';
import { TreadSlots, treadXml } from './treadSlots.ts';
import { Footing } from './footing.ts';
import { Knockdowns } from './knockdowns.ts';
import { walkLocal, walkBearing } from './promotionWalk.ts';
import { district, districtXml, waveHalf, waveXml } from './district.ts';
import { Pack } from './pack.ts';

export interface PromotionCamera {clip: number[]; follow: number}
export interface PromotionFrame {
  packed:Float32Array<ArrayBuffer>; ids:Uint32Array<ArrayBuffer>; count:number;
  slot:number; steer:number; steps:number; down:number; falls:number; stepping:number;
  /** Independent of the pose packet. 0 searching, 1 relayed, 2 in sight,
   * 3 grounded. Used for observation only. */
  signals?:Uint8Array<ArrayBuffer>;
  /** Bottom two bits are the controller, bit two records a solved
   * pressure contact, bit three a call and bit four a measured rush. Display only. */
  traces?:Uint8Array<ArrayBuffer>;
  shoves?:ShoveReading;
  /** Optional walk-to-run mix, one unsigned normalized byte per proxy. */
  run?:Uint8Array<ArrayBuffer>;
}
interface Pose { q:Float32Array; v:Float32Array; action:Float32Array }
interface Loop { speed:number; stride:number; poses:Pose[] }
interface Exchange {
  slot:number; proxy:number; at:number; inId:number; outId:number;
  approaching:number; receding:number; margin:number; floor:number;
  inX:number; inY:number; outX:number; outY:number;
}

export type CrowdPose=Pick<CrowdFlow,'count'|'rig'|'x'|'y'|'z'|'yaw'|'phase'|'knockdown'|'knockYaw'|'knockSide'|'supportBase'|'stepOver'|'steps'>&{waves?:{run:Float32Array}};
// The render packet has four dense arrays, six floats per fall and nine
// per elevated stride. The last value of each row identifies the supporting
// body so the spectator can follow a contact without simulating it again.
export function applyPromotionFrame(f:CrowdPose,packet:PromotionFrame) {
  const {packed:p}=packet,n=f.count;
  const down=packet.down??0,stepping=packet.stepping??0;
  if(!Number.isInteger(down)||down<0||down>n||!Number.isInteger(stepping)||stepping<0||stepping>n||
     p.length!==4*n+6*down+9*stepping)throw Error('Wrong proxy count for this handoff snapshot');
  if(packet.run&&(!(packet.run instanceof Uint8Array)||packet.run.length!==n))
    throw Error('Wrong sprint blend length');
  if(f.waves){
    const run=f.waves.run;
    if(packet.run)for(let i=0;i<n;i++)run[i]=packet.run[i]/255;
    else run.fill(0);
  }
  f.x.set(p.subarray(0,n)); f.y.set(p.subarray(n,n*2));
  f.yaw.set(p.subarray(n*2,n*3)); f.phase.set(p.subarray(n*3,n*4));
  f.supportBase.fill(-1);f.stepOver.fill(-1);f.z.fill(0);f.knockdown.fill(-1);f.knockSide.fill(0);f.knockYaw.fill(0);
  for(let j=4*n;j<4*n+6*down;j+=6){
    const i=p[j];
    if(!Number.isInteger(i)||i<0||i>=n||f.knockdown[i]>=0||f.rig[i]===4)throw Error('Bad falling actor index');
    if(!Number.isFinite(p[j+1]+p[j+2])||p[j+1]<0||!Number.isInteger(p[j+3])||p[j+3]<-1||p[j+3]>2||!(p[j+4]>=0&&p[j+4]<=1.2))
      throw Error('Bad falling actor state');
    f.knockdown[i]=p[j+1];f.knockYaw[i]=p[j+2];f.knockSide[i]=p[j+3];f.z[i]=p[j+4];
    const base=p[j+5];
    if(!Number.isInteger(base)||base< -1||base>=n||base===i)throw Error('Bad fall support');
    f.supportBase[i]=base;
  }
  const legs=f.steps;
  if(legs.active)legs.reset();
  // Mark the sparse store dirty before the first row. A rejected later
  // record must not leave a stale foot when the next good packet arrives.
  legs.active=stepping;
  for(let j=4*n+6*down;j<p.length;j+=9){
    const i=p[j];
    if(!Number.isInteger(i)||i<0||i>=n||legs.stepLeft[i]||legs.stepRight[i]||legs.stepHip[i]||
       !Number.isFinite(p[j+1]+p[j+2]+p[j+3])||Math.min(p[j+1],p[j+2],p[j+3])<0||
       !(Math.max(p[j+1],p[j+2],p[j+3])>0)||Math.max(p[j+1],p[j+2],p[j+3])>.75)throw Error('Bad foot clearance state');
    for(let k=j+4;k<j+8;k++)if(!(Math.abs(p[k])<=.161))throw Error('Bad planted foot offset');
    legs.stepLeft[i]=p[j+1];legs.stepRight[i]=p[j+2];legs.stepHip[i]=p[j+3];
    legs.stepLX[i]=p[j+4];legs.stepLY[i]=p[j+5];legs.stepRX[i]=p[j+6];legs.stepRY[i]=p[j+7];
    const base=p[j+8];
    if(!Number.isInteger(base)||base< -1||base>=n||base===i)throw Error('Bad step support');
    f.stepOver[i]=base;
  }
}

function readBank(h:Horde,buffer:ArrayBuffer):Loop[] {
  const data=new Float32Array(buffer),{sims,model}=h.pack;
  if(data[0]!==86||data[1]!==2||data[2]!==h.templates||!data.every(Number.isFinite))
    throw Error('Rebuild promotion.bin with tests/promotion-bank.mjs');
  let k=3;
  const read=(n:number)=>data.subarray(k,k+=n);
  const loops=sims.slice(0,h.templates).map((s,i)=>{
    const name=String.fromCharCode(...read(data[k++]));
    const [nq,nu,n,stride,speed]=read(5);
    if(name!==h.cast[i].id||nq!==(sims[i+1]?.rootQ??model.nq)-s.rootQ||nu!==s.nAct||
       !Number.isInteger(n)||n<2||n>100||!(stride>0&&speed>0))throw Error('Incorrect handoff rig '+name);
    return {stride,speed,poses:Array.from({length:n},()=>({q:read(nq),v:read(nq-1),action:read(nu)}))};
  });
  if(k!==data.length)throw Error('Incomplete handoff state bank');
  return loops;
}

// World space in THREE is (x,z,-y). Normalized clip planes let us test
// spheres with the same world-space margin at any camera distance or FOV.
function planes(c:number[]) {
  const p=new Float64Array(24);
  let j=0;
  for(let i=0;i<3;i++)for(const sign of [-1,1]){
    const a=c[3]+sign*c[i],b=c[7]+sign*c[4+i],d=c[11]+sign*c[8+i];
    const l=Math.hypot(a,b,d);
    if(!(l>0))return;
    p[j++]=a/l;p[j++]=-d/l;p[j++]=b/l;p[j++]=(c[15]+sign*c[12+i])/l;
  }
  return p;
}

function outside(p:Float64Array,x:number,y:number) {
  let gap=-Infinity;
  for(let i=0;i<p.length;i+=4)gap=Math.max(gap,-(x*p[i]+y*p[i+1]+.9*p[i+2]+p[i+3]));
  return gap;
}

function yaw(q:Float32Array|Float64Array,r=0,prone=false){
  const a=q[r+3],b=q[r+4],c=q[r+5],d=q[r+6];
  // A crawling pelvis points its local X axis almost straight down. The
  // horizontal projection of its local Z axis stays well conditioned.
  if(prone)return Math.atan2(2*(c*d-a*b),2*(b*d+a*c));
  return Math.atan2(2*(a*d+b*c),1-2*(c*c+d*d));
}

// A walker leaving the physics budget keeps its closest sampled stride phase.
// Recover the disk centre by subtracting the sample's pelvis sway.
function demotion(q:Float64Array,r:number,poses:Pose[],rig:number,prone=false) {
  let best=Infinity,k=0;
  for(let n=0;n<poses.length;n++){
    const a=poses[n].q;
    let e=0;
    for(let j=7;j<a.length;j++)e+=(q[r+j]-a[j])**2;
    if(e<best){best=e;k=n}
  }
  const a=poses[k].q,t=yaw(q,r,prone)-yaw(a,0,prone)-walkBearing(rig),c=Math.cos(t),s=Math.sin(t);
  const [x,y]=walkLocal(rig,a[0],a[1]);
  return {x:q[r]-c*x+s*y,y:q[r+1]-s*x-c*y,yaw:Math.atan2(s,c),phase:k/poses.length};
}

// The proxy shader interpolates the pelvis sway between adjacent samples.
// Keep that exact horizontal position. Restore angular velocity and joints
// from the nearest *solved* pose; the very next action is a fresh inference.
function entering(f:CrowdFlow,j:number,loop:Loop){
  const {poses,speed}=loop,w=f.phase[j]*poses.length,index=Math.floor(w);
  const a=poses[index%poses.length].q,b=poses[(index+1)%poses.length].q;
  const rig=f.rig[j],bearing=walkBearing(rig);
  const [dx,dy]=walkLocal(rig,a[0]+(w-index)*(b[0]-a[0]),a[1]+(w-index)*(b[1]-a[1]));
  const p=poses[Math.round(w)%poses.length];
  const t=f.yaw[j],c=Math.cos(t),s=Math.sin(t),u=Math.cos((t+bearing)/2),l=Math.sin((t+bearing)/2);
  const q=Float64Array.from(p.q),v=Float64Array.from(p.v);
  q[0]=f.x[j]+c*dx-s*dy;q[1]=f.y[j]+s*dx+c*dy;
  q[3]=u*p.q[3]-l*p.q[6];q[4]=u*p.q[4]-l*p.q[5];
  q[5]=u*p.q[5]+l*p.q[4];q[6]=u*p.q[6]+l*p.q[3];
  const norm=Math.hypot(q[3],q[4],q[5],q[6]);
  for(let i=3;i<=6;i++)q[i]/=norm;
  // MuJoCo free-joint linear velocity uses world axes. Angular velocity is local.
  const delta=f.speed[j]-speed,ct=Math.cos(t+bearing),st=Math.sin(t+bearing);
  v[0]=ct*p.v[0]-st*p.v[1]+c*delta;v[1]=st*p.v[0]+ct*p.v[1]+s*delta;
  return {q,v,action:p.action};
}

// The autonomously steered player usually keeps most pursuers nearby. A
// strict gain threshold holds the slot if no clear improvement is possible.
const HIDE=1.8,NEAR=6,FAR=5.5,MIN=2.6,GAIN=2.1; // metres
export class Promotion {
  private acceleration?:PackAcceleration;
  private h:Horde;
  readonly flow:CrowdFlow;
  readonly falls:Knockdowns;
  private near:(NearBody&{radius:number})[];
  private ground:PhysicalGround[];
  readonly supports?:TreadSlots;
  private loops:Loop[];
  private rigIndex:number[];
  private specialist:boolean[];
  private floor:number;
  private ids:Uint32Array;
  private proxyIds:Uint32Array;
  private family?:Uint8Array;
  private shoves?:LiveShoves;
  private hold:Float64Array;
  private check:Pack;
  private view?:Float64Array;
  private previous?:Float64Array;
  private follow=-1;
  private last=0;
  private steer=0;
  private steps=0;
  count=0;
  event?:Exchange;

  constructor(h:Horde,bank:ArrayBuffer,specialists=false){
    if(h.crowd<=h.cast.length||h.trial)
      throw Error('Handoffs require the large-crowd flat-ground experiment');
    this.h=h;this.loops=readBank(h,bank);
    this.rigIndex=h.cast.map(r=>h.cast.findIndex(orig=>orig.id===r.id));
    // Stride restart audit in tests/promotion-specialists.mjs. The stalker
    // loses balance at some phases. Keep its live slot permanently assigned.
    this.specialist=h.cast.map(r=>specialists&&r.policy.id===r.id+'_preview'&&
      ['one_arm','mutant_arm','bloated_giant','legless'].includes(r.id));
    this.flow=new CrowdFlow(h.crowd-h.cast.length,h.seed,district,h.travel,true,h.swarm,h.waves,h.half,h.strain,h.hunt?.config,h.cast.length);
    if(h.hunt)h.hunt.neighbours=this.flow;
    this.falls=new Knockdowns(this.flow);
    if(this.flow.waves){
      this.shoves=new LiveShoves(this.flow);
      this.flow.contacts.pair=this.shoves.sensor.pair;
    }
    if(this.flow.wild)this.family=new Uint8Array(h.crowd);
    this.flow.stride.set(this.loops.map(loop=>loop.stride));
    this.near=h.actors.map(a=>{
      const giant=a.id==='bloated_giant',radius=giant||a.crawler?.65:.40;
      return {x:0,y:0,radius,shoulders:radius,trunk:giant?.56:a.crawler?.58:a.id==='builder'?.345:.324};
    });
    this.ground=h.actors.map((_,i)=>new PhysicalGround(h.pack,i));
    this.ids=new Uint32Array(h.cast.length);this.proxyIds=new Uint32Array(this.flow.count);
    this.hold=new Float64Array(h.cast.length);
    this.floor=h.pack.mj.mj_name2id(h.pack.model,5,'floor');
    // A second MjData sharing the live solver would also reserve its 48 MiB
    // arena. The same geometry in a separate Pack needs only collision and
    // position constraints for this check. No live-model mutations.
    this.check=new Pack(h.pack.mj,h.spec,h.cast.map(c=>({
      xml:c.xml.replace(/<size memory="[^"]+"\/>/,'<size memory="4M"/>'),opts:c.policy.simOptions
    })),h.half===waveHalf?waveXml:districtXml,h.pack.model.nmocap?treadXml:'');
    if(this.check.model.nq!==h.pack.model.nq||this.check.model.ngeom!==h.pack.model.ngeom){
      this.check.dispose();throw Error('Crowd collision model does not match the active world');
    }
    if(h.pack.model.nmocap){
      this.supports=new TreadSlots(h.pack,this.check,this.flow.count);
      if(h.footing instanceof Footing)h.footing.treads=this.supports.places;
    }
    this.resetSlots();
  }

  reset(seed:number) {
    this.flow.reset(seed);
    this.falls.reset();
    this.supports?.reset();
    this.resetSlots();
  }
  private resetSlots() {
    this.unload();this.shoves?.reset();
    this.acceleration=this.flow.hunt?.pulse?new PackAcceleration(this.flow.count):undefined;
    if(this.family&&this.flow.wild){
      this.family.set(this.flow.wild.type,this.ids.length);
      for(let i=0;i<this.ids.length;i++)this.family[i]=this.flow.wild.type[i%this.flow.count];
    }
    for(const b of this.near)b.ground=undefined;
    // A reset creates a fresh navigator. Its density readings are a
    // read-only view of the worker's current proxy positions.
    if(this.h.travel&&this.h.navigator)this.h.navigator.flow=this.flow;
    for(let i=0;i<this.ids.length;i++)this.ids[i]=i;
    for(let j=0;j<this.proxyIds.length;j++)this.proxyIds[j]=this.ids.length+j;
    this.hold.fill(.5);this.last=this.count=this.steer=this.steps=0;
    this.event=this.view=this.previous=undefined;this.follow=-1;
  }
  // qfrc_applied is separate from combat's point forces. Only the
  // root translations belong to the crowd's shoulder and shoe contact
  // model. The dynamics solver still owns the complete trajectory.
  private unload(){
    const {sims,data}=this.h.pack,force=data.qfrc_applied as Float64Array;
    for(const s of sims)force[s.rootV]=force[s.rootV+1]=force[s.rootV+2]=0;
    force[sims[0].pxV]=force[sims[0].pyV]=0;
  }
  private load(){
    const {actors,pack:{sims,data}}=this.h;
    const force=data.qfrc_applied as Float64Array,r=this.flow.reaction;
    for(let i=-1;i<sims.length;i++){
      const j=(i+1)*2,s=sims[Math.max(0,i)];
      // Grounded bodies support a step through their own collision shapes.
      // They cannot receive a standing shove through the planar proxy.
      const max=i<0?95:actors[i].up&&!s.crawler?5*s.totalMass:0;
      const v=Math.min(1,max/Math.max(.001,Math.sqrt(r[j]*r[j]+r[j+1]*r[j+1])));
      force[i<0?s.pxV:s.rootV]=v*r[j];
      force[i<0?s.pyV:s.rootV+1]=v*r[j+1];
      if(i>=0)force[s.rootV+2]=0;
      if(i>=0&&(s.crawler||!actors[i].up&&(this.near[i].ground?.top??1)>.53)){
        // A crawler or rising body can close a pocket. Bleed off
        // only the closing component, never drive it from the floor.
        const a=actors[i],u=a.vx*a.vx+a.vy*a.vy;
        const drag=Math.min((s.crawler?14:7.5)*s.totalMass,Math.max(0,-(a.vx*r[j]+a.vy*r[j+1])/Math.max(.01,u)));
        force[s.rootV]=-drag*a.vx;force[s.rootV+1]=-drag*a.vy;
      }
    }
    const f=this.flow;
    if(f.nearFalls.size)this.fallLoad();
    if(f.steps.active)for(let i=0;i<f.count;i++){
      if(f.stepNear[i]<0)continue;
      const load=f.steps.bodyWeight(f,i);
      if(!load)continue;
      const s=sims[f.stepNear[i]],k=s.rootV+2;
      force[k]=Math.max(-s.totalMass*12,force[k]-load*9.81*sims[f.rig[i]].totalMass);
    }
  }
  private fallLoad(){
    const {flow:f,h:{pack:{sims,data}}}=this,force=data.qfrc_applied as Float64Array;
    // Only a body in actual vertical contact transfers load. A falling
    // torso resting on two actors shares its weight between those in reach.
    for(const [i,fall] of f.nearFalls){
      let contacts=0;
      for(const s of fall.surfaces)if(s.height>0&&s.height+.01>=f.z[i])contacts++;
      if(!contacts)continue;
      for(const s of fall.surfaces)if(s.height>0&&s.height+.01>=f.z[i]){
        const b=sims[s.index],k=b.rootV+2;
        force[k]=Math.max(-b.totalMass*12,force[k]-9.81*sims[f.rig[i]].totalMass/contacts);
      }
    }
  }
  dispose(){
    if(this.h.hunt?.neighbours===this.flow)this.h.hunt.neighbours=undefined;
    this.unload();this.check.dispose();
  }

  camera(cam?:PromotionCamera){
    this.view=cam?.clip?.length===16&&cam.clip.every(Number.isFinite)?planes(cam.clip):undefined;
    this.follow=cam?.follow??-1;
    if(!this.view)this.previous=undefined;
  }
  frame():PromotionFrame {
    // Sparse falling poses travel inside the same transferable buffer.
    const f=this.flow,n=f.count,down=this.falls.down,{stepLeft,stepRight,stepHip,active:stepping}=f.steps;
    const packed=new Float32Array(4*n+6*down+9*stepping);
    packed.set(f.x);packed.set(f.y,n);packed.set(f.yaw,2*n);packed.set(f.phase,3*n);
    if(down)for(let i=0,j=4*n;i<n;i++)if(f.knockdown[i]>=0){
      packed[j++]=i;packed[j++]=f.knockdown[i];packed[j++]=f.knockYaw[i];packed[j++]=f.knockSide[i];packed[j++]=f.z[i];packed[j++]=f.supportBase[i];
    }
    if(stepping)for(let i=0,j=4*n+6*down;i<n;i++)if(stepLeft[i]||stepRight[i]||stepHip[i]){
      packed[j++]=i;packed[j++]=stepLeft[i];packed[j++]=stepRight[i];packed[j++]=stepHip[i];
      packed[j++]=f.steps.stepLX[i];packed[j++]=f.steps.stepLY[i];packed[j++]=f.steps.stepRX[i];packed[j++]=f.steps.stepRY[i];packed[j++]=f.stepOver[i];
    }
    const signals=f.swarm?.snapshot(f);
    let run:Uint8Array<ArrayBuffer>|undefined;
    if(f.waves){
      const mix=f.waves.run;
      run=new Uint8Array(n);
      for(let i=0;i<n;i++)run[i]=Math.round(255*Math.max(0,Math.min(1,mix[i])));
    }
    let traces:Uint8Array<ArrayBuffer>|undefined;
    if(f.waves){
      traces=new Uint8Array(n);
      const {compression,impact}=f.contacts;
      const tags=f.hunt?.roles??f.wild?.fever?.dominant??f.wild?.type,colours=f.wild?.colours;
      for(let i=0;i<n;i++){
        const k=tags?.[i]??0;
        traces[i]=(colours?colours[k]:k)|((compression[i]>.004||impact[i]>.32)?4:0)
          |(f.hunt&&f.hunt.call[i]>.55?8:0)
          |(this.acceleration?.rising[i]&&f.knockdown[i]<0?16:0);
      }
    }
    return {packed,signals,traces,shoves:this.shoves?.read(),run,down,stepping,falls:this.falls.total,ids:this.ids.slice(),count:this.count,slot:this.event?.slot??-1,steer:this.steer,steps:this.steps};
  }
  step(){
    const h=this.h,{actors,player:p}=h;
    this.event=undefined;
    for(let i=0;i<actors.length;i++){
      const a=actors[i];
      this.near[i].x=a.x;this.near[i].y=a.y;
      if(!a.up||a.touching||a.supported)this.hold[i]=Math.max(this.hold[i],h.time+.6);
    }
    if(this.last+1/30<=h.time+1e-6){
      const before=performance.now();
      for(let i=0;i<actors.length;i++){
        const body=this.near[i];
        body.radius=body.shoulders!;
        this.ground[i].sample(body);
      }
      if(this.shoves)this.shoves.sensor.time=h.time;
      this.flow.step(1/30,p.x,p.y,this.near);this.last+=1/30;
      this.load();
      this.supports?.step(this.flow,this.near);
      this.steer+=(performance.now()-before-this.steer)*(this.steps?.075:1);
      this.steps++;
      if(this.steps%6===0)this.acceleration?.sample(this.flow.x,this.flow.y,p.x,p.y,this.flow.knockdown);
    }
    if(h.ticks%10===0){
      if(this.view&&this.previous)this.consider();
      this.previous=this.view;
    }
  }

  // Both ends of the exchange need clear disks. Only an initial condition
  // in free space is allowed; no separation impulse corrects a bad transfer.
  private clear(x:number,y:number,r:number,i:number,j:number){
    const f=this.flow;
    if(Math.max(Math.abs(x),Math.abs(y))>f.half-1)return false;
    for(const b of district)if(Math.abs(b.x-x)<b.w*.5+.90&&Math.abs(b.y-y)<b.d*.5+.90)return false;
    for(let n=0;n<this.near.length;n++)if(n!==i){
      const b=this.near[n];
      if((b.x-x)**2+(b.y-y)**2<((b.shoulders??b.radius)+r+.10)**2)return false;
    }
    for(let k=0;k<f.count;k++)if(k!==j&&(f.x[k]-x)**2+(f.y[k]-y)**2<(f.radius[k]+r+.005)**2)return false;
    return true;
  }

  // Ignore within-body self contact. Reject foreign contact, wall contact,
  // suspension and floor intersections deeper than the normal walking skin.
  private support(data:MjData,i:number){
    const s=this.h.pack.sims[i],contacts=data.contact;
    let depth=Infinity;
    for(let k=0;k<data.ncon;k++){
      const c=contacts.get(k)!;
      const a=c.geom1,b=c.geom2,d=c.dist;c.delete();
      if((s.bodyRoot[s.geomBody[a]]===s.pelvis)===(s.bodyRoot[s.geomBody[b]]===s.pelvis))continue;
      if(a!==this.floor&&b!==this.floor){depth=-Infinity;break}
      depth=Math.min(depth,d);
    }
    contacts.delete();
    return depth;
  }

  private hidden(x:number,y:number){return Math.min(outside(this.view!,x,y),outside(this.previous!,x,y))}

  private incoming(i:number,j:number){
    return entering(this.flow,j,this.loops[this.rigIndex[i]]);
  }

  private consider(){
    const {h,flow:f}=this,{actors,player:p,pack:{sims,data,mj,model}}=h;
    const q=data.qpos as Float64Array,v=data.qvel as Float64Array;
    const options=[];
    for(let i=0;i<actors.length;i++){
      const a=actors[i],s=sims[i],r=s.rootV,specialist=this.specialist[i];
      if(i===this.follow||(!specialist&&h.cast[i].policy.id!=='family_preview')||this.hold[i]>h.time||
         !a.up||a.touching||a.supported||s.out>0||s.stirring||s.groundZ!==0||
         (a.x-p.x)**2+(a.y-p.y)**2<FAR**2||this.hidden(a.x,a.y)<HIDE||
         (s.crawler?s.pelvisR()[6]>-.90:s.pelvisR()[8]<.82)||Math.abs(v[r+2])>1||v[r+3]**2+v[r+4]**2+v[r+5]**2>3||
         a.vx**2+a.vy**2>4||h.fight?.occupied(i)||h.footing?.occupied(i))continue;
      const floor=this.support(data,i);
      if(floor<-.025||floor>.005){this.hold[i]=h.time+.6;continue}
      const rig=this.rigIndex[i],loop=this.loops[rig],disk=demotion(q,s.rootQ,loop.poses,rig,s.crawler);
      const bestRadius=Math.min(NEAR,Math.hypot(a.x-p.x,a.y-p.y)-GAIN);
      if(rig>=f.count)continue;
      // A giant or crawler must fit the disk it will actually occupy. Keep
      // specialist entries within the tested speed and heading envelope.
      const radius=Math.max(.30,f.restRadius[rig]);
      const minSpeed=(specialist ? .67 : .5)*loop.speed;
      const maxSpeed=(specialist ? 1.3 : 1.4)*loop.speed,minCos=specialist ? .86 : .65;
      if(this.hidden(disk.x,disk.y)<HIDE||!this.clear(disk.x,disk.y,radius,i,-1))continue;
      for(let j=rig;j<f.count;j+=this.loops.length){
        if(f.rig[j]!==rig||f.knockdown[j]>=0||f.mobility[j]<1||f.stepOver[j]>=0||f.stepNear[j]>=0||
          f.steps.stepLeft[j]||f.steps.stepRight[j]||f.steps.stepHip[j])continue;
        const dx=p.x-f.x[j],dy=p.y-f.y[j],d=dx*dx+dy*dy;
        if(d>bestRadius**2||d<MIN**2||f.speed[j]<minSpeed||f.speed[j]>maxSpeed||
           this.hidden(f.x[j],f.y[j])<HIDE||
           dx*Math.cos(f.yaw[j])+dy*Math.sin(f.yaw[j])<minCos*Math.sqrt(d))continue;
        options.push({i,j,d,disk});
      }
    }
    options.sort((a,b)=>a.d-b.d);
    for(const {i,j,disk} of options){
      const a=actors[i],s=sims[i],next=this.incoming(i,j),x=next.q[0],y=next.q[1];
      const approaching=Math.hypot(x-p.x,y-p.y),receding=Math.hypot(a.x-p.x,a.y-p.y);
      if(approaching<MIN||approaching>receding-GAIN||!this.clear(x,y,this.near[i].shoulders!,i,j)||this.hidden(x,y)<HIDE)continue;
      // Prove the placement against the actual collision shapes in isolated
      // scratch state before altering any joint, drive or controller history.
      const test=this.check.data,trial=test.qpos as Float64Array;
      if(this.supports){
        (test.mocap_pos as Float64Array).set(data.mocap_pos as Float64Array);
        (test.mocap_quat as Float64Array).set(data.mocap_quat as Float64Array);
      }
      trial.set(q);trial.set(next.q,s.rootQ);mj.mj_fwdPosition(this.check.model,test);
      if(this.check.sims[0].warningCount())return;
      const floor=this.support(test,i);
      if(floor<-.015||floor>.005||(this.specialist[i]&&!this.check.sims[i].posture().up))continue;
      this.event={slot:i,proxy:j,at:h.time,inId:this.proxyIds[j],outId:this.ids[i],
        approaching,receding,
        margin:Math.min(this.hidden(a.x,a.y),this.hidden(x,y),this.hidden(disk.x,disk.y),this.hidden(f.x[j],f.y[j])),
        floor,inX:x,inY:y,outX:a.x,outY:a.y};
      this.proxyIds[j]=this.ids[i];this.ids[i]=this.event.inId;
      if(f.wild&&this.family)f.wild.type[j]=this.family[this.proxyIds[j]];
      // Wild roles depend on the original neighbourhood. Move the
      // actual draw with the identity, even on a later return trip.
      const outgoing=h.hunt?.roles[i],incoming=f.hunt?.roles[j];
      this.shoves?.forget(j);
      this.acceleration?.forget(j);
      f.adopt(j,disk.x,disk.y,a.vx,a.vy,disk.yaw,disk.phase);
      f.hunt?.replace(j,this.proxyIds[j]);
      f.attention?.replace(j,this.proxyIds[j]);
      this.falls.clear(j);
      q.set(next.q,s.rootQ);v.set(next.v,s.rootV);
      (data.qfrc_applied as Float64Array).fill(0,s.rootV,s.rootV+3);
      (data.qacc_warmstart as Float64Array).fill(0,s.rootV,s.rootV+next.v.length);
      const drive=s.driveForce;
      s.beginControl(false);s.driveForce=drive;
      s.prevAction.set(next.action);s.setAction(next.action);s.muscleLimits();
      mj.mj_forward(model,data);
      h.replace(i,this.event.inId);
      if(incoming!==undefined&&outgoing!==undefined){
        h.hunt!.roles[i]=incoming;
        f.hunt!.roles[j]=outgoing;
      }
      this.hold[i]=h.time+3;
      this.count++;
      break;
    }
  }
}
