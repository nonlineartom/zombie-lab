// A learned close-range residual over the usual locomotion nets. Grip and
// guard are contact mechanics. Neither one advances a pose or sets a velocity.
import { StrikeNet, readStrike, type StrikeOptions } from './strike.ts';
import { Lunge,styleFor,type AttackStyles } from './lunge.ts';
import { AttackNet } from './attackNet.ts';
import type { Pack } from './pack.ts';
import type { Sim } from './sim.ts';
import type { LeadHand } from './leadHand.ts';
import type { PackReach } from './packReach.ts';
import type { Tandem } from './tandem.ts';
import type { FollowThrough } from './follow.ts';

export type Defense = {parry?:boolean; shove?:boolean; vx?:number; vy?:number} | null;
export type Hit = {
  kind:'hand'|'mouth'|'grip'|'parry'|'shove'; i:number; t:number; x:number; y:number; z:number; damage:number;
};
const joints = ['shoulder_y','shoulder_x','shoulder_z','elbow','lumbar_y','neck_y','hip_y'];
const amplitudes = [.54,.32,.36,.82,.26,.19,.10];
const SPEED=7, GRIP=8, INPUTS=9, OUTPUTS=9;
export const interactionSize=INPUTS*OUTPUTS;
// Regenerated with web/training/interaction-search.mjs
export const interactionWeights:number[] = [
  0.2543515399772463,-0.21371592087142996,0.06612972486558943,-0.3474289866209013,0.23114082966011715,-0.08474280706104476,0.4336915486432299,-0.21868391941119902,-0.19779534717093838,
  -0.19354923284108128,0.6645083781584669,0.7775858391393277,-0.20223906296023314,0.20597779070578323,-0.08257519859429148,0.7859096045942673,-0.6170751593604453,0.3106563366040081,
  -1.0348873329187835,-0.42934494498712206,0.4785319748132159,0.19665353115092438,0.4030652800306834,-0.03148042474009346,1.039381782383453,0.1725143244074621,0.8277729641782736,
  0.01873109088175303,0.014184883843011191,-0.4587628602979696,-0.61585230821397,-0.12991981612014486,-0.39334306891704485,-0.09891773897583886,-0.18041847203256275,0.06844849415664406,
  -0.2334120379622954,0.06782686495951022,0.3173957715098176,-0.17756790123246505,-0.4303396714019011,-0.04946866265692272,-0.13326354060179318,0.8306626368342902,-0.665838100884354,
  0.32853574046930006,0.5075876379317289,-0.14825063738857244,-0.28368283871948086,-0.27384570122161844,0.8324753051225668,0.37748239125935723,-0.10700325987458932,0.7435056345400162,
  -0.6509423088366241,-1.0342539831518174,-0.20202780503136286,-0.2435154141064621,1.1025235217247247,-0.2257871947023113,0.5083443178478354,0.4062870050197246,-0.18081872570806856,
  0.5493715190358048,0.35549186930448984,0.5857709945410368,0.624717877197515,-0.06857443678966152,0.322311679096951,-0.21842920039340635,-0.17414899467640066,-0.28577722076956513,
  0.4711590924298308,-0.03901166099937492,-0.09254219854021205,0.14538748274507568,0.3231726570055987,-0.17013040974196292,-0.6876296018782239,0.16613883535442991,0.2557863019456251,
];
const cap=(x:number)=>Math.min(1,Math.max(0,x));
const unit=(x:number)=>Math.min(1,Math.max(-1,x));
interface Contact {
  i:number; b:number; side:number; x:number; y:number; z:number; nx:number; ny:number;
  mouth:boolean; closing:number; force:number;
}
interface Grip {
  body:number; i:number; side:number; start:number; tension:number; bearing:boolean;
  px:number;py:number;pz:number;hx:number;hy:number;hz:number;limit:number;
}
type Effector={g:number;r:number};
type Pressure={x:number;y:number;z:number;i:number;load:number};
type Arm={
  next:number; touch:number; last:number; grip?:Grip; error:number;
  signal:Float64Array; hand:Effector;
};
const armState=(hand:Effector):Arm=>({hand,next:0,touch:0,last:-1,error:0,
  signal:new Float64Array(OUTPUTS)});
const counter=()=>({damage:0,hands:0,mouths:0,latches:0,parries:0,shoves:0,held:0,maxHold:0,gripPull:0,
  handContacts:0,mouthContacts:0,maxForce:0,hitImpulse:0});

export class Interaction {
  pack:Pack;
  private weights:number[];
  private dt:number;
  private player:number;
  private field:Int16Array;
  private side:Int8Array;
  private channel:{k:number;side:number}[][];
  private arms:Arm[][];
  private sternum:{g:number;r:number;half:number}[];
  private press:Pressure|null=null;
  private pad={x:0,y:0,reach:0,v:0};
  private temperament:number[]=[];
  private mouthNext:number[]=[];
  private mouthLast:number[]=[];
  private cooldown=0;
  private guard=0;
  private push=0;
  private previous=false;
  get buttonHeld(){return this.previous}
  private defended=-1;
  private holdoff:number[]=[];
  private locked:number[]=[];
  private loaded=0;
  private f6;
  private event:Hit|null=null;
  private hands=0;
  private contacts:Contact[]=[];
  measure=counter();
  // Optional read-only contact stream. More than one contact can resolve
  // before the next animation frame, including in the same physics step.
  onImpact?:(e:Readonly<Hit>,side:number)=>void;
  private attack?:AttackNet;
  private lunges?:(Lunge|undefined)[];
  private styles?:(Lunge|undefined)[][];
  private roles?:Uint8Array;
  private planner?:StrikeNet;
  private experts?:(AttackNet|undefined)[];
  private selected?:Int8Array;
  tandem?:Tandem;
  reach?:PackReach;
  lead?:LeadHand;
  follow?:FollowThrough;

  /** Optional learned corrections only. The solver, grip limits, cooldowns
   * and impact thresholds are identical in the two conditions. */
  setAttack(roles?:Uint8Array,weights?:readonly number[],options?:StrikeOptions){
    if(weights&&roles?.length!==this.arms.length)throw Error('Expected one persona per body');
    this.attack=weights?new AttackNet(this.arms.length,weights):undefined;
    this.roles=roles;
    if(options&&!weights)throw Error('Strike selection needs a hand policy');
    this.planner=options?new StrikeNet(options.weights):undefined;
    this.experts=options?[undefined,this.attack,new AttackNet(this.arms.length,options.hold),
      new AttackNet(this.arms.length,options.bite)]:undefined;
    this.selected=options?new Int8Array(this.arms.length).fill(-1):undefined;
  }
  setLunges(weights?:readonly (readonly number[]|undefined)[]){
    if(weights&&weights.length!==this.pack.sims.length)throw Error('Expected one entry per body');
    this.lunges=weights?.map((w,i)=>w?new Lunge(this.pack.sims[i],w):undefined);
  }
  setStyles(ids:readonly string[],weights:AttackStyles){
    if(ids.length!==this.pack.sims.length||this.roles?.length!==ids.length)throw Error('Style needs a body and persona per slot');
    this.styles=ids.map((id,i)=>[0,1,2,3].map(role=>{
      const w=styleFor(weights,id,role);
      return w?new Lunge(this.pack.sims[i],w):undefined;
    }));
  }
  private posture(i:number){
    // A body-specific model always wins. Look up identity at the moment
    // of the attack, including after a shuffle or a district handoff.
    return this.lunges?.[i]??this.styles?.[i][this.roles![i]];
  }
  finish(i:number,action:Float32Array){
    return this.posture(i)?.apply(action)??action;
  }
  // A read-only snapshot of the chosen approach, never a hit claim.
  choices(){
    const plans=this.selected?.slice();
    if(plans)for(let i=0;i<plans.length;i++){
      // An armless rig has no hand action. Only a trained head-first
      // approach can translate a plan into an attack on this body.
      if(plans[i]>=0&&this.arms[i].every(a=>a.hand.g<0))plans[i]=this.posture(i)?3:-1;
    }
    return plans;
  }
  private disengage(i:number){
    this.tandem?.clear(i);
    this.reach?.clear(i);
    this.lead?.clear(i);
    this.follow?.clear(i);
    this.posture(i)?.clear();
    if(this.selected){
      const prior=this.selected[i];
      if(prior>=0)this.experts![prior]?.clear(i);
      this.selected[i]=-1;
    }else this.attack?.clear(i);
  }
  private plan(i:number,dist:number){
    if(!this.planner)return this.attack;
    if(this.selected![i]<0){
      const role=this.roles![i];
      readStrike(this.pack.sims[i],this.arms[i],role,this.temperament[i],this.planner.x);
      this.selected![i]=this.planner.choose(role);
      this.follow?.start(i,this.planner.x);
    }else if(this.follow){
      const old=this.selected![i];
      const next=this.follow.next(i,this.pack.sims,this.arms,this.roles![i],this.temperament[i],old,dist);
      if(old!==next){
        this.experts![old]?.clear(i);
        this.selected![i]=next;
      }
    }
    return this.experts![this.selected![i]];
  }

  constructor(pack:Pack,weights=interactionWeights){
    this.pack=pack;this.weights=weights;
    const {mj,model,sims}=pack;
    this.dt=sims[0].dt;this.player=sims[0].playerBody;
    this.f6=new mj.DoubleBuffer(6);
    this.field=new Int16Array(model.nbody).fill(-1);
    this.side=new Int8Array(model.ngeom).fill(-1);
    this.channel=sims.map((s,i)=>{
      this.field[s.pelvis]=i;
      return Array.from({length:s.nAct},(_,k)=>{
        const n=mj.mj_id2name(model,19,s.firstMotor+k)!.replace(s.suffix,'').slice(2);
        return {k:joints.indexOf(n.replace(/^[lr]_/,'') ),side:n[1]==='_'?(n[0]==='l'?0:1):-1};
      });
    });
    this.sternum=sims.map(s=>{
      const g=mj.mj_name2id(model,5,'chest'+s.suffix);
      return {g,r:Number(model.geom_size[3*g]),half:Number(model.geom_size[3*g+1])};
    });
    this.arms=sims.map(s=>{
      for(const name of ['head','head2']){
        const head=mj.mj_name2id(model,5,name+s.suffix);
        if(head>=0)this.side[head]=2;
      }
      return ['l_hand','r_hand'].map((name,k)=>{
        const g=mj.mj_name2id(model,5,name+s.suffix);
        if(g>=0)this.side[g]=k;
        return armState({g,r:g<0?0:Number(model.geom_size[3*g])});
      });
    });
    this.reset(0);
  }
  reset(seed:number,weights=this.weights) {
    if(weights.length!==0&&(weights.length!==interactionSize||!weights.every(Number.isFinite)))throw Error('Invalid interaction controller');
    this.weights=weights;
    let v=(seed^0xd17655c3)>>>0;
    const rnd=()=>((v=(Math.imul(v,1664525)+1013904223)>>>0)/4294967296);
    this.guard=this.push=this.cooldown=this.hands=this.loaded=0;
    this.previous=false;this.defended=-1;this.press=null;
    this.measure=counter();this.contacts=[];this.event=null;
    for(const i of this.pack.sims.keys()){
      this.disengage(i);
      this.styles?.[i].forEach(net=>net?.clear());
      this.arms[i]=this.arms[i].map(a=>armState(a.hand));
      this.temperament[i]=rnd()*2-1;
      this.mouthNext[i]=this.holdoff[i]=this.locked[i]=0;
      this.mouthLast[i]=-1;
    }
  }
  /** A slot cannot leave the solver mid-attack, in contact or during a
   * grip, parry, shove or recovery. Include contacts carried between
   * physics steps and the short lockouts following the last impact. */
  occupied(i:number) {
    const t=this.pack.data.time;
    if(this.press?.i===i||this.contacts.some(c=>c.i===i)||
       (this.defended===i&&Math.max(this.guard,this.push,this.cooldown)>t)||
       this.holdoff[i]>t||this.locked[i]>t||this.mouthNext[i]>t||t-this.mouthLast[i]<.6||
       (this.event?.i===i&&t-this.event.t<1))return true;
    for(const a of this.arms[i]){
      if(a.grip||a.next>t||t-a.last<.6||a.signal.some(value=>value!==0))return true;
    }
    return false;
  }
  /** Reset one unoccupied combatant. Do not release other grips or reset
   * the player's defense, the event log, accumulated damage or scores. */
  replace(i:number,id:number,seed:number) {
    if(this.occupied(i))throw Error('Cannot replace an engaged combatant');
    // Continue the same private temperament sequence used in reset().
    // An individual gets its original temperament on a later promotion.
    let v=(seed^0xd17655c3)>>>0;
    for(let k=0;k<=id;k++)v=(Math.imul(v,1664525)+1013904223)>>>0;
    this.temperament[i]=v/4294967296*2-1;
    this.disengage(i);
    this.styles?.[i].forEach(net=>net?.clear());
    this.arms[i]=this.arms[i].map(a=>armState(a.hand));
    this.mouthNext[i]=this.holdoff[i]=this.locked[i]=0;
    this.mouthLast[i]=-1;
    if(this.defended===i)this.defended=-1;
  }
  /** One evaluation per 20 ms decision. Both arms use the same learned
   * coefficients, in mirror coordinates. A one-armed body never gets a fake hand. */
  speed(i:number,unaware=false){
    if(!this.weights.length)return 1;
    const s=this.pack.sims[i],d=this.pack.data,q=d.qpos as Float64Array,v=d.qvel as Float64Array;
    const px=q[s.pxQ],py=q[s.pyQ],dx=px-q[s.rootQ],dy=py-q[s.rootQ+1],dist=Math.max(.01,Math.hypot(dx,dy));
    const pose=s.posture(),near=unaware?0:cap((1.86-dist)/.68);
    if(!near||s.out>0||(!s.crawler&&!pose.up)){
      for(const arm of this.arms[i])arm.signal.fill(0);
      this.disengage(i);
      return 1;
    }
    if(this.tandem?.wait(i,this.pack.sims,this.arms,this.roles![i],this.temperament[i],dist))return 1;
    const R=s.pelvisR(),flank=(R[1]*dx+R[4]*dy)/dist;
    const closing=((v[s.rootV]-v[s.pxV])*dx+(v[s.rootV+1]-v[s.pyV])*dy)/dist;
    const a=this.arms[i],g=d.geom_xpos as Float64Array;
    const attack=this.plan(i,dist);
    let n=0,total=0;
    for(let j=0;j<2;j++){
      const hand=a[j].hand;
      if(hand.g<0)continue;
      const u=3*hand.g;
      const gap=Math.hypot(g[u]-px,g[u+1]-py)-.22-hand.r;
      const x=[1,unit((dist-.84)*1.85),unit(closing*.65),cap(1-gap*2.5),Number(!!a[j].grip),
        Number(!!a[1-j].grip),(1-j*2)*flank,this.temperament[i],2*s.ctx[j]-1];
      const sign=1-j*2;
      const off=sign*((g[u+1]-py)*dx-(g[u]-px)*dy)/dist,height=g[u+2]-Number(d.xpos[3*this.player+2]);
      const slip=sign*(v[s.pyV]*dx-v[s.pxV]*dy)/dist,deflected=this.holdoff[i]>d.time,since=d.time-a[j].last;
      const correction=attack?.run(i,j,this.roles![i],x,gap,off,height,slip,deflected,since);
      const handed=this.lead?.move(i,j,s,a,this.roles![i],x,gap,off,height,slip,deflected,since);
      const shared=this.reach?.sense(i,j,this.pack.sims,this.arms,this.roles![i],x,gap,
        off,height,slip,deflected,since);
      const out=a[j].signal;
      for(let k=0;k<OUTPUTS;k++){
        let value=0;
        for(let f=0;f<INPUTS;f++)value+=x[f]*this.weights[k*INPUTS+f];
        if(correction)value+=correction[k];
        if(shared)value+=shared[k];
        if(handed&&k<handed.length)value+=handed[k];
        out[k]+=.36*(near*Math.tanh(value)-out[k]);
      }
      n++;total+=out[SPEED];
    }
    const lunge=this.posture(i)?.sense(s,this.roles?.[i]??0,dist,
      this.contacts.some(c=>c.i===i),this.holdoff[i]>d.time,d.time-this.mouthLast[i])??1;
    return Math.exp(1.12*total/Math.max(1,n))*lunge;
  }
  modulate(i:number,action:Float32Array){
    if(!this.weights.length)return action;
    const a=this.arms[i],layout=this.channel[i],n=Number(a[0].hand.g>=0)+Number(a[1].hand.g>=0);
    for(let j=0;j<layout.length;j++){
      const {k,side}=layout[j];
      if(k<0)continue;
      const x=side<0?(a[0].signal[k]+a[1].signal[k])/Math.max(n,1):a[side].signal[k];
      // The raw actor can overshoot both stops, especially the elbow. Residual
      // corrections operate in the same clipped space that Sim.setAction uses.
      if(x)action[j]=unit(action[j])+amplitudes[k]*x;
    }
    return action;
  }
  private report(kind:Hit['kind'],c:Contact,damage=0){
    const {i,x,y,z}=c;
    this.event={kind,i,t:this.pack.data.time,x,y,z,damage};
    this.follow?.observe(this.event);
    this.onImpact?.(this.event,c.side);
  }
  private bind(c:Contact,a:Arm,s:Sim,t:number){
    const {xpos:x,xmat:r}=this.pack.data, b=3*c.b,m=9*c.b,p=3*this.player;
    const dx=c.x-Number(x[b]),dy=c.y-Number(x[b+1]),dz=c.z-Number(x[b+2]);
    const local=(k:number)=>dx*Number(r[m+k])+dy*Number(r[m+3+k])+dz*Number(r[m+6+k]);
    a.grip={body:c.b,i:c.i,side:c.side,start:t,bearing:false,tension:0,
      px:c.x-Number(x[p]),py:c.y-Number(x[p+1]),pz:c.z-Number(x[p+2]),
      hx:local(0),hy:local(1),hz:local(2),
      limit:Math.min(145,105*Math.sqrt(s.totalMass/70)*s.ctx[c.side])};
    this.hands++;
  }
  private release(a:Arm,t:number){
    if(!a.grip)return;
    this.measure.maxHold=Math.max(this.measure.maxHold,t-a.grip.start);
    if(a.grip.bearing)this.loaded--;
    a.grip=undefined;a.next=t+.41;this.hands--;
  }
  /** Force and reaction at a measured point. xfrc is a world-space wrench
   * about each body's inertial centre, so include r × F for both endpoints. */
  private reaction(b:number,x:number,y:number,z:number,fx:number,fy:number,fz:number){
    const d=this.pack.data,c=d.xipos as Float64Array,v=d.xfrc_applied as Float64Array;
    for(let k=0;k<2;k++){
      const id=k?this.player:b,w=k?-1:1;
      const rx=x-c[id*3],ry=y-c[id*3+1],rz=z-c[id*3+2],o=id*6;
      v[o]+=fx*w;v[o+1]+=fy*w;v[o+2]+=fz*w;
      v[o+3]+=w*(ry*fz-rz*fy);v[o+4]+=w*(rz*fx-rx*fz);v[o+5]+=w*(rx*fy-ry*fx);
    }
    this.measure.maxForce=Math.max(this.measure.maxForce,Math.hypot(fx,fy,fz));
  }
  private anchor(a:Arm,t:number){
    const g=a.grip!;
    const {xpos:x,xmat:r}=this.pack.data,b=3*g.body,m=9*g.body,p=3*this.player;
    const off=(k:number)=>g.hx*Number(r[m+k])+g.hy*Number(r[m+k+1])+g.hz*Number(r[m+k+2]);
    const dx=g.px+Number(x[p])-Number(x[b])-off(0);
    const dy=g.py+Number(x[p+1])-Number(x[b+1])-off(3);
    const dz=g.pz+Number(x[p+2])-Number(x[b+2])-off(6);
    const stretch=Math.hypot(dx,dy,dz),speed=(stretch-a.error)/this.dt;
    a.error=stretch;
    // No long-range pull, welding or locked poses. Anchor only while solver
    // contact survives, with limited compliance and finite frictional strength.
    if(t-a.last>this.dt*.5||stretch>.058||t-g.start>1.25||a.signal[GRIP]<-.42||
       this.pack.sims[g.i].out>0||this.holdoff[g.i]>t){this.release(a,t);return}
    this.measure.held+=this.dt;
    this.measure.maxHold=Math.max(this.measure.maxHold,t-g.start);
    const load=Math.max(0,stretch*1640+speed*18);
    if(load>g.limit*1.35){this.release(a,t);return}
    const scale=Math.min(load,g.limit)/Math.max(.0001,stretch);
    g.tension+=Math.min(load,g.limit)*this.dt;
    this.measure.gripPull+=Math.min(load,g.limit)*this.dt;
    this.reaction(g.body,g.px+Number(x[p]),g.py+Number(x[p+1]),g.pz+Number(x[p+2]),dx*scale,dy*scale,dz*scale);
  }
  private act(input:Defense,t:number){
    const held=!!(input?.parry||input?.shove);
    if(held&&!this.previous&&t>=this.cooldown){
      this.defended=-1;
      if(input?.shove){this.push=t+.24;this.cooldown=t+.77}
      else {this.guard=t+.22;this.cooldown=t+.52}
    }
    this.previous=held;
  }
  private defend(c:Contact,t:number) {
    if((this.guard<=t&&this.push<=t)||(this.defended>=0&&this.defended!==c.i))return false;
    if(this.guard>t&&!(c.side<2&&c.side>=0||c.mouth))return false;
    if(this.defended<0){
      this.defended=c.i;
      if(this.guard>t){this.measure.parries++;this.report('parry',c)}
      else{
        this.measure.shoves++;this.report('shove',c);
        // Commit the push axis on first actual contact. A moving attacker
        // can turn aside. There is no magnetic tracking of the target.
        const q=this.pack.data.qpos as Float64Array,s=this.pack.sims[c.i];
        const x=q[s.rootQ]-q[s.pxQ],y=q[s.rootQ+1]-q[s.pyQ],r=Math.max(.01,Math.hypot(x,y));
        this.pad={x:x/r,y:y/r,reach:.22,v:0};
      }
      this.holdoff[c.i]=this.cooldown;
      for(const a of this.arms[c.i])this.release(a,t);
    }
    return true;
  }
  /** The upright player's cylinder has no articulated hands. Model the
   * two palms as a compliant short-stroke piston in front of the shoulders.
   * Only an intersection with the original aggressor's chest capsule can
   * transmit force, and one push can never select a second opponent. */
  private brace(t:number){
    this.press=null;
    if(this.defended<0||t>=this.push)return;
    const i=this.defended,pad=this.pad,{g,r,half}=this.sternum[i];
    if(g<0)return;
    const {data:d,sims}=this.pack,s=sims[i];
    const p=d.xpos as Float64Array,geom=d.geom_xpos as Float64Array,R=d.geom_xmat as Float64Array;
    const P=this.player*3,G=g*3,A=g*9;
    const sx=p[P],sy=p[P+1],sz=p[P+2]+1.29;
    const tx=geom[G]-sx,ty=geom[G+1]-sy,tz=geom[G+2]-sz;
    const w=half*unit(-(R[A+2]*tx+R[A+5]*ty+R[A+8]*tz)/Math.max(.001,half));
    const dx=tx+w*R[A+2],dy=ty+w*R[A+5],dz=tz+w*R[A+8];
    const distance=Math.max(.01,Math.hypot(dx,dy,dz)),gap=distance-r;
    const front=dx*pad.x+dy*pad.y,side=dx*pad.y-dy*pad.x;
    let load=0;
    if(front>.02&&Math.abs(side)<.27+r&&gap<=pad.reach&&gap<=.72){
      const nx=dx/distance,ny=dy/distance,nz=dz/distance;
      const x=sx+gap*nx,y=sy+gap*ny,z=sz+gap*nz;
      const body=s.geomBody[g],v=d.cvel as Float64Array,o=6*body,root=d.subtree_com as Float64Array;
      const u=x-root[s.pelvis*3],b=y-root[s.pelvis*3+1],a=z-root[s.pelvis*3+2];
      const approach=nx*(v[o+3]+v[o+1]*a-v[o+2]*b-v[this.player*6+3])+
        ny*(v[o+4]+v[o+2]*u-v[o]*a-v[this.player*6+4])+
        nz*(v[o+5]+v[o]*b-v[o+1]*u-v[this.player*6+5]);
      load=Math.min(650,Math.max(0,(pad.reach-gap)*8200+(pad.v-approach)*125));
      if(load>0){
        this.press={i,x,y,z,load};
        this.reaction(body,x,y,z,nx*load,ny*load,nz*load);
      }
    }
    // Two arms together. Maximum force falls to zero at full extension speed.
    const drive=590*cap(1-pad.v/5.6);
    pad.v+=this.dt*(drive-load)/4.6;
    pad.reach+=this.dt*pad.v;
    if(pad.reach>=.72){pad.reach=.72;pad.v=Math.min(0,pad.v)}
    if(pad.reach<.18){pad.reach=.18;pad.v=Math.max(0,pad.v)}
  }
  private impact(c:Contact,t:number){
    const m=this.measure,i=c.i,s=this.pack.sims[i],hand=c.side===0||c.side===1;
    const blocked=this.defend(c,t);
    if(!hand&&!c.mouth)return;
    const a=this.arms[i][c.side] as Arm|undefined;
    const fresh=t-(a?a.last:this.mouthLast[i])>.11;
    if(a){
      if(fresh){a.touch=t;m.handContacts++}
      a.last=t;
      if(a.grip&&!a.grip.bearing&&t-a.grip.start>=.06&&a.grip.tension>.24){
        // Count a latch only after sustained contact that really transmits load.
        a.grip.bearing=true;this.loaded++;m.latches++;this.report('grip',c);
      }
      if(!blocked&&!a.grip&&a.signal[GRIP]>.18&&s.ctx[c.side]>.16&&t>=a.next&&
          t-a.touch>=.01&&this.holdoff[i]<=t&&c.force>3&&s.out<=0){
        a.error=0;this.bind(c,a,s,t);
      }
    }else{
      if(fresh)m.mouthContacts++;
      this.mouthLast[i]=t;
    }
    if(blocked||!fresh||(c.mouth?this.mouthNext:this.locked)[i]>t||c.closing<.28||s.out>0)return;
    const impulse=c.force*.005; // over one 200 Hz step, whatever step this world is on
    if(impulse<.055)return;
    // Impact needs closing speed and normal impulse. A resting hand never ticks damage.
    const dmg=Math.max(1,Math.round((c.mouth?10.6:4.4)*Math.min(2.25,.55*c.closing+.55*Math.sqrt(impulse))));
    m.damage+=dmg;m.hitImpulse+=impulse;
    if(c.mouth)m.mouths++;else m.hands++;
    if(c.mouth)this.mouthNext[i]=t+.50;else this.locked[i]=t+.30;
    this.report(c.mouth?'mouth':'hand',c,dmg);
  }
  private read(t:number){
    const {mj,model,data:d,sims}=this.pack,s=sims[0],p=this.player;
    const cvel=d.cvel as Float64Array,com=d.subtree_com as Float64Array;
    const next:Contact[]=[];
    const cs=d.contact;
    for(let k=0;k<d.ncon;k++){
      const c=cs.get(k)!;
      const g1=c.geom1,g2=c.geom2,b1=s.geomBody[g1],b2=s.geomBody[g2];
      if(c.dist>0||b1!==p&&b2!==p){c.delete();continue}
      const geom=b1===p?g2:g1,body=s.geomBody[geom],root=s.bodyRoot[body],i=this.field[root];
      if(i<0){c.delete();continue}
      const pos=c.pos as Float64Array,fr=c.frame as Float64Array,x=pos[0],y=pos[1],z=pos[2],sign=b1===p?1:-1;
      const nx=sign*fr[0],ny=sign*fr[1],nz=sign*fr[2],side=this.side[geom];
      const vx=(id:number)=>{const j=id*6,r=s.bodyRoot[id]*3;
        const dx=x-com[r],dy=y-com[r+1],dz=z-com[r+2];
        return nx*(cvel[j+3]+cvel[j+1]*dz-cvel[j+2]*dy)+
          ny*(cvel[j+4]+cvel[j+2]*dx-cvel[j]*dz)+nz*(cvel[j+5]+cvel[j]*dy-cvel[j+1]*dx)};
      const closing=vx(p)-vx(body);
      let mouth=false;
      if(side===2){
        const mat=d.xmat as Float64Array,r=body*9;
        const facing=-(nx*mat[r]+ny*mat[r+3]+nz*mat[r+6]);
        const high=-(nx*mat[r+2]+ny*mat[r+5]+nz*mat[r+8]);
        // Each fitted skull is a sphere. Only the frontal,
        // lower patch is a mouth. A back-of-head or forehead hit scores zero.
        mouth=facing>.57&&high<.02&&high>-.82;
      }
      mj.mj_contactForce(model,d,k,this.f6);
      const force=Number(this.f6.GetView()[0]);
      if(force>.01){
        const hit={i,b:body,side,x,y,z,nx,ny,closing,force,mouth};
        this.impact(hit,t);
        next.push(hit);
      }
      c.delete();
    }
    cs.delete();this.contacts=next;
    if(this.hands)for(const pair of this.arms)for(const a of pair)if(a.grip&&a.last<t)this.release(a,t);
  }
  /** Replaces one Pack.step, *not* a whole 50 Hz decision. */
  step(vx:number,vy:number,capForce:number,input:Defense=null){
    const {data}=this.pack,t=data.time;
    this.act(input,t);
    let shove:Contact|undefined;
    if(this.guard>t||this.push>t){
      for(const c of this.contacts)if(this.defend(c,t)&&(!shove||c.force>shove.force))shove=c;
    }
    this.brace(t);
    if(shove&&!this.press){
        const c=shove;
        const limit=Math.min(this.push>t?590:225,Number(this.pack.model.body_mass[c.b])*82);
        this.reaction(c.b,c.x,c.y,c.z,c.nx*limit,c.ny*limit,0);
    }
    if(this.hands)for(const pair of this.arms)for(const a of pair)if(a.grip)this.anchor(a,t);
    this.pack.step(vx,vy,capForce);
    if(shove||this.press||this.hands)(data.xfrc_applied as Float64Array).fill(0);
    this.read(data.time);
  }
  stats(){
    const m=this.measure,t=this.pack.data.time;
    return {hp:Math.max(0,100-m.damage),damage:m.damage,hands:m.hands,mouths:m.mouths,latches:m.latches,
      grips:this.loaded,parries:m.parries,shoves:m.shoves,guard:Math.max(0,this.guard-t),
      push:Math.max(0,this.push-t),ready:Math.max(0,this.cooldown-t),event:this.event,press:this.press,
      target:this.defended>=0&&t<Math.max(this.guard,this.push)?this.defended:-1,
      pad:this.defended>=0&&t<this.push?{...this.pad}:null};
  }
  dispose(){this.f6.delete()}
}
