import {yardBearing} from './spawnTrig.ts';
import {formation,deals} from './formation.ts';
import {FormationNet} from './formationNet.ts';
import {ambushCast,ambushLayout} from './ambush.ts';
import {huntRandom} from './huntRandom.ts';
import {fullStarts,yardSurface} from './fullCast.ts';
import {Rush} from './rush.ts';
// Shared by the worker, offline camera and Node tests. The only outputs of navigation
// are the target seen by each trained policy and the ordinary capped player drive.
import type { HuntConfig } from './hunt.ts';
import { SurgeTrace } from './surgeTrace.ts';
import { PhysicalHunt } from './huntPhysical.ts';
import type { MainModule } from '@mujoco/mujoco';
import type { ControllerSpec } from './sim.ts';
import { Attention } from './attention.ts';
import { StudentSelector } from './student.ts';
import { TouchSchedule } from './solverPreset.ts';
import { AssistPolicy } from './assistPolicy.ts';
import { Footing } from './footing.ts';
import { treadXml } from './treadSlots.ts';
import { Policy, type PolicyBundle } from './policy.ts';
import { createFastPolicy } from './fastPolicy.ts';
import { Pack } from './pack.ts';
import { withCrawlerTraction } from './crawlerTraction.ts';
import { SpeedRequest, Traits } from './traits.ts';
import { varyIndividual } from './individual.ts';
import { crowdCast, roster, type Manifest } from './roster.ts';
import { Pursuit } from './pursuit.ts';
import { groundZ, arenaXml, HX, HY, obstacles } from './arena.ts';
import { Interaction } from './interaction.ts';
import { DefensePolicy } from './defense.ts';
import { physicalBudget } from './physicalBudget.ts';
import type { PromotionFrame } from './promotion.ts';
import { district, districtXml, nearPacks, waveHalf, waveXml } from './district.ts';
import { DECK, platformXml, closeStarts, fieldStarts, pressStarts, platformStarts, PlatformTrial, type PlatformOptions } from './platform.ts';

import type { Strain } from './wildCrowd.ts';
import { TrafficReflex } from './trafficReflex.ts';
import { PerceivedFloor } from './perceivedFloor.ts';
import { TeenSurge, rearStart, type SprintPolicy } from './teenSurge.ts';
import { RaisedReach, type ReachLayer } from './raisedReach.ts';
import { SurgeMeter } from './surgeMeter.ts';
import { PackIntent } from './packIntent.ts';
export interface HordeOptions { hunt?:HuntConfig; ambush?:number; clearScatter?:boolean; reserve?:boolean; senseFeet?:boolean; climb?:ReachLayer[]; reflex?:number[]; sprint?:SprintPolicy; siege?:boolean; strain?:Strain; autoDefense?:boolean; travel?:boolean; swarm?:boolean; waves?:boolean; expanded?:boolean; near?:number; pressure?:number[]; scheduledTouch?:boolean; settledBodies?:string; treads?:boolean }
// Cumulative worker timings, in ms. Read only on demand to keep the live
// simulation and the training harness free of clock calls during normal use.
export interface TickTotals { ticks:number; worker:number; neural:number; solve:number; crowd:number; over:number }
interface CastMember { id:string; xml:string; policy:Policy }
export async function loadCast(read:(path:string)=>Promise<string>,all=false) {
  const manifest:Manifest = JSON.parse(await read('manifest.json'));
  const spec:ControllerSpec = JSON.parse(await read('controller_spec.json'));
  const policies = new Map<string,Promise<Policy>>();
  const lineup=crowdCast(manifest);
  if(all)for(const z of roster(manifest)){
    if(manifest.rigs?.includes(z.id)&&!lineup.some(r=>r.id===z.id))lineup.push(z);
  }
  const cast = await Promise.all(lineup.map(async ({id,policy})=>{
    if (!policy) throw Error('Missing controller for '+id);
    if (!policies.has(policy)) policies.set(policy,read('policies/'+policy+'.json').then(raw=>{
      const p = new Policy(JSON.parse(raw));
      if (!(p.selfTest()<1e-3) || p.bundle.spec_version!==spec.spec_version) throw Error('Bad controller '+policy);
      return p;
    }));
    const [xml,net] = await Promise.all([read('bodies/'+id+'.xml'),policies.get(policy)!]);
    if (!net.bodies.includes(id)) throw Error('Untrained pairing for '+id);
    return {id,xml,policy:net};
  }));
  if(cast.length!==(all?26:11))throw Error('Incomplete cast, found '+cast.length);
  return {manifest,spec,cast};
}
type Assets = Awaited<ReturnType<typeof loadCast>>;
export interface Motion { x:number;y:number;vx:number;vy:number }
export interface Actor extends Motion { id:string; up:boolean; crawler:boolean; touching:boolean; supported:boolean }
export type Manual = {vx:number;vy:number;parry?:boolean;shove?:boolean;assist?:boolean}|null;
function stream(seed:number) {
  let v=seed|0;
  return Object.assign(()=>{v=(Math.imul(v,1664525)+1013904223)|0; return (v>>>0)/4294967296},
    {checkpoint:()=>v, restore:(state:number)=>{v=state|0}});
}
// A staggered group with a clear berth for the prone crawler. Only initial conditions.
const starts:Record<string,number[]> = {
  office_worker:[-3.65,-.68], hoodie_premium:[-3.98,.70], nurse:[5.98,-1.89],
  farmer:[-4.5,-3.14], legless:[-2.74,.24], hoodie_teen:[-4.68,-.14],
  one_arm:[-4.65,1.96], mutant_arm:[2.25,3.0], lanky_stalker:[-5.81,-1.97],
  builder:[-5.9,3.17], bloated_giant:[-6.64,.4],
};
export interface Passage { top:number; bottom:number; time:number; x:number; y:number; load:number }
interface Bearing {
  start:number; last:number; x:number; y:number; dx:number; dy:number;
  initialLead:number; across:boolean; peak:number; on:number; done:boolean;
  coreSamples:number; corePeak:number; coreImpulse:number;
}

// Alternative experiment. Draw separated starting positions on either side of
// the yard, leaving room for the crawler's trunk and the giant's full stride.
function scatter(ids:string[],rnd:()=>number) {
  const taken:{x:number;y:number;r:number}[]=[];
  const pick=(r:number)=>{
    for(let k=0;k<1000;k++) {
      const x=(rnd()*2-1)*(HX-r),y=(rnd()*2-1)*(HY-r);
      if(groundZ(x,y)>0 || obstacles.some(b=>Math.abs(x-b.x)<r+b.w/2&&Math.abs(y-b.y)<r+b.d/2))continue;
      if(taken.some(p=>Math.hypot(x-p.x,y-p.y)<p.r+r))continue;
      taken.push({x,y,r});
      return {x,y};
    }
    throw Error('Could not place the group');
  };
  const player=pick(1.6);
  const poses=new Map<string,{x:number;y:number;yaw:number}>();
  const clearance=(id:string)=>id==='legless'?1.25:id==='bloated_giant'?.9:.6;
  for(const id of ids.slice().sort((a,b)=>clearance(b)-clearance(a))){
    const {x,y}=pick(clearance(id));
    poses.set(id,{x,y,yaw:yardBearing(player.y-y,player.x-x)+(rnd()-.5)*1.2});
  }
  return {player,spawns:ids.map(id=>poses.get(id)!)};
}

export class Horde {
  pack:Pack;
  cast:CastMember[];
  spec:ControllerSpec;
  actors:Actor[];
  player:Motion = {x:0,y:0,vx:0,vy:0};
  navigator!:Pursuit;
  protected random!:()=>number;
  protected traits:Traits[];
  protected engines:ReturnType<typeof createFastPolicy>[];
  protected extraMotors?:{reset?:()=>void;i:number;act:(a:Float32Array)=>Float32Array;afterStep:()=>void};
  private urges:SpeedRequest[]=[];
  protected rootIndex:Int16Array;
  protected f6;
  protected joints:string[];
  private onTop = new Map<number,Bearing>();
  private nextTouch:number[]=[];
  reached = new Set<number>();
  pairs = new Set<number>();
  crossedRamp = new Set<number>();
  contacts=0;
  loads=0;
  climbs:Passage[]=[];
  lastLoad:Passage|null=null;
  novelty=0;
  seed=0;
  ticks=0;
  trial?:PlatformTrial;
  intents?:PackIntent;
  surge?:TeenSurge;
  reflex?:TrafficReflex;
  burst?:SurgeMeter;
  private reserve=false;
  private engaged=false;
  private measuring=false;
  /** Capture a walk control without turning on the runner's motors. */
  measureWalk(){if(!this.burst)throw Error('No runner equipped');this.measuring=true}
  elevation?:PerceivedFloor;
  private usual:number[]=[];
  hunt?:PhysicalHunt;
  private readonly rushTrace?:SurgeTrace;
  rush?:Rush;
  fight?:Interaction;
  defense?:DefensePolicy;
  readonly travel:boolean;
  readonly swarm:boolean;
  readonly waves:boolean;
  readonly strain?:Strain;
  readonly half:number;
  readonly templates:number;
  readonly ambush?:number;
  private readonly director?:FormationNet;
  private nextDraw?:number;
  private readonly clearScatter:boolean;
  crowd:number;
  attention?:Attention;
  student?:StudentSelector;
  footing?:Footing|AssistPolicy;
  readonly variety:boolean;
  private floor:number;
  private readonly sensors?:TouchSchedule;
  constructor(mj:MainModule,assets:Assets,seed:number,platform?:PlatformOptions,fight=false,crowd=0,attention=false,student?:PolicyBundle|readonly PolicyBundle[],footing=false,variety=false,options:HordeOptions={}) {
    this.crowd=crowd;
    this.travel=!!(crowd&&options.travel);
    this.swarm=!!(crowd&&options.swarm);
    this.waves=!!(this.swarm&&options.waves);
    this.strain=this.waves?options.strain:undefined;
    this.half=this.waves&&options.expanded?waveHalf:50;
    this.variety=variety&&!platform&&!crowd;
    this.clearScatter=options.clearScatter??(options.ambush!==undefined||!!options.hunt);
    if(options.ambush!==undefined){
      if(platform||crowd)throw Error('Ambush requires the yard');
      this.ambush=options.ambush;
      assets={...assets,cast:ambushCast(assets.cast,options.ambush)};
    }
    this.templates=assets.cast.length;
    this.cast=assets.cast; this.spec=assets.spec;
    const budget=physicalBudget(crowd,options.near);
    if(crowd&&budget>this.templates){
      const family=assets.cast.filter(c=>c.policy.id==='family_preview');
      if(this.templates!==11||family.length!==6)throw Error('Incompatible district roster');
      this.cast=[...assets.cast,...Array.from({length:budget-this.templates},(_,i)=>family[i%family.length])];
    }
    this.engines=this.cast.map(z=>createFastPolicy(z.policy));
    const bodies=this.cast.map(z=>({xml:z.xml,opts:z.policy.simOptions}));
    const pack = this.pack = new Pack(mj,this.spec,crowd?withCrawlerTraction(bodies):bodies,
      platform?platformXml(platform.h)+(options.settledBodies??''):crowd?(this.half===waveHalf?waveXml:districtXml):arenaXml,
      options.treads&&crowd?treadXml:'');
    this.f6=new mj.DoubleBuffer(6);
    if(options.scheduledTouch)this.sensors=new TouchSchedule(pack);
    if(platform){
      this.trial=new PlatformTrial(pack,platform);
      if(options.senseFeet)this.elevation=new PerceivedFloor(pack);
    }else if(fight)this.fight=new Interaction(pack);
    if(options.hunt){
      if(platform)throw Error('Hunting requires a ground chase');
      this.hunt=new PhysicalHunt(this.cast.length,options.hunt,crowd?district:obstacles,crowd?this.half:0);
      if(options.hunt.surgeGate)this.rushTrace=new SurgeTrace(this.cast.length,obstacles);
      if(this.ambush!==undefined&&options.hunt.formation)this.director=new FormationNet(options.hunt.formation);
      this.fight?.setAttack(this.hunt.roles,options.hunt.attack,options.hunt.strike);
      const lunges=options.hunt.lunges;
      if(lunges)this.fight?.setLunges(this.cast.map(c=>lunges[c.id]));
      if(options.hunt.styles)this.fight?.setStyles(this.cast.map(c=>c.id),options.hunt.styles);
      if(options.hunt.rush||options.hunt.dash)this.rush=new Rush(this.cast,options.hunt.rush,options.hunt.dash);
    }
    if(options.autoDefense&&this.fight)this.defense=new DefensePolicy(this.fight);
    this.floor=mj.mj_name2id(pack.model,5,'floor');
    if(attention)this.attention=new Attention(pack.sims);
    if(student&&!platform)this.student=new StudentSelector(pack.sims,this.cast.map(c=>c.policy),student);
    if(platform&&options.pressure)this.footing=new AssistPolicy(pack,options.pressure,this.f6);
    else if(footing)this.footing=new Footing(pack);
    this.traits = pack.sims.map((s,i)=>{
      const {id,policy:p}=this.cast[i];
      if (p.bundle.obs_dim!==s.obsDim || p.bundle.act_dim!==s.nAct) throw Error('Motor layout mismatch for '+id);
      if(!platform&&!crowd&&p.bundle.terrain)s.ground=yardSurface;
      const t = new Traits(p.bundle,new URLSearchParams(),assets.manifest.characters);
      t.fit(s,id);
      return t;
    });
    this.rootIndex = new Int16Array(pack.model.nbody).fill(-1);
    this.actors=pack.sims.map((s,i)=>{
      this.rootIndex[s.pelvis]=i;
      // Navigation uses a distinct blocker key for repeated standard walkers.
      const id=this.cast[i].id+(i<this.templates?'':'#'+i);
      return {id,x:0,y:0,vx:0,vy:0,up:true,crawler:s.crawler,touching:false,supported:false};
    });
    // The optional contact surfaces follow the last simulated rig. They
    // already have a visible owner in the distant crowd.
    this.joints=Array.from({length:pack.model.nbody-pack.model.nmocap},(_,b)=>mj.mj_id2name(pack.model,1,b)??'');
    if(options.climb){
      const i=this.cast.findIndex(c=>c.id==='hoodie_teen');
      if(i<0||crowd||!platform)throw Error('Climbing requires one teenager and a platform');
      const body=pack.sims[i],layers=options.climb.map(layer=>new RaisedReach(body,layer,()=>this.trial!.motorLoad(i,layer.sensor)));
      this.extraMotors={i,reset:()=>layers.forEach(l=>l.reset()),
        act:a=>{for(const layer of layers)a=layer.act(body,a);return a},afterStep:()=>{}};
    }
    if(options.sprint){
      const i=this.cast.findIndex(c=>c.id==='hoodie_teen');
      if(i<0||crowd||!platform)throw Error('Teenager run-up requires the platform pack');
      this.surge=new TeenSurge(i,pack.sims[i],options.sprint);
      this.reserve=!!options.reserve;
      this.surge.enabled=!this.reserve;
      if(options.reflex)this.reflex=new TrafficReflex(options.reflex);
      this.burst=new SurgeMeter(this.pack,this.surge,this.rootIndex,this.joints);
    }
    if(options.siege){
      if(!platform||crowd)throw Error('Pack intent requires articulated platform actors');
      this.usual=this.traits.map(t=>t.values.speed);
      const ids=crowdCast(assets.manifest).map(c=>c.id);
      this.intents=new PackIntent(this.cast.map(c=>ids.indexOf(c.id)),options.strain);
    }
    this.seed=seed;
  }

  // Capture these while every model is still in its bind pose, before the first reset.
  binding() {
    const {mj,model,data,sims}=this.pack;
    const x=data.geom_xpos as Float64Array;
    return {names:this.joints,crowd:this.crowd,travel:this.travel,swarm:this.swarm,waves:this.waves,strain:this.strain,half:this.half,templates:this.templates,player:sims[0].playerBody,rest:this.pose(),platform:this.trial?{...DECK,h:this.trial.h}:undefined,
      rigs:sims.map((s,i)=>{
        const g=mj.mj_name2id(model,5,'head'+s.suffix);
        return {id:this.cast[i].id,suffix:s.suffix,root:s.pelvis,skull:g<0?null:
          {x:x[g*3],y:x[g*3+1],z:x[g*3+2],r:(model.geom_size as Float64Array)[3*g]}};
      })};
  }

  startDraws=0;
  private overlapAtRest(){
    // Large neighbours may meet diagonally even when all lane lengths fit.
    // Reject the whole random start before time zero. Never project launched rigs.
    const {data,sims}=this.pack,s=sims[0],contacts=data.contact;
    try{
      for(let j=0;j<data.ncon;j++){
        const c=contacts.get(j)!;
        try{
          if(c.dist>=-.000099||c.geom1===this.floor||c.geom2===this.floor)continue;
          const a=s.bodyRoot[s.geomBody[c.geom1]],b=s.bodyRoot[s.geomBody[c.geom2]];
          if(a!==b&&(this.rootIndex[a]>=0||this.rootIndex[b]>=0))return true;
        }finally{c.delete()}
      }
    }finally{contacts.delete()}
    return false;
  }
  reset(seed:number,disperse=false,weights?:number[]) {
    this.seed=seed;
    const rand=this.random=stream(seed);
    this.navigator=this.crowd?new Pursuit(seed,district,this.half):new Pursuit(seed);
    this.hunt?.reset(seed);
    this.rush?.blend.fill(0);
    this.navigator.hunt=this.hunt;
    this.ticks=this.novelty=this.loads=this.contacts=0;
    this.nextTouch.fill(0); this.pairs.clear(); this.reached.clear(); this.crossedRamp.clear();
    this.lastLoad=null; this.onTop.clear(); this.climbs=[];
    if(this.trial){
      const ids=this.cast.map(z=>z.id);
      this.startDraws=0;
      do{
        if(++this.startDraws>100)throw Error('No clear ground for this pack');
        const {player,spawns}=this.trial.options.press&&!disperse?pressStarts(ids,rand):this.trial.options.field&&!disperse?fieldStarts(ids,rand):this.trial.options.dense&&!disperse?closeStarts(ids,rand):platformStarts(ids,rand,disperse);
        if(this.surge&&!this.reserve)rearStart(spawns,this.surge.index,player,rand);
        this.pack.reset(player.x,player.y,spawns,this.trial.h,true);
      }while(this.trial.options.monitor&&this.overlapAtRest());
      this.trial.reset(weights);
    }else if(this.waves){
      this.pack.reset(0,0,nearPacks(this.cast.map(c=>c.id),rand));
    }else if(this.crowd){
      const offset=rand()*Math.PI*2;
      this.pack.reset(0,0,this.cast.map((_,i)=>{
        const extra=i>=this.templates;
        const angle=extra?(i-this.templates+.5)*2*Math.PI/(this.cast.length-this.templates)+offset+(rand()-.5)*.10:
          i*2*Math.PI/this.templates+offset+(rand()-.5)*.12;
        const r=extra?6.33+rand()*.26:3.45+rand()*1.85;
        return {x:r*Math.cos(angle),y:r*Math.sin(angle),yaw:angle+Math.PI};
      }));
    }else if(this.cast.some(({id})=>!starts[id])){
      // Evaluation can load a subset of the extended roster. Only the
      // original bodies have reserved places in the fixed yard layout.
      this.startDraws=0;
      do{
        if(++this.startDraws>32)throw Error('Unable to separate extended yard starts');
        const {player,slots}=fullStarts(this.cast.map(c=>c.id),rand,disperse);
        this.pack.reset(player.x,player.y,slots,groundZ(player.x,player.y),true);
      }while(this.overlapAtRest());
    }else{
    const px=-.95,py=(rand()-.5)*.26;
    const spawns=this.cast.map(({id})=>{
      const [a,b]=starts[id],x=a+(rand()-.5)*.28,y=b+(rand()-.5)*.27;
      return {x,y,yaw:yardBearing(py-y,px-x)+(rand()-.5)*.28,z:groundZ(x,y)};
    });
    this.startDraws=1;
    if(disperse){
      this.startDraws=0;
      // A radius can miss an outstretched arm against a barrier. Check
      // the actual resting geoms. Never resolve overlaps by adding force.
      do{
        if(++this.startDraws>32)throw Error('No clear scattered start');
        const setup=scatter(this.cast.map(z=>z.id),rand);
        this.pack.reset(setup.player.x,setup.player.y,setup.spawns,0,true);
      }while(this.clearScatter&&this.overlapAtRest());
    }else if(this.ambush!==undefined){
      // Draw the normal lane first, as in the training arena, to keep the
      // gait and trait RNG streams identical for a given body and seed.
      this.startDraws=ambushLayout(huntRandom(seed^0x53637b),(x,y,slots)=>{
        this.pack.reset(x,y,slots,0,true);
        return !this.overlapAtRest();
      }).draws;
    }else this.pack.reset(px,py,spawns,0,true);
    }
    this.urges=this.traits.map((t,i)=>{
      if(this.variety)varyIndividual(t,seed,i);
      t.apply(this.pack.sims[i]);return new SpeedRequest(rand);
    });
    this.fight?.reset(seed);this.attention?.reset();this.student?.reset();this.footing?.reset();
    for (const a of this.actors) a.touching=a.supported=false;
    this.sense();
    this.hunt?.clusters(this.actors);
    if(!this.crowd)this.hunt?.lineup();
    this.nextDraw=undefined;
    if(this.director&&this.hunt?.config.mix==='adaptive'){
      const {config,roles}=this.hunt,net=this.director;
      const draw=(shuffle:number)=>{
        const start=formation(this.actors,this.pack.sims,this.traits,this.rush?.capable,this.player,seed,shuffle);
        return deals[net.pick(start,seed,shuffle)];
      };
      const current=config.shuffle??0;
      if(!config.lineup)roles.set(draw(current));
      // Precompute the next shuffle at reset, before any motion. Every
      // accepted URL recreates its own draw even after a manual edit.
      let next=(current+1)>>>0;
      if(new Set(roles).size===4){
        while(draw(next).some((r,i)=>r===roles[i]))next=(next+1)>>>0;
      }
      this.nextDraw=next;
    }
    this.intents?.reset(seed,this.actors);
    this.rushTrace?.reset();
    if(this.hunt?.pulse)this.rushTrace?.sample(this.actors,this.pack.sims,this.player);
    this.elevation?.reset();
    this.measuring=false;
    this.engaged=!!this.surge&&(!this.reserve||this.surge.enabled);
    this.surge?.reset();this.burst?.reset();this.extraMotors?.reset?.();
    if(this.surge)this.reflex?.reset(this.surge.s);
  }
  get time(){return this.ticks*this.spec.control_dt}
  // Forget local movement history when the large-crowd experiment changes
  // which individual occupies an articulation slot. No physical motion here.
  replace(i:number,id:number=i){
    if(!this.crowd)throw Error('Physics slots are fixed in the eleven-body lab');
    const a=this.actors[i],n=this.actors.length;
    a.touching=a.supported=false;
    this.nextTouch[i]=0;
    for(const k of this.onTop.keys())if(Math.floor(k/n)===i||k%n===i)this.onTop.delete(k);
    this.sense();
    this.urges[i]=new SpeedRequest(this.random);
    this.student?.contact(i);
    this.footing?.replace(i);
    this.attention?.replace(i);
    this.fight?.replace(i,id,this.seed);
    if(this.hunt){
      const r=this.pack.sims[i].pelvisR();
      this.hunt.replace(i,id,a,Math.atan2(r[3],r[0]));
    }
    if(this.rush)this.rush.blend[i]=0;
    this.navigator.replace(i,a,this.player);
  }
  protected sense() {
    const {sims,data}=this.pack, q=data.qpos as Float64Array,v=data.qvel as Float64Array,p=this.player,s=sims[0];
    p.x=q[s.pxQ];p.y=q[s.pyQ];p.vx=v[s.pxV];p.vy=v[s.pyV];
    for (let i=0;i<sims.length;i++) {
      const a=this.actors[i],z=sims[i];
      a.x=q[z.rootQ];a.y=q[z.rootQ+1];a.vx=v[z.rootV];a.vy=v[z.rootV+1];
      z.groundZ=this.crowd?0:this.trial?(a.x>0&&a.x<DECK.w&&Math.abs(a.y)<DECK.d/2&&q[z.rootQ+2]>this.trial.h?this.trial.h:0):groundZ(a.x,a.y);
      a.up=z.posture().up;
      if(z.groundZ>.28) this.crossedRamp.add(i);
    }
  }

  // One pass through the solver contacts per decision. A side bump, a hand on a
  // shoulder and two feet on the floor close together must not score a climb.
  protected contactsNow() {
    const {data,model,mj,sims}=this.pack,s=sims[0],n=sims.length,t=this.time;
    this.trial?.begin();
    for (const a of this.actors) a.touching=a.supported=false;
    const contacts=data.contact, loads=new Map<number,number>(),core=new Map<number,number>();
    for (let k=0;k<data.ncon;k++) {
      const c=contacts.get(k)!;
      const b1=s.geomBody[c.geom1],b2=s.geomBody[c.geom2];
      const i=this.rootIndex[s.bodyRoot[b1]],j=this.rootIndex[s.bodyRoot[b2]];
      if(this.student&&i!==j&&c.dist<=0&&c.geom1!==this.floor&&c.geom2!==this.floor){
        if(i>=0)this.student.contact(i);
        if(j>=0)this.student.contact(j);
      }
      if (i<0 || j<0) {
        const who=b1===s.playerBody?j:b2===s.playerBody?i:-1;
        if (who>=0 && c.dist<=0) {
          if(this.trial){
            mj.mj_contactForce(model,data,k,this.f6);
            this.trial.impact(who,Number(this.f6.GetView()[0]));
          }
          this.actors[who].touching=true;
          this.reached.add(who);
          if(t>=(this.nextTouch[who]??0)) this.contacts++;
          this.nextTouch[who]=t+.75;
        }
      } else if (i!==j) {
        this.intents?.depth(i,j,-c.dist);
        this.pairs.add(Math.min(i,j)*n+Math.max(i,j));
        const frame=c.frame as Float64Array, normal=frame[2];
        const top=normal>0?j:i, base=normal>0?i:j;
        const above=this.joints[normal>0?b2:b1],below=this.joints[normal>0?b1:b2];
        const pos=c.pos as Float64Array;
        if(this.trial){
          if(Math.abs(normal)>.35 && pos[2]>.12 && c.dist<=0){
            mj.mj_contactForce(model,data,k,this.f6);
            const f=this.f6.GetView() as Float64Array;
            const up=(normal>0?1:-1)*(frame[2]*f[0]+frame[5]*f[1]+frame[8]*f[2]);
            this.trial.add(top,base,above,below,pos[2],up/(9.81*sims[top].totalMass),pos[0],pos[1]);
          }
        }else if (Math.abs(normal)>.42 && /foot|shin|thigh|pelvis|chest|hand|forearm/.test(above)
            && /pelvis|chest|thigh|head|upper_arm/.test(below) && pos[2]-(this.crowd?0:groundZ(pos[0],pos[1]))>.13
            && (sims[base].crawler || !this.actors[base].up)) {
          mj.mj_contactForce(model,data,k,this.f6);
          const f=this.f6.GetView() as Float64Array,key=top*n+base;
          const up=(normal>0?1:-1)*(frame[2]*f[0]+frame[5]*f[1]+frame[8]*f[2]);
          const share=up/(9.81*sims[top].totalMass);
          loads.set(key,(loads.get(key)??0)+share);
          if(/foot|shin/.test(above) && /pelvis|chest/.test(below))
            core.set(key,(core.get(key)??0)+share);
        }
      }
      c.delete();
    }
    contacts.delete();
    if(this.trial){this.trial.sample(t,this.actors,this.player);return}
    for (const [key,load] of loads) {
      if(load<.13)continue;
      const top=Math.floor(key/n),bottom=key%n,a=this.actors[top],b=this.actors[bottom];
      a.supported=true;
      let track=this.onTop.get(key);
      if(!track) {
        const dx=this.player.x-a.x,dy=this.player.y-a.y,r=Math.max(.01,Math.hypot(dx,dy));
        track={start:t,last:t,x:a.x,y:a.y,dx:dx/r,dy:dy/r,peak:0,on:0,done:false,
          initialLead:((a.x-b.x)*dx+(a.y-b.y)*dy)/r,across:false,coreSamples:0,corePeak:0,coreImpulse:0};
        this.onTop.set(key,track);
      }
      track.last=t;track.peak=Math.max(load,track.peak);track.on++;
      const trunk=core.get(key)??0;
      if(trunk>=.13){
        track.corePeak=Math.max(track.corePeak,trunk); track.coreSamples++;
        track.coreImpulse+=trunk*this.spec.control_dt;
      }
      if (track.on===4) {
        this.loads++;
        this.lastLoad={top,bottom,x:b.x,y:b.y,time:t,load:track.peak};
      }
    }
    for (const [key,q] of this.onTop) {
      if (t-q.last>.8 || t-q.start>5) {this.onTop.delete(key);continue}
      // A shove from the side can drive a shin into a fallen arm. Require an
      // actual crossing from behind, sustained support on the torso and onward
      // motion past its centre of mass. It can still lose its balance afterwards.
      if (q.done || q.initialLead>=-.12) continue;
      const top=Math.floor(key/n),bottom=key%n,a=this.actors[top],b=this.actors[bottom];
      const advance=(a.x-q.x)*q.dx+(a.y-q.y)*q.dy;
      const lead=(a.x-b.x)*q.dx+(a.y-b.y)*q.dy;
      const lateral=(a.y-b.y)*q.dx-(a.x-b.x)*q.dy;
      if(Math.abs(lead)<.08 && Math.abs(lateral)<.25) q.across=true;
      if(!q.across || q.coreSamples<4 || q.corePeak<.25 || q.coreImpulse<.03)continue;
      const com=data.subtree_com as Float64Array,idx=3*sims[bottom].pelvis;
      const past=(a.x-com[idx])*q.dx+(a.y-com[idx+1])*q.dy;
      if(advance>.43 && lead>.12 && past>0 && a.up) {
        this.climbs.push({top,bottom,x:b.x,y:b.y,time:t,load:q.corePeak});
        this.navigator.over(top,bottom);
        q.done=true;
      }
    }
  }

  tick(manual:Manual=null,cost?:TickTotals) {
    if(!manual&&this.defense&&!this.fight?.buttonHeld)manual=this.defense.choose(this.actors);
    const {control_dt:dt,player}=this.spec;
    // A mid-pack request starts the impact meter at the current position.
    // Idle trials keep their exact formation, muscle commands and telemetry.
    if(!this.engaged&&this.surge?.enabled){
      if(!this.measuring)this.burst!.reset();
      this.engaged=true;
    }
    if(this.hunt){
      if(this.ticks%10===0){
        this.hunt.sense(this.actors,this.pack.sims,this.traits,this.player);
        const window=this.hunt.surge?.window;
        if(this.hunt.pulse&&window)this.rushTrace?.observeChoices(this.ticks*20,window);
      }
      else if(this.hunt.config.sight)this.hunt.guard(this.actors,this.pack.sims,this.player,this.ticks%10*dt);
    }
    const choice=this.trial?{vx:0,vy:0,aims:this.actors.map((a,i)=>this.trial!.aim(i,a,this.player,this.actors))}:this.navigator.step(dt,this.player,this.actors);

    if(this.intents){
      if(this.ticks%10===0)this.intents.sample(this.actors,this.pack.sims,this.player,this.usual);
      for(let i=0;i<this.actors.length;i++)this.intents.intent(i,this.actors[i],choice.aims[i]);
    }
    const {vx,vy}=!this.trial&&manual&&!manual.assist?manual:choice;
    for(let i=0;i<this.actors.length;i++){
      const z=this.pack.sims[i],p=this.engines[i],t=this.traits[i],aim=choice.aims[i];
      const report=this.hunt?.observation(i);
      const limit=t.ranges.speed![1];
      const pace=this.hunt?.pace(i,t.values.speed,limit)??t.values.speed;
      const lurch=this.hunt?t.values.lurch*(1-.78*this.hunt.effort[i]):t.values.lurch;
      const speed=this.urges[i].next(Math.min(limit,pace*aim.speed*(this.fight?.speed(i,!!report)??1)),lurch,dt);
      if(this.engaged&&this.surge?.index===i)this.reflex?.sense(z,i,this.actors,this.surge.enabled);
      const obs=z.observe(speed,aim.x,aim.y,report?.ground,report);
      if(this.elevation&&!z.groundZ)obs[3]-=this.elevation.level[i];
      const begin=cost?performance.now():0;
      let action=this.student?this.student.act(i,obs,report):p.act(obs);
      this.rush?.run(i,z,this.actors[i],report??this.player,this.hunt!,obs,action);
      if(cost)cost.neural+=performance.now()-begin;
      if(this.trial)action=this.trial.modulate(i,action);
      if(this.fight)action=this.fight.modulate(i,action);
      if(this.attention)action=this.attention.modulate(i,action,report);
      if(this.footing)action=this.footing.modulate(i,action);
      if(this.fight&&this.hunt)action=this.fight.finish(i,action);
      if(this.extraMotors?.i===i)action=this.extraMotors.act(action);
      if(this.engaged&&this.surge?.index===i){
        action=this.surge.act(p,action,this.actors[i],this.player,this.reflex?.effort,this.reflex?.recover,this.reflex?.turn);
        if(this.reflex)action=this.reflex.act(action);
      }
      z.setAction(z.stir(action,this.random));
    }
    const cap=Math.hypot(vx,vy)>player.walk_speed?player.run_force_cap:player.walk_force_cap;
    // Only the next observation consumes the model's touch sites. Collision
    // impulses, defense, climb and hit checks still run every physics step.
    const sensors=this.sensors;
    const start=cost?performance.now():0;
    try{
      sensors?.begin();
      for(let j=0;j<this.spec.substeps;j++){
        if(j===this.spec.substeps-1)sensors?.restore();
        if(this.fight)this.fight.step(vx,vy,cap,manual);
        else this.pack.step(vx,vy,cap);
        this.trial?.watchTouch(this.f6);
        this.extraMotors?.afterStep();
        if(this.engaged||this.measuring)this.burst!.afterStep(this.f6);
      }
    }finally{sensors?.restore()}
    if(cost)cost.solve+=performance.now()-start;
    this.ticks++;
    this.sense(); this.contactsNow(); if(this.engaged||this.measuring)this.burst!.sample();this.elevation?.sample(this.f6); this.novelty=this.navigator.novelty;
    if(this.hunt?.pulse&&this.ticks%10===0)this.rushTrace?.sample(this.actors,this.pack.sims,this.player);
  }
  pose(){
    const d=this.pack.data;
    return {pos:Float32Array.from((d.xpos as Float64Array).subarray(0,3*this.joints.length)),
      rot:Float32Array.from((d.xquat as Float64Array).subarray(0,4*this.joints.length))};
  }
  frame(){
    return {...this.pose(),t:this.time,vx:this.player.vx,vy:this.player.vy,
      contacts:this.contacts,reached:this.reached.size,loads:this.loads,climbs:this.climbs.length,
      load:this.lastLoad,over:this.climbs.at(-1),upright:this.actors.filter(a=>a.up).length,
      novelty:this.novelty,discoveries:this.navigator.discoveries,pairs:this.pairs.size,ramp:this.crossedRamp.size,
      hunt:this.hunt?{...this.hunt.snapshot(),nextDraw:this.nextDraw,search:this.hunt.observations(),aim:this.hunt.aim?.slice(),plan:this.fight?.choices(),
        paceChoice:this.hunt.pulse&&this.hunt.surge?.window?this.rushTrace?.choices():undefined,
        surges:this.hunt.pulse&&this.rushTrace&&this.ticks>=150?this.rushTrace.snapshot():undefined,
        route:this.hunt.traffic?.choice.slice(),blend:this.rush?.blend.slice(),moving:Uint8Array.from(this.actors,a=>+(a.up||a.crawler))}:undefined,
      student:this.student?.stats(),trial:this.trial?.stats(),surge:this.engaged||this.measuring?this.burst!.stats():undefined,fight:this.fight?.stats(),touched:this.actors.map(a=>a.touching)};
  }
  dispose(){this.fight?.dispose();this.f6.delete();this.pack.dispose()}
}
export type BankBlock={name:string;pos:[number,number,number];size:[number,number,number];quat:[number,number,number,number]};
export type Binding=ReturnType<Horde['binding']> & {passiveFrom?:number;banks?:BankBlock[];climber?:number};
export type Frame=ReturnType<Horde['frame']> & {
  walkControl?:number[][];
  impacts?:Array<import('./interaction.ts').Hit & {side:number}>;
  handoff?:PromotionFrame;cost?:TickTotals;
  pile?:{loaded:number;steps:number;box:number;z:number;fall?:number;standing?:boolean;longest?:number};
  ascent?:{supportMask:number;lift:number;best:number;peak:number;span:number;load:number;on:number;supports:{on:number;load:number;x:number;y:number;z:number}[];point?:{x:number;y:number;z:number}};
  palm?:{load:number;peak:number;lift:number;left?:{x:number;y:number;z:number};right?:{x:number;y:number;z:number}};
};
