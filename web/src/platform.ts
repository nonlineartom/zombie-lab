// Single unbroken vertical face. No invisible holds, walkable seams or ramps.
import type { Pack } from './pack.ts';
import type { DoubleBuffer } from '@mujoco/mujoco';
import type { Actor, Motion } from './hordeWorld.ts';
import { LoadPolicy, EXTRA } from './loadPolicy.ts';
import { HX, HY } from './arena.ts';
import { BodyStack } from './bodyStack.ts';
import { platformBearing } from './spawnTrig.ts';

export const DECK = {x:1.8,y:0,w:3.6,d:4.6,h:2.90};
export const SETBACK=.30;
export function platformXml(h=DECK.h){
  const box=(id:string,x:number,y:number,w:number,d:number,h:number)=>
    '<geom name="'+id+'" class="world" type="box" size="'+[w/2,d/2,h/2].join(' ')+'" pos="'+[x,y,h/2].join(' ')+'"/>';
  return box('deck',DECK.x,DECK.y,DECK.w,DECK.d,h)+[-1,1].map(side=>
    box('end'+side,side*(HX+.2),0,.4,2*HY+.8,3.5)+box('side'+side,0,side*(HY+.2),HX*2,.4,3.5)).join('');
}
export function platformStarts(ids:string[],rnd:()=>number,wide=false){
  // Beyond 30 rigs bounding circles can occupy more than the available
  // ground. Use rotated footprint bounds for these larger groups.
  if(ids.length>30)return fieldStarts(ids,rnd,wide?'wide':'near');
  // Shuffle the cast, then draw clear ground for every body. No pile, designated
  // climber or chosen arrival order. A solo gets the same unobstructed target.
  const slots=ids.map((_,i)=>i),radii=ids.map(id=>id==='legless'?1.19:id==='bloated_giant'?.84:.46);
  for(let i=slots.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[slots[i],slots[j]]=[slots[j],slots[i]]}
  const out:{x:number;y:number;yaw:number}[]=[];
  const goalY=(rnd()-.5)*.3;
  for(const i of slots) {
    for(let k=0;;k++){
      if(k===5000)return fieldStarts(ids,rnd,wide?'wide':'near');
      const s=ids.length===1, l=wide?1.6:1;
      const x=-.32-radii[i]-rnd()*(s?3.6:Math.min(7,l*3.5+k*.004));
      const y=(rnd()-.5)*(s?1.8:Math.min(10,4.85*l+k*.004));
      if(out.some((p,j)=>Math.hypot(x-p.x,y-p.y)<radii[i]+radii[j]))continue;
      out[i]={x,y,yaw:platformBearing(goalY-y,SETBACK-x)+(rnd()-.5)*.43};
      break;
    }
  }
  return {player:{x:SETBACK,y:goalY},spawns:out};
}

// A dense approach samples the order, facing and location of the entire cast.
// Spacing follows each collider's measured bind-pose bounds. Only spawn placement
// changes. There are no lanes, walls or barriers holding a group together.
const extents:Record<string,number[]>={
  office_worker:[.12,.23,.37],hoodie_premium:[.15,.23,.38],nurse:[.12,.22,.35],
  farmer:[.12,.21,.40],legless:[.10,.83,.21],hoodie_teen:[.15,.23,.38],
  one_arm:[.17,.21,.36],mutant_arm:[.13,.28,.45],lanky_stalker:[.10,.22,.24],
  builder:[.20,.27,.49],bloated_giant:[.40,.52,.87],
};
export function closeStarts(ids:string[],rnd:()=>number) {
  const order=ids.map((_,i)=>i);
  for(let i=ids.length-1;i>0;i--){
    const k=Math.floor(rnd()*(i+1));[order[k],order[i]]=[order[i],order[k]];
  }
  const y=(rnd()-.5)*.30,spawns:{x:number;y:number;yaw:number}[]=[];
  const lanes=ids.length<=4?1:ids.length>30?5:3;
  const rows=Array.from({length:lanes},()=>.10+.36*rnd());
  const lateral=lanes===1?[y]:lanes===5?[-2.72+y,-1.36+y,y,1.36+y,2.72+y]:[-1.36+y,y,1.36+y];
  const spread=lanes===1?.27:.095;
  for(const idx of order){
    const [back,front,width]=extents[ids[idx]];
    const row=rows.indexOf(Math.min(...rows));
    const yaw=(rnd()-.5)*.22;
    const x=-rows[row]-front-width*Math.abs(yaw)-.045;
    spawns[idx]={x,y:lateral[row]+(rnd()-.5)*spread,yaw};
    rows[row]=-x+back+width*Math.abs(yaw)+.075+.22*rnd();
  }
  return {player:{x:SETBACK,y},spawns};
}
// A moving pack with room on either side. Place non-overlapping rotated
// bind-pose bounds on open ground. No release times, queues or fixed lanes.
// With a run-up, only the teenager starts behind the group, as in closeStarts.
export function fieldStarts(ids:string[],rnd:()=>number,zone:'back'|'near'|'wide'='back'){
  const y=(rnd()-.5)*.30,order=ids.map((_,i)=>i);
  for(let j=order.length-1;j>0;j--){
    const k=Math.floor(rnd()*(j+1));[order[j],order[k]]=[order[k],order[j]];
  }
  const spawns:{x:number;y:number;yaw:number}[]=[];
  const boxes:{x0:number;x1:number;y0:number;y1:number}[]=[];
  const large=ids.length>12,full=ids.length>30||zone!=='back';
  for(const i of order){
    const [back,front,width]=extents[ids[i]];
    for(let k=0;;k++){
      if(k===3200)return pressStarts(ids,rnd);
      const extra=Math.min(1,k/140);
      const range=Math.min(1,k/380);
      const x=full?(zone==='back'?-7.48+rnd()*(4.6+1.33*range):-1.56-rnd()*(zone==='wide'?5.9:3.46+range*2.07))
        :-7.55+rnd()*((large?4.59:3.25)+1.24*extra);
      const span=zone==='wide'?10.7:zone==='near'?5.5:3.38;
      const dy=(rnd()-.5)*(full?(span+(13.05-span)*range):((large?2.98:2.08)+1.91*extra+Math.max(0,k-240)*.002));
      const yaw=platformBearing(-dy,SETBACK-x)+(rnd()-.5)*.25,w=width*Math.abs(yaw);
      const low=Math.min(-yaw*back,yaw*front),high=Math.max(-yaw*back,yaw*front);
      const x0=x-back-w-.02,x1=x+front+w+.02,y0=dy+low-width-.02,y1=dy+high+width+.02;
      if(boxes.some(b=>x0<b.x1&&x1>b.x0&&y0<b.y1&&y1>b.y0))continue;
      spawns[i]={x,y:y+dy,yaw};boxes.push({x0,x1,y0,y1});break;
    }
  }
  return {player:{x:SETBACK,y},spawns};
}
// Bodies can arrive at the wall shoulder to shoulder from oblique angles.
// Sample a handful of clear ground positions per rig, packing a narrow front
// first, then widening if it fills. Nothing retains the formation after reset.
export function pressStarts(ids:string[],rnd:()=>number){
  const y=(rnd()-.5)*.3,front=.08+.38*rnd(),drift=(rnd()-.5)*.28;
  const order=ids.map((_,j)=>j);
  for(let i=ids.length-1;i;i--){
    const k=Math.floor(rnd()*(i+1));[order[k],order[i]]=[order[i],order[k]];
  }
  const spawns:{x:number;y:number;yaw:number}[]=[];
  const boxes:{rear:number;low:number;high:number}[]=[];
  for(const i of order){
    const [back,nose,width]=extents[ids[i]];
    let best=100,chosen:{rear:number;low:number;high:number}|undefined;
    for(let k=0;k<540;k++){
      const lateral=k<180?(rnd()+rnd()-1)*(1.55+Math.min(3.9,k*.062)):(rnd()-.5)*13.32;
      const yaw=Math.max(-.52,Math.min(.52,drift-.33*lateral+.44*(rnd()-.5)))*(ids.length>30?.62:1);
      const low=lateral+Math.min(-yaw*back,yaw*nose)-width-.018;
      const high=lateral+Math.max(-yaw*back,yaw*nose)+width+.018;
      let x=front;
      for(const box of boxes)if(low<box.high&&high>box.low)x=Math.max(x,box.rear);
      const pad=width*Math.abs(yaw)+.021;
      x+=nose+pad+.117*rnd();
      const score=x+Math.abs(lateral)*(ids.length>30?.79:1.05)+.69*rnd();
      if(score<best&&x+back+pad<7.95){
        best=score;
        spawns[i]={x:-x,y:y+lateral,yaw};chosen={rear:x+back+pad,low,high};
      }
      if(k>=9&&spawns[i])break;
    }
    if(!chosen)throw Error('No room for a pressure start');
    boxes.push(chosen);
  }
  return {player:{x:SETBACK,y},spawns};
}

export type PlatformOptions = {press?:boolean;field?:boolean;monitor?:boolean;dense?:boolean;h?:number; weights?:number[]; generation?:number};
export type Attempt = {i:number;t:number;gap:number;height:number;lift:number;load:number;on:number;link:number;feet:number};
interface Strike {i:number;t:number;part:string;x:number;y:number;z:number;force:number;lift:number}
const empty=():Attempt=>({i:-1,t:0,gap:20,height:0,lift:0,load:0,on:-1,link:0,feet:0});
const clamp=(x:number)=>Math.min(1,Math.max(0,x));

// A shared residual policy. The feature vector is local to one body, with no
// identity, time, spawn position, seed, waypoints or phase of the trial.
// All coefficients, including signs, are learned. Zero weights give the
// unmodified locomotion policies looking directly at the player.
const channels=['shoulder_y','shoulder_x','shoulder_z','elbow','lumbar_y','hip_y','knee','ankle_y','hip_x','lumbar_x'];
const limits=[1.44,.77,.88,1.05,.45,.33,.32,.34,.20,.25];
export const nFeature=9,nOutput=channels.length+3,nWeights=nFeature*nOutput;
export class PlatformTrial {
  pack:Pack;
  options:PlatformOptions;
  readonly stack?:BodyStack;
  h:number;
  private feedback:LoadPolicy[]=[];
  private map:Int16Array[];
  private left:Int8Array[];
  private rest:number[];
  private tips:{g:number;r:number;l:number}[][];
  private weights:number[];
  private signal:Float64Array[];
  private force:number[];
  private core:number[];
  private heights:number[];
  private hitForce:Float64Array;
  private footForce:Float64Array;
  private soleForce:Float64Array;
  private palmForce:Float64Array;
  private cx:Float64Array;
  private cy:Float64Array;
  supportPoint:{x:number;y:number;z:number;up:number;normal:number}|null=null;
  bearing:{x:number;y:number;z:number;up:number;i:number;on:number;lift:number;t:number;duration:number}|null=null;
  private spans:Float64Array;
  private bearings=new Set<number>();
  longest=0;
  private history:Float64Array[];
  private previous=new Float64Array(0);
  private ptr=0;
  private deposits=new Set<string>();
  best=empty();bestLift=empty();bestAssisted=empty(); bestEach:Attempt[]=[];
  contact:Attempt|null=null; assisted:Attempt|null=null;
  strike:Strike|null=null;
  pushOff:Attempt|null=null;
  private supportByActor:Attempt[]=[];
  novelty=0;
  supports=0;
  lastSupport:Attempt|null=null;
  hand=empty();
  progress=0;
  attempt=empty();
  maxZ=0;
  peaks:number[]=[];
  constructor(pack:Pack,options:PlatformOptions) {

    this.pack=pack;this.options=options;this.h=options.h??DECK.h;
    const {model,mj,sims}=pack;
    if(options.monitor)this.stack=new BodyStack(sims.length);
    this.rest=sims.map(s=>Number(model.qpos0[s.rootQ+2]));
    const names=sims.map(s=>Array.from({length:s.nAct},(_,k)=>mj.mj_id2name(model,19,s.firstMotor+k)!.replace(s.suffix,'').slice(2)));
    this.map=names.map(a=>Int16Array.from(a,n=>channels.indexOf(n.replace(/^[lr]_/,'') )));
    this.left=names.map(a=>Int8Array.from(a,n=>n.startsWith('l_')?1:n.startsWith('r_')?-1:0));
    this.tips=sims.map(s=>['l_hand','r_hand','head'].flatMap(n=>{
      const g=mj.mj_name2id(model,5,n+s.suffix);
      return g<0?[]:[{g,r:Number(model.geom_size[g*3]),l:Number(model.geom_size[g*3+1])}];
    }));
    this.weights=options.weights??[];
    this.signal=sims.map(()=>new Float64Array(nOutput));
    this.force=Array(sims.length**2).fill(0);
    this.core=this.force.slice();this.heights=this.force.slice();
    this.hitForce=new Float64Array(sims.length);
    this.footForce=new Float64Array(sims.length);
    this.soleForce=new Float64Array(2*sims.length);
    this.palmForce=new Float64Array(sims.length);
    this.spans=new Float64Array(sims.length);
    this.cx=new Float64Array(this.force.length);this.cy=this.cx.slice();
    this.history=Array.from({length:10},()=>new Float64Array(this.force.length));
    this.previous=new Float64Array(sims.length);
  }
  reset(weights=this.options.weights??[]){
    const layers=weights.length===nWeights+EXTRA?1:Math.max(0,(weights.length-nWeights)/(EXTRA+1));
    if(!Number.isInteger(layers)||layers>5)throw Error('Unexpected load layer count');
    if(this.feedback.length!==layers)this.feedback=Array.from({length:layers},()=>new LoadPolicy(this.pack));
    for(const layer of this.feedback)layer.reset();
    if(weights.length && (weights.length<nWeights || !weights.every(Number.isFinite)))throw Error('Bad residual weights');
    this.weights=weights;
    this.stack?.reset();this.footForce.fill(0);
    this.contact=this.assisted=this.lastSupport=null;
    this.strike=this.pushOff=this.supportPoint=this.bearing=null;this.supportByActor=this.pack.sims.map(empty);
    this.spans.fill(0);this.bearings.clear();this.longest=0;
    this.best=empty();this.progress=0;this.attempt=empty();this.hand=empty();this.bestLift=empty();this.bestAssisted=empty();this.bestEach=this.pack.sims.map(empty);
    this.peaks=this.pack.sims.map(()=>0);
    this.novelty=this.maxZ=this.supports=this.ptr=0;this.deposits.clear();
    this.signal.forEach(s=>s.fill(0));
    this.history.forEach(r=>r.fill(0));this.previous.fill(0);this.begin();
  }
  aim(i:number,a:Actor,p:Motion,group:Actor[]) {
    if(!this.weights.length)return {x:p.x,y:p.y,speed:1};
    const dx=p.x-a.x,dy=p.y-a.y,d=Math.max(.01,Math.hypot(dx,dy));
    const s=this.pack.sims[i],v=this.pack.data.qvel as Float64Array;
    const rest=this.rest[i],h=Number(s.data.qpos[s.rootQ+2]);
    let ahead=0,side=0,pressure=0;
    for(const b of group)if(b!==a){
      const x=b.x-a.x,y=b.y-a.y,proximity=clamp(1.55-Math.hypot(x,y));
      ahead+=proximity*clamp(2*(x*dx+y*dy)/d);
      side+=proximity*(y*dx-x*dy)/d;
      pressure+=proximity;
    }
    const features=[1,clamp(1.65-d),clamp(1.8-d*.52),Math.max(-1,Math.min(1,(rest-.93)*2.5)),
      clamp(pressure*.52),clamp(ahead),clamp(this.previous[i]),Math.min(1,Math.max(-1,(h-rest)*2)),Math.tanh(v[s.rootV+2])];
    const out=this.signal[i];
    for(let k=0;k<nOutput;k++){
      let u=0;
      for(let j=0;j<nFeature;j++)u+=this.weights[k*nFeature+j]*features[j];
      out[k]+=.22*(Math.tanh(u)-out[k]);
    }
    for(let j=0;j<this.feedback.length;j++)
      this.feedback[j].evaluate(i,a,p,group,this.previous[i],this.weights,nWeights+(EXTRA+1)*j);
    const angle=out[10]*Math.tanh(side*2)*1.6, c=Math.cos(angle),sn=Math.sin(angle);
    return {x:a.x+c*dx-sn*dy,y:a.y+sn*dx+c*dy,speed:Math.exp(out[11]*1.35)};
  }
  modulate(i:number,act:Float32Array){
    if(!this.weights.length)return act;
    const signal=this.signal[i];
    // The previous action is already low-pass filtered by the phase-one motor.
    // Both sides share coefficients, with one learned asymmetry channel.
    for(let k=0;k<act.length;k++){
      const c=this.map[i][k];
      if(c<0)continue;
      const delta=limits[c]*signal[c]*(1+signal[12]*this.left[i][k]*.64);
      const raw=act[k],base=Math.min(1,Math.max(-1,raw));
      act[k]=base+delta;
    }
    for(const layer of this.feedback)layer.apply(i,act);
    return act;
  }
  sensedLoad(i:number){return this.previous[i]}
  sensedFoot(i:number){return this.footForce[i]}
  doubleSupport(i:number){return Math.min(this.soleForce[2*i],this.soleForce[2*i+1])}
  motorLoad(i:number,sensor:string){
    return sensor==='double'?this.doubleSupport(i):sensor==='palm'?this.palmForce[i]:sensor==='sole'?this.sensedFoot(i):this.sensedLoad(i);
  }
  begin(){this.stack?.begin();this.soleForce.fill(0);this.palmForce.fill(0);this.footForce.fill(0);this.force.fill(0);this.core.fill(0);this.heights.fill(0);this.hitForce.fill(0)}
  impact(i:number,normal:number){this.hitForce[i]+=Math.max(0,normal)}
  // One substep can be enough for a fingertip impact. Record the first
  // loaded contact at the solver rate, independent of the 50 Hz reward.
  watchTouch(buffer:DoubleBuffer){
    if(this.strike)return;
    const {model,data,mj,sims}=this.pack,s=sims[0],xyz=data.xpos as Float64Array;
    const px=xyz[s.playerBody*3],py=xyz[s.playerBody*3+1],bottom=xyz[s.playerBody*3+2]+.15;
    if(bottom<this.h+.12||px<=0||px>DECK.w||Math.abs(py)>DECK.d*.5)return;
    const tip=data.geom_xpos as Float64Array;
    // Conservative bound for hand capsules and heads. No per-contact
    // allocations before anyone is within vertical range of the target.
    let near=false;
    for(const list of this.tips)for(const {g,r,l} of list)
      if(tip[3*g+2]+r+l+.05>=bottom)near=true;
    if(!near)return;
    const contacts=data.contact;
    for(let k=0;k<data.ncon;k++){
      const c=contacts.get(k)!;
      try{
        if(c.dist>0)continue;
        const b1=s.geomBody[c.geom1],b2=s.geomBody[c.geom2];
        const other=b1===s.playerBody?b2:b2===s.playerBody?b1:-1;
        if(other<0)continue;
        const i=sims.findIndex(z=>z.pelvis===s.bodyRoot[other]);
        if(i<0)continue;
        mj.mj_contactForce(model,data,k,buffer);
        const force=Number(buffer.GetView()[0]);
        if(!(force>.001))continue;
        const [x,y,z]=c.pos as Float64Array;
        const t=Number(data.time),lift=Number(data.qpos[sims[i].rootQ+2])-this.rest[i];
        this.strike={i,t,part:(mj.mj_id2name(model,1,other)??'').replace(sims[i].suffix,''),x,y,z,force,lift};
        const support=this.supportByActor[i];
        if(support.i===i&&t-support.t<=.20&&lift>=support.lift)this.pushOff=support;
        break;
      }finally{c.delete()}
    }
    contacts.delete();
  }
  add(top:number,base:number,upper:string,lower:string,z:number,load:number,x=0,y=0){
    this.stack?.add(top,base,upper,lower,z,load,x,y);
    if(load<=0||z<.12)return;
    if(upper.includes('hand')&&z>.50)this.palmForce[top]+=load;
    if(upper.includes('foot')){
      this.footForce[top]+=load;
      this.soleForce[top*2+Number(upper.startsWith('r_'))]+=load;
    }
    const j=top*this.pack.sims.length+base;
    this.force[j]+=load;
    if(/foot|shin|thigh|pelvis/.test(upper)&&/head|pelvis|chest|upper_arm|thigh|shin/.test(lower)){
      this.core[j]+=load;
      if(z>this.heights[j]){this.heights[j]=z;this.cx[j]=x;this.cy[j]=y}
    }
  }
  sample(t:number,actors:Actor[],p:Motion){
    this.bearing=null;
    const {data,sims}=this.pack;
    this.stack?.sample(t,actors,sims);
    const pos=data.geom_xpos as Float64Array,rot=data.geom_xmat as Float64Array;
    const bottom=Number(data.xpos[sims[0].playerBody*3+2])+.15;
    const prev=this.history[this.ptr];this.ptr=(this.ptr+1)%this.history.length;
    for(let i=0;i<sims.length;i++){
      const a=actors[i],s=sims[i],n=sims.length;
      const lift=Number(data.qpos[s.rootQ+2])-this.rest[i];
      let load=0,on=-1,link=0,feet=0;
      for(let j=i*n;j<(i+1)*n;j++) {
        prev[j]=Math.min(1.5,this.core[j]);
        if(this.force[j]>load){
          load=this.force[j];
          if(link===0){on=j%n;feet=this.heights[j]}
        }
        if(this.core[j]>.10){
          let sum=0;
          for(const row of this.history)sum+=row[j];
          if(sum>link){link=sum;on=j%n;feet=this.heights[j]}
        }
      }
      this.previous[i]=load;a.supported=link>=1.7;
      let gap=20,height=0;
      // Distance estimate for training only. Check both ends of the actual
      // capsules, and use a real solver contact for every successful touch.
      for(const {g,r,l} of this.tips[i])for(let sign=-1;sign<=1;sign+=2){
        const x=pos[3*g]+sign*rot[9*g+2]*l-p.x,y=pos[3*g+1]+sign*rot[9*g+5]*l-p.y;
        const z=pos[3*g+2]+sign*rot[9*g+8]*l;
        const d=Math.hypot(Math.max(0,Math.sqrt(x*x+y*y)-.22),Math.max(0,bottom-z))-r;
        if(l>0&&d<this.hand.gap)this.hand={i,t,gap:d,height:z+r,lift,load,on,link:link*.02,feet};
        if(d<gap)gap=d;
        height=Math.max(height,z+r);
      }
      const attempt=()=>({i,t,gap,height,lift,load,on,link:link*.02,feet});
      this.maxZ=Math.max(this.maxZ,height);
      this.peaks[i]=Math.max(this.peaks[i],height);
      if(gap<this.bestEach[i].gap){
        this.bestEach[i]=attempt();
        if(gap<this.best.gap)this.best=this.bestEach[i];
      }
      // Shaping is continuous before the strict pass condition. Count only
      // height at load-bearing contacts. A floor pile is worth nothing.
      if(link>.2&&!s.crawler){
        const grade=clamp((lift+.32)/.51)*clamp((2.5-gap)/1.35)*clamp(link*.66)*
          (.65+.35*clamp(feet/.60))*(1+Math.max(-.16,lift)*2.5);
        if(grade>this.progress){this.progress=grade;this.attempt=attempt()}
      }
      const viable=a.supported && lift>.085 && !s.crawler && a.up;
      if(viable){
        // The display counts load sharing anywhere in the field. The
        // novelty archive below still only awards approaches near the goal.
        const prior=this.supportByActor[i],j=i*n+on;
        this.bearings.add(j);
        const duration=this.spans[i]=(prior.on===on&&t-prior.t<.021?this.spans[i]:0)+.02;
        this.longest=Math.max(this.longest,duration);
        if(!this.bearing||this.bearing.lift<lift)
          this.bearing={i,on,t,lift,x:this.cx[j],y:this.cy[j],z:feet,up:this.core[j]*9.81*s.totalMass,duration};
        this.supportByActor[i]=attempt();
        if(gap<this.bestAssisted.gap)this.bestAssisted=attempt();
        if(lift>this.bestLift.lift)this.bestLift=attempt();
        if(gap<2){
          const id=i+'/'+on;
          if(!this.deposits.has(id)){
            this.supports++;this.lastSupport=attempt();this.deposits.add(id);
          }
          const key=id+'/'+Math.floor(lift*5)+'/'+Math.floor(gap*2);
          if(!this.deposits.has(key)){this.deposits.add(key);this.novelty++}
        }
      }
      if(this.strike?.i===i&&!this.contact){
        this.contact={...attempt(),t:this.strike.t,lift:this.strike.lift};
      }
      // Require simultaneous positive contact forces in the same solver
      // sample. The estimated distance alone can never trigger a success.
      if(viable&&!this.assisted&&a.touching&&this.hitForce[i]>.001&&bottom>=this.h+.12&&p.x>0&&p.x<DECK.w&&Math.abs(p.y)<DECK.d/2){
        const j=i*n+on;
        this.assisted=attempt();
        this.supportPoint={x:this.cx[j],y:this.cy[j],z:feet,up:this.core[j]*9.81*s.totalMass,normal:this.hitForce[i]};
      }
    }
  }
  stats(){
    return {stack:this.stack?.stats(),best:this.best,attempt:this.attempt,progress:this.progress,hand:this.hand,bestLift:this.bestLift,supported:this.bestAssisted,contact:this.contact,assisted:this.assisted,
      strike:this.strike,pushOff:this.pushOff,supportPoint:this.supportPoint,bearing:this.bearing,weightPairs:this.bearings.size,longest:this.longest,
      novelty:this.novelty,supports:this.supports,last:this.lastSupport,maxZ:this.maxZ};
  }
}
