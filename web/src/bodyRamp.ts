// Live variant of training/pile.mjs. The first member runs its original
// controller. The other members have free roots, damped joints and no motors.
// Only the initial conditions are stored. Every contact is solved at 200 Hz.
import type { MainModule } from '@mujoco/mujoco';
import { Horde, type Binding, type Frame, type Manual, type TickTotals, type loadCast } from './hordeWorld.ts';
import { DECK } from './platform.ts';
import { Scramble, scrambleProbe, type ScrambleProbe } from './scramble.ts';
import { yawCos, yawSin } from './spawnTrig.ts';
import { HandSupport } from './handSupport.ts';

type Drop = [rig:number, x:number, y:number, z:number, yaw:number, pitch:number, roll?:number];
export interface RampFixture {
  layout:Drop[];
  active:number; height:number; settle:number; friction:number; damp:number;
  playerX:number; playerY:number; x:number; y:number; yaw:number; seed:number;
  policy:'raw'|'footing'|'pressure'|'brace'; speed:number; ground:boolean;
  scramble?:boolean;
  hands?:{weights:number[];gate:number;range:number};
}

// Match the training harness's initial rotations across JS engines.
const rad=Math.PI/180;
function orient(q:Float64Array,root:number,[,x,y,z,yaw,pitch,roll=0]:Drop) {
  const a=yaw*rad/2,b=pitch*rad/2,c=roll*rad/2;
  const cy=yawCos(a),sy=yawSin(a),cp=yawCos(b),sp=yawSin(b),cr=yawCos(c),sr=yawSin(c);
  q.set([x,y,z,cy*cp*cr-sy*cp*sr,-sy*sp*cr+cy*sp*sr,cy*sp*cr+sy*sp*sr,sy*cp*cr+cy*cp*sr],root);
}

// A new seed varies only the approach. The paired bare box uses the very same
// launch coordinates, independent of the number of actors in the solver.
export function rampStart(f:RampFixture,seed:number) {
  if(seed===f.seed)return {x:f.x,y:f.y,yaw:f.yaw};
  let r=seed>>>0;
  const sample=()=>{
    r=(Math.imul(r,1664525)+1013904223)>>>0;
    return r/2147483648-1;
  };
  sample(); // Skip the first draw, strongly correlated for adjacent seeds.
  return {x:f.x+sample()*.1,y:f.y+sample()*.12,yaw:f.yaw+sample()*.045};
}

export class BodyRamp extends Horde {
  private readonly initial:Binding;
  private readonly fixture:RampFixture;
  private readonly deck:number;
  private readonly rest:Float64Array;
  private readonly velocity:Float64Array;
  private readonly headZ:number;
  private readonly headMin:number;
  private readonly pelvisMin:number;
  private readonly scramble?:Scramble;
  private readonly probe?:ScrambleProbe;
  private readonly hands?:HandSupport;
  private handTime=0;
  private startHeight=0;
  private palms:NonNullable<Frame['palm']>={load:0,peak:0,lift:0};
  private readonly loaded=new Set<number>();
  private steps=0;
  private streak=0;
  private longest=0;
  private bestZ=0;
  private ground=0;
  private fall=0;

  constructor(mj:MainModule,assets:Awaited<ReturnType<typeof loadCast>>,fixture:RampFixture,bare=false,
              weights:{pressure?:number[];scramble?:number[]}={}) {
    const f=bare?{...fixture,layout:[]}:fixture;
    const {scramble}=weights;
    const pressure=f.policy==='pressure'||f.policy==='brace'?weights.pressure:undefined;
    const cast=[f.active,...f.layout.map(drop=>drop[0])].map(i=>assets.cast[i]);
    if(f.hands&&cast[0]?.id!=='hoodie_teen')throw Error('The climbing policy needs the teenager rig');
    if(!cast.every(Boolean)||!(f.height>0)||!(f.settle>0&&f.settle<=8))throw Error('Invalid body ramp fixture');
    if(['pressure','brace'].includes(f.policy)&&!pressure)throw Error('Missing body ramp controller');
    if(f.scramble&&!scramble)throw Error('Missing terrain controller');
    super(mj,{...assets,cast},0,{h:f.height},false,0,false,undefined,f.policy==='footing',false,{pressure});
    this.fixture=f;
    this.initial={...super.binding(),passiveFrom:1};
    if(f.scramble&&scramble){
      this.scramble=new Scramble(scramble);
      this.probe=scrambleProbe(this,f.height);
    }
    const {sims,data,model}=this.pack,s=sims[0];
    if(f.hands)this.hands=new HandSupport(s,f.hands.weights,f.hands.gate,f.hands.range);
    this.deck=mj.mj_name2id(model,5,'deck');
    this.headZ=3*mj.mj_name2id(model,6,'head_ref'+s.suffix)+2;
    this.headMin=f.height+.72*Number(data.site_xpos[this.headZ]);
    this.pelvisMin=f.height+.72*Number(model.qpos0[s.rootQ+2]);
    const damping=model.dof_damping as Float64Array,friction=model.geom_friction as Float64Array;
    for(const other of sims.slice(1)){
      for(const j of other.jv)damping[j]*=f.damp;
      for(let j=0;j<model.ngeom;j++)if(s.bodyRoot[s.geomBody[j]]===other.pelvis)friction[3*j]*=f.friction;
    }
    // Stage the drop away from the unpowered pile, with the same warm-up
    // as the search harness. Retain the pile's velocity as well as its pose.
    super.reset(1);
    this.place({x:-8,y:0,yaw:0},0);
    const q=data.qpos as Float64Array,v=data.qvel as Float64Array;
    f.layout.forEach((drop,i)=>orient(q,sims[i+1].rootQ,drop));
    mj.mj_forward(model,data);
    const contacts=data.contact;
    let overlap=0;
    for(let k=0;k<data.ncon;k++){
      const c=contacts.get(k)!;
      if(s.bodyRoot[s.geomBody[c.geom1]]!==s.bodyRoot[s.geomBody[c.geom2]])overlap=Math.min(overlap,c.dist);
      c.delete();
    }
    contacts.delete();
    if(overlap<-.004){this.dispose();throw Error('Overlapping body ramp drop')}
    for(let k=0;k<Math.round(f.settle*200);k++)this.pack.step(0,0,this.spec.player.walk_force_cap);
    if(s.warningCount()){this.dispose();throw Error('Unstable body ramp drop')}
    this.rest=q.slice(sims[1]?.rootQ??q.length);
    this.velocity=v.slice(sims[1]?.rootV??v.length);
  }
  override binding():Binding {return this.initial}
  private place(actor:{x:number;y:number;yaw:number},playerY:number) {
    const f=this.fixture,{model,sims}=this.pack;
    const spawns=[actor,...f.layout.map((_,i)=>({x:-6,y:i+2,yaw:0,z:1}))];
    this.pack.reset(f.playerX,playerY,spawns,f.height,true);
    // Pack.reset restores the motor arrays. Zero both the strength limits
    // and the actuator gain/bias so the passive bodies cannot assist.
    const gain=model.actuator_gainprm as Float64Array,bias=model.actuator_biasprm as Float64Array;
    const g=gain.length/model.nu,b=bias.length/model.nu;
    for(const s of sims.slice(1)){
      s.setStrengths([0,0,0,0,0],0);
      gain.fill(0,s.firstMotor*g,(s.firstMotor+s.nAct)*g);
      bias.fill(0,s.firstMotor*b,(s.firstMotor+s.nAct)*b);
    }
  }
  override reset(seed=this.fixture.seed) {
    const {sims:[active,first],mj,model,data}=this.pack;
    super.reset(seed);
    this.scramble?.reset();
    this.hands?.reset();
    this.handTime=this.startHeight=0;
    this.palms={load:0,peak:0,lift:0};
    this.place(rampStart(this.fixture,seed),this.fixture.playerY);
    if(first){
      (data.qpos as Float64Array).set(this.rest,first.rootQ);
      (data.qvel as Float64Array).set(this.velocity,first.rootV);
    }
    this.traits[0].apply(active);
    mj.mj_forward(model,data);
    this.sense();
    this.loaded.clear();
    this.steps=this.bestZ=this.ground=this.fall=this.streak=this.longest=0;
  }
  override tick(_manual:Manual=null,cost?:TickTotals) {
    const s=this.pack.sims[0],t=this.traits[0];
    const obs=s.observe(Math.min(t.ranges.speed![1],t.values.speed*this.fixture.speed));
    const start=cost?performance.now():0;
    let action=this.engines[0].act(obs);
    if(cost)cost.neural+=performance.now()-start;
    if(this.footing)action=this.footing.modulate(0,action);
    if(this.scramble)action=this.scramble.modulate(s,action,this.probe);
    if(this.hands)action=this.hands.act(s,action);
    s.setAction(s.stir(action,this.random));
    const begin=cost?performance.now():0;
    for(let k=0;k<this.spec.substeps;k++){
      this.pack.step(0,0,this.spec.player.walk_force_cap);
      this.trial!.watchTouch(this.f6);
      if(this.hands)this.palmLoads();
      this.streak=this.onDeck()?this.streak+1:0;
      this.longest=Math.max(this.longest,this.streak);
    }
    if(cost)cost.solve+=performance.now()-begin;
    this.ticks++;
    this.sense();
    this.contactsNow();
    this.footLoads();
  }
  // Resolve actual upward forces on the top face. A hand dragging on
  // the vertical wall or touching the player doesn't count as a support.
  private palmLoads(){
    const {mj,model,data,sims:[s]}=this.pack,d=data.contact,p=this.palms;
    const q=data.qpos as Float64Array,z=q[s.rootQ+2];
    const weight=s.totalMass*9.81;
    let load=0;
    p.left=p.right=undefined;
    for(let k=0;k<data.ncon;k++){
      const c=d.get(k)!;
      try{
        if(c.dist>0||c.pos[2]<this.fixture.height-.025||c.pos[0]<-.012)continue;
        const sign=c.geom1===this.deck?1:c.geom2===this.deck?-1:0;
        if(!sign)continue;
        const b=s.geomBody[sign===1?c.geom2:c.geom1],name=this.joints[b];
        if(s.bodyRoot[b]!==s.pelvis||!name.includes('_hand'))continue;
        mj.mj_contactForce(model,data,k,this.f6);
        const f=this.f6.GetView(),R=c.frame;
        const up=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/weight;
        if(up>.01)load+=up;
        if(up>.07)p[name.startsWith('l_')?'left':'right']={x:c.pos[0],y:c.pos[1],z:c.pos[2]};
      }finally{c.delete()}
    }
    d.delete();
    p.load=load;
    if(load>.095){
      if(!this.handTime)this.startHeight=z;
      this.handTime+=this.spec.physics_dt;
      p.lift=Math.max(p.lift,z-this.startHeight);p.peak=Math.max(p.peak,this.handTime);
    }else this.handTime=0;
  }
  // Judge support separately from the 50 Hz controller's height estimate.
  // The torso must be over the top surface and upright, with real vertical
  // load under a foot. A transient lip contact or a hand catch is insufficient.
  private onDeck(){
    const {data,model,mj,sims:[s]}=this.pack,q=data.qpos as Float64Array,r=s.rootQ;
    if(q[r]<=0||q[r]>=DECK.w||Math.abs(q[r+1])>=DECK.d/2||q[r+2]<=this.pelvisMin||
       Number(data.site_xpos[this.headZ])<=this.headMin||s.pelvisR()[8]<=.7)return false;
    const contacts=data.contact;
    let weight=0;
    for(let k=0;k<data.ncon;k++){
      const c=contacts.get(k)!;
      try{
        if(c.dist>0||Number(c.pos[2])<this.fixture.height-.02)continue;
        const sign=c.geom1===this.deck?1:c.geom2===this.deck?-1:0;
        if(!sign)continue;
        const body=s.geomBody[sign>0?c.geom2:c.geom1],R=c.frame as Float64Array;
        if(s.bodyRoot[body]!==s.pelvis||!this.joints[body].includes('foot')||Math.abs(R[2])<.32)continue;
        mj.mj_contactForce(model,data,k,this.f6);
        const f=this.f6.GetView() as Float64Array;
        const up=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/(9.81*s.totalMass);
        if(up>.01)weight+=up;
      }finally{c.delete()}
    }
    contacts.delete();
    return weight>=.1;
  }
  private footLoads(){
    const {mj,model,data,sims:[s]}=this.pack,contacts=data.contact;
    let weight=0,sum=0,deck=0;
    const loads:{i:number;z:number}[]=[];
    for(let k=0;k<data.ncon;k++){
      const c=contacts.get(k)!;
      try{
        if(c.dist>0)continue;
        const sign=s.bodyRoot[s.geomBody[c.geom1]]===s.pelvis?-1:1;
        const g=sign===1?c.geom1:c.geom2,other=s.geomBody[g],body=s.geomBody[sign===1?c.geom2:c.geom1];
        if(s.bodyRoot[body]!==s.pelvis||s.bodyRoot[other]===s.pelvis||other===s.playerBody)continue;
        if(!s.crawler&&!this.joints[body].includes('foot'))continue;
        mj.mj_contactForce(model,data,k,this.f6);
        const force=this.f6.GetView() as Float64Array,R=c.frame as Float64Array;
        const up=sign*(R[2]*force[0]+R[5]*force[1]+R[8]*force[2])/(9.81*s.totalMass);
        if(up<=.04||Math.abs(R[2])<.32)continue;
        const z=Number(c.pos[2]),i=this.rootIndex[s.bodyRoot[other]];
        weight+=up;
        sum+=up*z;
        if(g===this.deck&&z>this.fixture.height-.02)deck+=up;
        if(i>0&&up>.1&&z>.07)loads.push({i,z});
      }finally{c.delete()}
    }
    contacts.delete();
    // The controller's ground reference is an estimate from measured loads.
    // It changes only the observation, never the actual body or collisions.
    if(this.fixture.ground){
      if(weight>.1)this.ground+=.55*(sum/weight-this.ground);
      s.groundZ=this.ground;
    }
    if(!s.posture().up){this.fall||=this.time;return}
    if(deck>.1)this.steps++;
    for(const {i,z} of loads){
      this.loaded.add(i);
      this.bestZ=Math.max(this.bestZ,z);
    }
  }
  override frame():Frame {
    return {...super.frame(),...(this.hands?{palm:{...this.palms}}:{}),pile:{
      loaded:this.loaded.size,steps:this.steps,box:this.fixture.height,z:this.bestZ,fall:this.fall,
      standing:this.streak>0,longest:this.longest*this.spec.physics_dt
    }};
  }
}
