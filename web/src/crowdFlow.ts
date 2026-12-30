// The distant crowd shares a reverse route search and uses planar contacts,
// pressure-driven falls and sole clearance over prone bodies. Nearby actors
// retain articulated dynamics and full contact sensors.
// Coordinates are those of MuJoCo: metres, +Z up, yaw from +X towards +Y.
import { Hunt, type HuntConfig } from './hunt.ts';
import { travel } from './travel.ts';
import { WildCrowd, type Strain } from './wildCrowd.ts';
import type { CrowdAttention } from './crowdAttention.ts';
import { Swarm } from './swarm.ts';
import { SwarmWaves } from './swarmWaves.ts';
import { sprintStrides } from './sprintStrides.ts';
import { canStep, canStepNear, canStepHeight, TreadContacts, CrowdConstraints, NeighbourRows, PREDICT_RANGE } from './crowdContacts.ts';
import { StepOver } from './stepOver.ts';
import { NearFalls } from './nearFalls.ts';
export interface Rect { x: number; y: number; w: number; d: number }
/** World-space horizontal capsule and crown height of a grounded physical rig. */
export interface NearGround {
  ax:number; ay:number; bx:number; by:number; r:number; top:number;
  readonly capsules?:Float64Array;
  forecast?:number;
  height?(x:number,y:number,c:number,s:number,span:number,width:number,margin:number):number;
}
export interface NearBody {
  x:number; y:number; radius?:number; ground?:NearGround;
  /** On live actors only, full arm sweep and the hard trunk radius. */
  shoulders?:number; trunk?:number;
}
export interface CrowdContacts {
  /** Maximum compression in metres, including pressure from adjacent bodies. */
  compression: Float32Array;
  /** Peak closing speed in metres per second. The normal points away from the obstacle. */
  impact: Float32Array;
  normalX: Float32Array;
  normalY: Float32Array;
  /** Observe approach speeds before projection, for training and the trail overlay. */
  pair?:(i:number,j:number,nx:number,ny:number,speed:number,advance:number)=>void;
}

const HALF = 50;
const CELL = .8, W = 129, MID = 64, AREA = W * W;
const cell = (x: number, y: number) => (MID + Math.round(y / CELL)) * W + MID + Math.round(x / CELL);
const DELTA = [1,-1,W,-W,W+1,W-1,-W+1,-W-1];
// Both contact grids include the 148 m yard and a border of spare cells.
const HASH = 1.5, ROW = 106, ORIGIN=ROW/2;
const bucket = (x: number, y: number) => (ORIGIN + Math.floor(y / HASH)) * ROW + ORIGIN + Math.floor(x / HASH);
const NEIGHBOURS = [0,1,-1,ROW,-ROW,ROW+1,ROW-1,-ROW+1,-ROW-1];
// Same order as NEIGHBOURS. A mask can reject an entire row or column
// without reordering contacts within the remaining linked lists.
const DC = [0,1,-1,0,0,1,-1,1,-1], DR = [0,0,0,1,-1,1,1,-1,-1];
const EAST=(1<<1)|(1<<5)|(1<<7), WEST=(1<<2)|(1<<6)|(1<<8);
const NORTH=(1<<3)|(1<<5)|(1<<6), SOUTH=(1<<4)|(1<<7)|(1<<8);
const ALL_BUCKETS=(1<<9)-1;
const INF = 1 << 28;
const EPS = 1e-6;

// In roster order, excluding the test mannequin. Metres per second and lurch
// from model/characters.json. The renderer can replace stride estimates with
// the measured travel of each rig's sample from the full solver.
const PACE = [.60,.95,.60,.45,.17,1.15,.90,.65,.95,.50,.40];
const LURCH = [.60,.70,.80,.50,.30,.80,.45,.45,.80,.60,.35];
// Reserve the torso and upper-arm sweep of each walking clip. A hand can
// reach outside this disk. Even the two widest rigs and the 20.5 cm
// contact search margin fit the 1.5 m spatial bin.
export const RADII = [.33,.36,.31,.34,.48,.32,.312,.43,.32,.37,.645];
// Capsule centres can lean well ahead of a disk. In the combined scene
// reserve space for the player plus the forward reach of each sampled gait.
// The large rig in particular can have its hands 69 cm past its root.
const CLEARANCE = [.71,.75,.70,.68,1.04,.75,.70,.83,.98,.77,1.16];
const MAX_RADIUS=Math.max(...RADII), MAX_CLEARANCE=Math.max(...CLEARANCE);
const STRIDE = [.68,.91,.63,.55,.27,1.06,.87,.72,1.12,.64,.56];

function displace(x:Float32Array,y:Float32Array,radius:Float32Array,
                  i:number,j:number,r:number,d:number,nx:number,ny:number) {
  const shift=r-d, part=radius[j]**2/(radius[i]**2+radius[j]**2);
  x[i]+=nx*(shift*part); y[i]+=ny*(shift*part);
  x[j]-=nx*(shift*(1-part)); y[j]-=ny*(shift*(1-part));
}

// Conservative occupancy for the full-body slots, player and hard walls.
// Rebuilt per physics substep so a fast pilot, a new slot or a reset never
// sees a previous position. The grid is shared by all distant actors.
class Exclusions {
  cells=new Uint8Array(ROW*ROW);
  private mark(x:number,y:number,w:number,h:number) {
    const x0=Math.max(0,ORIGIN+Math.floor((x-w)/HASH)),x1=Math.min(ROW-1,ORIGIN+Math.floor((x+w)/HASH));
    const y0=Math.max(0,ORIGIN+Math.floor((y-h)/HASH)),y1=Math.min(ROW-1,ORIGIN+Math.floor((y+h)/HASH));
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++)this.cells[j*ROW+i]=1;
  }
  update(px:number,py:number,near:readonly NearBody[],blocks:readonly Rect[],radius:Float32Array) {
    let r=MAX_RADIUS;
    for(let i=0;i<radius.length;i++)r=Math.max(r,radius[i]);
    r+=EPS;
    this.cells.fill(0);
    const player=Math.max(MAX_CLEARANCE+EPS,r+.22);
    this.mark(px,py,player,player);
    for(const c of near){
      const q=(c.radius??.32)+r;
      this.mark(c.x,c.y,q,q);
    }
    for(const b of blocks)this.mark(b.x,b.y,b.w*.5+r,b.d*.5+r);
  }
}

/** Eight-way integration field. Costs are integral and each edge costs <64,
 * so a ring of 64 linked lists replaces a heap. The inverse links support
 * decrease-key, with at most one pending entry per cell. */
class Field {
  private edge = new Uint8Array(AREA);
  private open = new Uint8Array(AREA);
  private score = new Int32Array(AREA);
  private ahead = new Int32Array(AREA);
  private density = new Uint8Array(AREA);
  private next = new Int32Array(AREA);
  private prev = new Int32Array(AREA);
  private head = new Int32Array(64);
  private lastX = 0;
  private lastY = 0;
  age = Infinity;

  constructor(blocks: readonly Rect[]) {
    const {open,edge} = this;
    for (let i=0; i<AREA; i++) {
      const x=(i%W-MID)*CELL, y=(Math.floor(i/W)-MID)*CELL;
      if (Math.max(Math.abs(x),Math.abs(y)) >= HALF-.5) continue;
      if (blocks.some(b => Math.abs(x-b.x)<b.w/2+.56 && Math.abs(y-b.y)<b.d/2+.56)) continue;
      open[i]=1;
    }
    for (let i=0; i<AREA; i++) if (open[i]) {
      for (let d=0; d<8; d++) {
        if (!open[i+DELTA[d]]) continue;
        if (d>=4 && (!open[i+DELTA[d&1]] || !open[i+DELTA[2+((d>>1)&1)]])) continue;
        edge[i]|=1<<d;
      }
    }
  }

  // The continuous disks can stand closer to a wall than a grid cell centre.
  private nearest(i: number) {
    if (this.open[i]) return i;
    for (let d=0; d<8; d++) if (this.open[i+DELTA[d]]) return i+DELTA[d];
    return -1;
  }

  update(dt: number, px: number, py: number, x: Float32Array, y: Float32Array, floorHeight:Float32Array) {
    this.age+=dt;
    if (this.age<.55 && (this.age<.1 || (px-this.lastX)**2+(py-this.lastY)**2 < 1.44)) return;
    this.age=0; this.lastX=px; this.lastY=py;
    const {edge,score,ahead,density,head,prev,next}=this;
    density.fill(0); head.fill(-1); score.fill(INF); ahead.fill(-1);
    for (let i=0;i<x.length;i++) {
      if(floorHeight[i]>0)continue;
      const p=cell(x[i],y[i]);
      if (density[p]<30) density[p]+=3;
    }
    let start=this.nearest(cell(px,py));
    if (start<0) {
      // A target inside a solid object can only be approached at its perimeter.
      let best=Infinity;
      for(let i=0;i<AREA;i++) if(this.open[i]){
        const dd=((i%W-MID)*CELL-px)**2+((Math.floor(i/W)-MID)*CELL-py)**2;
        if(dd<best){best=dd; start=i;}
      }
    }
    if (start<0) return;
    head[0]=start; prev[start]=next[start]=-1; score[start]=0; ahead[start]=start;
    let pending=1, cost=0;
    while(pending) {
      while(head[cost&63]<0) cost++;
      const u=head[cost&63], mask=edge[u];
      head[cost&63]=next[u]; pending--;
      if(next[u]>=0) prev[next[u]]=-1;
      for(let d=0;d<8;d++) if(mask & (1<<d)) {
        const v=u+DELTA[d], c=cost+(d<4?10:14)+density[v], old=score[v];
        if(c>=old)continue;
        if(old===INF)pending++;
        else {
          if(prev[v]===-1)head[old&63]=next[v]; else next[prev[v]]=next[v];
          if(next[v]>=0)prev[next[v]]=prev[v];
        }
        score[v]=c; ahead[v]=u;
        const bin=c&63;
        prev[v]=-1; next[v]=head[bin]; head[bin]=v;
        if(next[v]>=0)prev[next[v]]=v;
      }
    }
  }

  guide(x:number,y:number) {
    const a=this.nearest(cell(x,y)), b=this.ahead[a];
    return a<0 || b<0 ? -1 : this.ahead[this.ahead[b]];
  }
}

export class CrowdFlow {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  readonly phase: Float32Array; // [0,1), distance along a stride
  readonly stride = Float32Array.from(STRIDE);
  readonly rig: Uint8Array;
  readonly speed: Float32Array;
  readonly radius: Float32Array;
  readonly restRadius: Float32Array;
  readonly mobility: Float32Array;
  readonly pushX: Float32Array;
  readonly pushY: Float32Array;
  readonly knockdown: Float32Array;
  readonly knockYaw: Float32Array;
  readonly knockSide: Int8Array;
  readonly floorHeight: Float32Array;
  /** Supporting proxy index for a layered fall, or -1. z is its measured
   * vertical lift, and floorHeight includes that lift while grounded. */
  readonly supportBase:Int32Array;
  /** An exceptional low edge of a taller body, verified at both shoes. */
  readonly edgeStep:Int32Array;
  readonly recovering: Uint8Array;
  readonly occupied: Uint8Array;
  readonly occupiedNear: Uint8Array;
  readonly stepOver: Int32Array;
  readonly stepNear: Int32Array;
  /** A physical body can start to rise under an already planted foot. */
  readonly priorNear: Int32Array;
  readonly treads=new TreadContacts();
  nearBodies:readonly NearBody[]=[];
  readonly nearFalls=new NearFalls();
  readonly stepHeight: Float32Array;
  readonly stepLoad: Float32Array;
  readonly steps: StepOver;
  readonly contacts: CrowdContacts;
  observer?: (flow:CrowdFlow,dt:number)=>void;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  private lastX: Float32Array;
  private lastY: Float32Array;
  private steerX: Float32Array;
  private steerY: Float32Array;
  private density: Float32Array;
  private mood: Float32Array;
  private urge: Float32Array;
  private side: Float32Array;
  private next: Int32Array;
  private head=new Int32Array(ROW*ROW);
  private seed=0;
  private field:Field;
  private blocks: readonly Rect[];
  private owners?:Float64Array; // previous x, y and motion for player and near slots
  private exclusions?:Exclusions;
  private constraints:CrowdConstraints;
  // The planar solver only reads full body positions. Return resistance
  // through the physical solver's horizontal force channels instead.
  get reaction(){return this.constraints.reaction}
  playerSpace(i:number){
    return this.nearBodies.length&&this.knockdown[i]<0?CLEARANCE[this.rig[i]]:this.radius[i]+.22;
  }

  readonly learned:boolean;
  readonly swarm?:Swarm;
  readonly firstId:number;
  attention?:CrowdAttention;
  readonly waves?:SwarmWaves;
  readonly wild?:WildCrowd;
  readonly hunt?:Hunt;
  readonly half:number;
  constructor(count: number, seed: number, obstacles: readonly Rect[] = [], learned=false, fast=false, swarm=false, waves=false, half=50, strain?:Strain, hunt?:HuntConfig, firstId=0) {
    if((half!==50&&half!==74)||(!swarm&&half>50))throw Error('Unsupported district size');
    this.half=half;
    this.learned=learned;
    if(fast)this.exclusions=new Exclusions();
    if (!Number.isInteger(count) || count<0) throw Error('Invalid actor count');
    this.count=count;this.firstId=firstId;
    const floats=()=>new Float32Array(count);
    this.x=floats(); this.y=floats(); this.z=floats(); this.yaw=floats(); this.phase=floats();
    this.vx=floats(); this.vy=floats(); this.lastX=floats(); this.lastY=floats();
    this.steerX=floats(); this.steerY=floats(); this.radius=floats(); this.speed=floats();
    this.density=floats();
    this.restRadius=floats(); this.mobility=floats();
    this.pushX=floats(); this.pushY=floats();
    this.knockdown=floats(); this.knockYaw=floats(); this.knockSide=new Int8Array(count);
    this.floorHeight=floats(); this.stepHeight=floats(); this.stepLoad=floats();
    this.supportBase=new Int32Array(count);this.edgeStep=new Int32Array(count);
    this.recovering=new Uint8Array(count);this.occupied=new Uint8Array(count);
    this.occupiedNear=new Uint8Array(count);
    this.stepOver=new Int32Array(count);this.stepNear=new Int32Array(count);this.steps=new StepOver(count);
    this.priorNear=new Int32Array(count);
    this.contacts={compression:floats(),impact:floats(),normalX:floats(),normalY:floats()};
    this.mood=floats(); this.urge=floats(); this.side=floats();
    this.rig=new Uint8Array(count); this.next=new Int32Array(count);
    this.blocks=obstacles; this.field=new Field(obstacles);
    if(swarm)this.swarm=new Swarm(count,seed,obstacles,half);
    if(hunt){
      if(!this.swarm)throw Error('Hunting requires local perception');
      this.hunt=new Hunt(count,hunt,firstId,true);
    }
    if(waves)this.waves=new SwarmWaves(count);
    if(strain){
      if(!this.swarm||!this.waves)throw Error('Wild policies require the local pack sensors');
      this.wild=new WildCrowd(count,strain);
    }
    this.constraints=new CrowdConstraints(count,obstacles,fast?new NeighbourRows(this.lastX,this.lastY):undefined,half);
    this.reset(seed);
  }

  private random() {
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }

  reset(seed: number) {
    this.seed=seed; this.field.age=Infinity;
    this.owners=undefined;
    this.vx.fill(0); this.vy.fill(0); this.speed.fill(0); this.z.fill(0);
    this.knockdown.fill(-1); this.knockSide.fill(0); this.knockYaw.fill(0);
    this.floorHeight.fill(0);this.recovering.fill(0);this.occupied.fill(0);
    this.supportBase.fill(-1);this.edgeStep.fill(-1);
    this.occupiedNear.fill(0);
    this.nearBodies=[];this.stepNear.fill(-1);this.priorNear.fill(-1);this.treads.clear();
    this.stepOver.fill(-1);this.stepHeight.fill(0);this.stepLoad.fill(0);this.steps.reset();
    this.mobility.fill(1);
    this.pushX.fill(0); this.pushY.fill(0);
    this.clearContacts();
    this.constraints.reset();this.nearFalls.clear();
    const {x,y,head,next,radius}=this;
    head.fill(-1);
    const inner=7.5, area=Math.min(48**2-inner**2,65+this.count*.62);
    for(let i=0;i<this.count;i++) {
      const rig=this.rig[i]=i%PACE.length, r=this.restRadius[i]=radius[i]=RADII[rig];
      if(this.waves){
        this.yaw[i]=(this.random()-.5)*Math.PI*2;
        this.phase[i]=this.random();
        this.urge[i]=.62+.72*this.random();this.mood[i]=.4+this.random()*3;
        this.side[i]=this.random()*2-1;
        continue;
      }
      // Uniform in area. Preserve room for the initial full-physics group.
      let placed=false;
      trySpot: for(let trial=0;trial<1000;trial++) {
        const angle=this.random()*Math.PI*2, dist=Math.sqrt(inner**2+this.random()*area);
        const a=trial<100 ? dist*Math.cos(angle) : (this.random()-.5)*98;
        const b=trial<100 ? dist*Math.sin(angle) : (this.random()-.5)*98;
        if (a*a+b*b<inner**2)continue;
        for(const block of this.blocks) if(Math.abs(a-block.x)<block.w/2+r+.1 && Math.abs(b-block.y)<block.d/2+r+.1)continue trySpot;
        const h=bucket(a,b);
        for(let k=0;k<9;k++)for(let j=head[h+NEIGHBOURS[k]];j>=0;j=next[j]){
          if((a-x[j])**2+(b-y[j])**2 < (r+radius[j]+.09)**2)continue trySpot;
        }
        x[i]=a; y[i]=b; next[i]=head[h]; head[h]=i;
        placed=true; break;
      }
      if(!placed)throw Error('No room left for the requested crowd');
      this.yaw[i]=Math.atan2(-y[i],-x[i])+(this.random()-.5)*.8;
      this.phase[i]=this.random();
      this.urge[i]=.78+.44*this.random(); this.mood[i]=.4+this.random()*3;
      this.side[i]=this.random()*2-1;
    }
    this.waves?.reset(this,this.blocks,seed);
    this.swarm?.reset(seed,this);
    this.attention?.reset(seed);
    this.wild?.reset(this,seed);
    this.hunt?.reset(seed);
    if(this.waves)this.hunt?.patches(this.waves.patch,this.waves.lone);
  }

  /** Transfer a walker of the same rig into this disk between steps. Start
   * with the walker's momentum and phase, not the old disk's steering state. */
  adopt(i:number,x:number,y:number,vx:number,vy:number,yaw:number,phase:number) {
    this.nearFalls.delete(i);this.treads.forget(i);
    this.knockdown[i]=-1; this.knockYaw[i]=this.knockSide[i]=0;
    this.floorHeight[i]=this.recovering[i]=this.occupied[i]=0;
    this.supportBase[i]=this.edgeStep[i]=-1;this.z[i]=0;
    this.occupiedNear[i]=0;
    this.stepOver[i]=this.priorNear[i]=this.stepNear[i]=-1;this.stepHeight[i]=this.stepLoad[i]=0;this.steps.clear(i);
    this.constraints.yieldX[i]=this.constraints.yieldY[i]=0;
    this.pushX[i]=this.pushY[i]=0;
    this.mobility[i]=1; this.radius[i]=this.restRadius[i]=RADII[this.rig[i]];
    const c=this.contacts;
    c.compression[i]=c.impact[i]=c.normalX[i]=c.normalY[i]=0;
    this.x[i]=this.lastX[i]=x; this.y[i]=this.lastY[i]=y;
    this.vx[i]=vx; this.vy[i]=vy; this.speed[i]=Math.hypot(vx,vy);
    this.yaw[i]=yaw; this.phase[i]=phase;
    this.steerX[i]=this.steerY[i]=this.side[i]=0;
    this.urge[i]=Math.min(1.5,this.speed[i]/PACE[this.rig[i]]);
    this.mood[i]=.3;
    this.swarm?.adopt(i);
    this.attention?.clear(i);
    this.waves?.adopt(i);
    this.wild?.replace(i);
    this.hunt?.rest(i);
  }

  private clearContacts() {
    const c=this.contacts;
    c.compression.fill(0); c.impact.fill(0); c.normalX.fill(0); c.normalY.fill(0);
  }

  /** Visit each unordered pair once. The first pass anticipates a collision.
   * Subsequent passes resolve disk overlap, with the giant yielding less. */
  private pairs(predict:boolean) {
    if(!predict&&this.exclusions)return this.projectNearby();
    const {count,x,y,vx,vy,radius,head,next,steerX,steerY}=this;
    const cache=predict?this.constraints.cache:undefined;
    let saved=0;
    head.fill(-1);
    if(predict){
      steerX.set(this.constraints.yieldX);steerY.set(this.constraints.yieldY);
      this.density.fill(0);
    }
    for(let i=0;i<count;i++) {
      const h=bucket(x[i],y[i]);
      if(cache){
        cache.offsets[i]=saved;cache.bin[i]=h;cache.radius[i]=radius[i];
      }
      for(let k=0;k<9;k++) for(let j=head[h+NEIGHBOURS[k]];j>=0;j=next[j]){
        const dx=x[i]-x[j],dy=y[i]-y[j],d2=dx*dx+dy*dy, r=radius[i]+radius[j];
        if(d2>=(predict? (r+PREDICT_RANGE)**2 : r*r)) continue;
        if(cache)cache.append(saved++,j);
        const d=Math.sqrt(d2), nx=d>EPS?dx/d:1, ny=d>EPS?dy/d:0;
        if(this.floorHeight[i]>0||this.floorHeight[j]>0){
          const base=this.floorHeight[i]>0?i:j,walker=base===i?j:i;
          if(canStep(this,walker,base)){
            if(this.recovering[base]){
              const sign=base===i?-1:1;
              const push=sign*Math.min(1.35,Math.max(0,(r+.38-d)*2));
              steerX[walker]+=nx*push;steerY[walker]+=ny*push;
            }
            continue;
          }
        }
        if (predict) {
          // Count close neighbours independently of their normals. Even
          // when those normals cancel, a wedged walker has no room to stride.
          if(d<r+.20){
            const weight=Math.min(1,5*(r+.20-d));
            this.density[i]+=weight;this.density[j]+=weight;
          }
          const closing=(vx[j]-vx[i])*nx+(vy[j]-vy[i])*ny;
          const push=Math.max(0,r+.21+Math.min(.33,closing*.38)-d)*2.9;
          // A committed shoulder closes the gap, a yielding walker
          // makes space sooner. Full clearance still owns the contact.
          const brace=this.wild?.brace;
          const p=brace&&this.knockdown[i]<0&&this.knockdown[j]<0;
          const ai=p?push*(1-.73*brace[i]):push,aj=p?push*(1-.73*brace[j]):push;
          steerX[i]+=nx*ai; steerY[i]+=ny*ai;
          steerX[j]-=nx*aj; steerY[j]-=ny*aj;
        } else {
          displace(x,y,radius,i,j,r,d,nx,ny);
        }
      }
      next[i]=head[h]; head[h]=i;
    }
    if(cache)cache.offsets[count]=saved;
  }

  // The previous disks can be pushed out of the cells they were inserted
  // into. Track their maximum protrusion beyond any original cell face.
  // Reject a neighboring row or column only if this disk cannot reach it
  // even with that allowance. Revert to every remaining bucket when this
  // disk itself moves. No prediction, velocity or contact update is delayed.
  private projectNearby() {
    const {count,x,y,radius,head,next}=this;
    head.fill(-1);
    let extent=0;
    for(let i=0;i<count;i++){
      const ix=Math.floor(x[i]/HASH),iy=Math.floor(y[i]/HASH),h=(iy+ORIGIN)*ROW+ix+ORIGIN;
      const cx=(ix+.5)*HASH,cy=(iy+.5)*HASH;
      const u=x[i]-cx,v=y[i]-cy,bound=HASH*.5-extent-radius[i]-EPS;
      let mask=ALL_BUCKETS,moved=false;
      if(u<bound)mask&=~EAST;
      if(-u<bound)mask&=~WEST;
      if(v<bound)mask&=~NORTH;
      if(-v<bound)mask&=~SOUTH;
      while(mask){
        const k=31-Math.clz32(mask&-mask);
        mask&=mask-1;
        for(let j=head[h+NEIGHBOURS[k]];j>=0;j=next[j]){
          const dx=x[i]-x[j],dy=y[i]-y[j],d2=dx*dx+dy*dy,r=radius[i]+radius[j];
          if(d2>=r*r)continue;
          const d=Math.sqrt(d2),nx=d>EPS?dx/d:1,ny=d>EPS?dy/d:0;
          displace(x,y,radius,i,j,r,d,nx,ny);
          const qx=cx+DC[k]*HASH,qy=cy+DR[k]*HASH;
          extent=Math.max(extent,Math.max(Math.abs(x[j]-qx),Math.abs(y[j]-qy))+radius[j]-HASH*.5);
          mask=ALL_BUCKETS & ~((1<<(k+1))-1);
          moved=true;
        }
      }
      const over=moved?Math.max(Math.abs(x[i]-cx),Math.abs(y[i]-cy))-HASH*.5:0;
      extent=Math.max(extent,over+radius[i]);
      next[i]=head[h];head[h]=i;
    }
  }

  private visible(x:number,y:number,dx:number,dy:number,r:number) {
    for(const b of this.blocks) {
      const w=b.w*.5+r,h=b.d*.5+r;
      if(Math.abs(x+dx*.5-b.x)>w+Math.abs(dx)*.5 || Math.abs(y+dy*.5-b.y)>h+Math.abs(dy)*.5) continue;
      if(Math.abs((x-b.x)*dy-(y-b.y)*dx)<=w*Math.abs(dy)+h*Math.abs(dx))return false;
    }
    return true;
  }

  private steer(dt:number,px:number,py:number) {
    const {count,x,y,vx,vy,rig,radius,steerX,steerY,side,urge,mood}=this;
    const response=1-Math.exp(-dt*5.4);
    for(let i=0;i<count;i++) {
      const type=rig[i], ax=x[i], ay=y[i];
      this.lastX[i]=ax; this.lastY[i]=ay;
      const mobility=this.mobility[i]*(1-.46*this.stepLoad[i])/(1+1.04*Math.max(0,this.density[i]-1.75));
      if(this.floorHeight[i]>0){steerX[i]=steerY[i]=vx[i]=vy[i]=0;continue}
      x[i]+=this.pushX[i]*dt; y[i]+=this.pushY[i]*dt;
      if(mobility<=0){steerX[i]=steerY[i]=vx[i]=vy[i]=0;continue}
      if((mood[i]-=dt)<=0) {
        // Slow spells, stops and surges are private to each body. A lost
        // turn in traffic costs distance and changes the next local decision.
        const u=this.random(), lurch=LURCH[type];
        urge[i]=urge[i]>.1 && u<.22*lurch ? 0 : 1+lurch*(this.random()*1.2-.55);
        mood[i]=.75+this.random()*2.25;
        if(this.random()<.25)side[i]=this.random()*2-1;
      }
      let dx=px-ax,dy=py-ay;
      const dist=Math.max(EPS,Math.sqrt(dx*dx+dy*dy));
      const sw=this.swarm;
      let visible:boolean,close=dist<3;
      if(sw){
        // Knowledge, flanks and intercepts are computed in the shared
        // controller. Exact tracking is reserved for an unobstructed lunge.
        visible=!!sw.visible[i];
        close=close&&!!sw.flock.seen[i]&&this.visible(ax,ay,dx,dy,radius[i]+.04);
        if(dist<=2.45&&close){
          dx/=dist;dy/=dist;visible=true;
        }else{
          dx=sw.dx[i];dy=sw.dy[i];
        }
      }else{
        visible=this.visible(ax,ay,dx,dy,radius[i]+.04);
        dx/=dist; dy/=dist;
        if(!visible || dist>4) {
          const p=this.field.guide(ax,ay);
          if(p>=0) {
            const fx=(p%W-MID)*CELL-ax, fy=(Math.floor(p/W)-MID)*CELL-ay;
            const amount=visible ? .20 : 1, scale=amount/Math.max(.01,Math.sqrt(fx*fx+fy*fy));
            dx=dx*(1-amount)+fx*scale; dy=dy*(1-amount)+fy*scale;
          }
        }
      }
      const brake=Math.max(0,-dx*steerX[i]-dy*steerY[i]);
      const slip=side[i]*(.065+.7*Math.min(brake,1));
      const ux=dx-dy*slip+steerX[i],uy=dy+dx*slip+steerY[i];
      const m=Math.sqrt(ux*ux+uy*uy);
      const base=sw&&this.waves?this.waves.pace[i]:1;
      let request=PACE[type]*urge[i]*mobility*(sw?sw.pace[i]:1)*(this.wild&&!close?this.wild.effort(i,base):base);
      if(this.hunt?.pulse&&!close)request*=this.hunt.pulse.pace[i];
      if(this.learned&&!close){
        travel(type,dt,ux,uy,request*Math.min(1,m),this.yaw,vx,vy,i,!visible);
      }else{
        const v=request/Math.max(1,m);
        vx[i]+=(ux*v-vx[i])*response;
        vy[i]+=(uy*v-vy[i])*response;
      }
      if(this.waves?.runner[i])this.waves.stride(i,dt,this,ux,uy,request,visible&&!close);
      if(this.stepLoad[i]>0) {
        const grip=1/(1+dt*1.05*this.stepLoad[i]);
        vx[i]*=grip;vy[i]*=grip;
      }
      const ex=this.constraints.yieldX[i],ey=this.constraints.yieldY[i];
      if(ex||ey){
        const q=Math.min(1.05/Math.max(.01,Math.hypot(ex,ey)),.68);
        vx[i]+=(q*ex-vx[i])*response;
        vy[i]+=(q*ey-vy[i])*response;
      }
      // A physical torso can rise through the step limit in a few frames.
      // Move away while the foot still has support. This positional
      // correction must not create a second high-speed impact.
      if(this.priorNear[i]>=0){
        const b=this.nearBodies[this.priorNear[i]],g=b?.ground;
        if(g&&!canStepHeight(this,i,g.forecast??g.top)){
          // Leave by the closest side of the supporting torso. A radial
          // exit from the pelvis can run the full length of both legs.
          const u=g.bx-g.ax,v=g.by-g.ay;
          const t=Math.max(0,Math.min(1,((ax-g.ax)*u+(ay-g.ay)*v)/Math.max(EPS,u*u+v*v)));
          const dx=ax-b.x,dy=ay-b.y,a=ax-g.ax-t*u,h=ay-g.ay-t*v;
          const d=Math.hypot(dx,dy),e=Math.hypot(a,h);
          const edge=radius[i]+g.r+.03-e,root=radius[i]+(b.radius??.32)+.025-d;
          const side=e>EPS&&edge>0&&(root<=0||a*dx+h*dy>=0);
          const step=Math.min(dt*2.8,Math.max(0,root,edge));
          x[i]+=step*(side?a/e:d>EPS?dx/d:Math.cos(this.yaw[i]));
          y[i]+=step*(side?h/e:d>EPS?dy/d:Math.sin(this.yaw[i]));
        }
      }
      // In a jam the walker needs space to pick up a foot. Arrest lateral
      // drift first, then lean into a gap on the next free stride. The
      // other bodies still have their full contact impulses and mass.
      const load=Math.min(1,Math.max(0,(this.density[i]-.7)*.45));
      if(load>0){
        const c=Math.cos(this.yaw[i]),s=Math.sin(this.yaw[i]);
        const vf=vx[i]*c+vy[i]*s,vs=vy[i]*c-vx[i]*s;
        const across=vs/(1+dt*load*9),along=vf/(1+dt*load*(vf<0?12:1.2));
        const grip=dt*load*.105;
        if(along*along+across*across<grip*grip)vx[i]=vy[i]=0;
        else {vx[i]=c*along-s*across;vy[i]=s*along+c*across}
      }
      // Capture voluntary motion before a clearance pass moves anyone.
      // These arrays are scratch until the next pair prediction.
      steerX[i]=vx[i];steerY[i]=vy[i];
      x[i]+=vx[i]*dt; y[i]+=vy[i]*dt;
    }
  }

  // Pressure rises smoothly between two closing surfaces. This leaves
  // room to exit a gap before hard projections would wedge a disk inside.
  // Static bodies need less room. A lone owner keeps its normal clearance.
  private yieldGap(dt:number,px:number,py:number,near:readonly NearBody[]) {
    const {x,y,radius,rig,count}=this;
    const width=.42,range=.77,margin=range+MAX_CLEARANCE;
    let x0=px-margin,x1=px+margin,y0=py-margin,y1=py+margin;
    const size=3*(near.length+1),initial=this.owners?.length!==size;
    const owners=this.owners=initial?new Float64Array(size):this.owners!;
    const decay=Math.exp(-dt*4);
    for(let j=-1;j<near.length;j++){
      const c=j<0?null:near[j],m=c?range+MAX_RADIUS+(c.radius??.32):margin;
      const cx=c?.x??px,cy=c?.y??py,k=(j+1)*3;
      x0=Math.min(x0,cx-m);x1=Math.max(x1,cx+m);
      y0=Math.min(y0,cy-m);y1=Math.max(y1,cy+m);
      // Fade speed through short pauses. Ignore discontinuities when an
      // off-screen physical slot changes owner.
      const speed=Math.hypot(cx-owners[k],cy-owners[k+1])/dt;
      owners[k+2]=initial||speed>7 ? 0 : Math.max(Math.min(1,speed/.85),owners[k+2]*decay);
      owners[k]=cx;owners[k+1]=cy;
    }
    for(let i=0;i<count;i++){
      const a=x[i],b=y[i];
      if(this.mobility[i]<=0)continue;
      if(a<x0||a>x1||b<y0||b>y1)continue;
      let first=range,second=range,mx=0,my=0,activity=0;
      for(let j=-1;j<near.length;j++){
        const c=j<0?null:near[j];
        if(c?.ground&&canStepNear(this,i,c.ground))continue;
        const r=c?radius[i]+(c.radius??.32):CLEARANCE[rig[i]];
        const dx=a-(c?.x??px),dy=b-(c?.y??py),d2=dx*dx+dy*dy;
        if(d2>=(r+range)**2||d2<EPS)continue;
        const d=Math.sqrt(d2),gap=d-r;
        if(gap<first){second=first;first=gap}
        else if(gap<second)second=gap;
        activity=Math.max(activity,Math.min(owners[(j+1)*3+2],(range-gap)/.5));
        const u=Math.max(0,1-gap/width),force=u*u/d;
        mx+=dx*force;my+=dy*force;
      }
      if(second>=range||first>=width)continue;
      // Approaching shoulders prompt a short evasive step. A quiet
      // pair can't propel a whole row backwards like a conveyor.
      const gain=Math.min(1,(range-second)/.5)*(.17+.83*activity);
      const squeeze=activity*Math.max(0,1-second/.32);
      const s=dt*gain*Math.min(1.35+1.4*squeeze,(.61+.5*squeeze)/Math.sqrt(mx*mx+my*my+EPS));
      x[i]+=s*mx;y[i]+=s*my;
    }
  }

  /** Full physics owns near positions. Far bodies yield on contact, never
   * writing a force or a position back to an articulated body. */
  private separate(px:number,py:number,near:readonly NearBody[],maxStep=0,lastPass=false) {
    const {count,x,y,radius}=this;
    const cells=this.exclusions?.cells;
    for(let i=0;i<count;i++) {
      let a=x[i], b=y[i];
      if(this.floorHeight[i]>0)continue;
      const r=radius[i], edge=this.half-r;
      // A bounded correction can take a disk back into an occupied cell.
      // Keep that case, edge clamps and every possible overlap on the full path.
      if(cells&&cells[bucket(a,b)]===0&&Math.abs(a)<=edge&&Math.abs(b)<=edge&&
        (!lastPass||maxStep===0||(a-this.lastX[i])**2+(b-this.lastY[i])**2<=maxStep*maxStep))continue;
      for(let j=-1;j<near.length;j++) {
        const c=j<0?null:near[j];
        if(c?.ground&&(canStepNear(this,i,c.ground)||this.nearFalls.on(i,c.ground)))continue;
        const dx=a-(c?.x??px),dy=b-(c?.y??py), limit=r+(c ? c.radius??.32 : .22);
        const d2=dx*dx+dy*dy;
        if(d2<limit*limit) {
          const scale=limit/Math.max(Math.sqrt(d2),EPS)-1;
          a+=d2<EPS*EPS?limit:dx*scale; b+=dy*scale;
        }
      }
      // Limit correction speed on the last pass. Solid walls and the
      // observer's exclusion still have priority if the gap closes.
      if(lastPass&&maxStep>0){
        const dx=a-this.lastX[i],dy=b-this.lastY[i],ds=dx*dx+dy*dy;
        if(ds>maxStep*maxStep){
          const scale=maxStep/Math.sqrt(ds);
          a=this.lastX[i]+dx*scale;b=this.lastY[i]+dy*scale;
        }
      }
      for(const o of this.blocks) {
        const dx=a-o.x,dy=b-o.y, pushX=o.w*.5+r-Math.abs(dx),pushY=o.d*.5+r-Math.abs(dy);
        if(pushX>0 && pushY>0) {
          if(pushX<pushY)a+=dx<0?-pushX:pushX;
          else b+=dy<0?-pushY:pushY;
        }
      }
      if(near.length||maxStep>0){
        // A rigid walker may have displaced this disk *into* the observer
        // in the preceding pass. Resolve the player last where there is
        // room. Preserve solid walls if the nearest direction is blocked.
        const dx=a-px,dy=b-py,space=this.playerSpace(i),d2=dx*dx+dy*dy;
        if(d2<space*space){
          const m=space/Math.max(EPS,Math.sqrt(d2));
          const tx=px+(d2<EPS*EPS?space:dx*m),ty=py+dy*m;
          let clear=true,blockedX=false,blockedY=false;
          if(maxStep>0){
            blockedX=Math.abs(tx)>edge;blockedY=Math.abs(ty)>edge;
            clear=!blockedX&&!blockedY;
          }
          for(const o of this.blocks)if(Math.abs(tx-o.x)<o.w*.5+r&&Math.abs(ty-o.y)<o.d*.5+r){
            clear=false;
            blockedX=Math.abs(a-o.x)>=o.w*.5+r-EPS;
            blockedY=Math.abs(b-o.y)>=o.d*.5+r-EPS;
            break;
          }
          if(clear){a=tx;b=ty}
          else if(maxStep>0&&(blockedX||blockedY)){
            this.constraints.wallSlide[i]=1;
            // The radial correction would enter a wall. Hold its normal
            // coordinate and slide along the face. Use the physical radius
            // as the minimum and acquire the wider gait margin over time.
            const alongY=blockedX&&(!blockedY||Math.abs(dy)>Math.abs(dx));
            const normal=alongY?dx:dy,tangent=alongY?dy:dx,sign=tangent<0?-1:1;
            const previous=alongY?this.lastY[i]-py:this.lastX[i]-px;
            const dn=alongY?a-this.lastX[i]:b-this.lastY[i];
            const budget=Math.sqrt(Math.max(0,maxStep*maxStep-dn*dn));
            const hard=Math.sqrt(Math.max(0,(r+.22001)**2-normal*normal));
            const goal=Math.sqrt(Math.max(0,space*space-normal*normal));
            const shift=sign*Math.max(hard,Math.abs(tangent),Math.min(goal,previous*sign+budget));
            const sx=alongY?a:px+shift,sy=alongY?py+shift:b;
            let free=Math.abs(sx)<=edge&&Math.abs(sy)<=edge;
            for(const o of this.blocks)if(Math.abs(sx-o.x)<o.w*.5+r-EPS&&Math.abs(sy-o.y)<o.d*.5+r-EPS){free=false;break}
            if(free){a=sx;b=sy}
          }
        }
      }
      x[i]=Math.max(-edge,Math.min(edge,a)); y[i]=Math.max(-edge,Math.min(edge,b));
    }
  }

  private advance(dt:number,px:number,py:number) {
    const {count,x,y,vx,vy,yaw,lastX,lastY,phase,stride,rig,speed}=this;
    const turn=1-Math.exp(-dt*6), smooth=1-Math.exp(-dt*8);
    for(let i=0;i<count;i++) {
      if(this.mobility[i]<=0){vx[i]=vy[i]=speed[i]=0;if(this.waves)this.waves.run[i]=0;continue}
      const dx=(x[i]-lastX[i])/dt, dy=(y[i]-lastY[i])/dt;
      const actual=Math.sqrt(dx*dx+dy*dy), v=Math.min(PACE[rig[i]]*1.8,actual);
      speed[i]+=smooth*(v-speed[i]);
      // Resolve the correction in the walker's frame. A separation can
      // stop an intended step immediately. Spare motion from a shoulder
      // check has to overcome shoe friction to survive into the next tick.
      // Never feed a whole positional projection back as propulsion.
      const ux=this.steerX[i],uy=this.steerY[i],cx=dx-ux,cy=dy-uy;
      const d2=cx*cx+cy*cy;
      if(d2>1e-6){
        const mag=Math.sqrt(d2);
        const stopped=Math.min(1,Math.max(0,-(ux*cx+uy*cy)/d2));
        const slip=Math.max(0,mag*(1-stopped)-dt*5.4);
        const keep=stopped+Math.min(.38,.17*slip)/mag;
        vx[i]=ux+keep*cx;vy[i]=uy+keep*cy;
      }
      // In a crush, separation can push a body backwards. Keep facing
      // the target at arm's length while allowing sideways footwork.
      const tx=px-x[i],ty=py-y[i],range2=tx*tx+ty*ty;
      const close=range2<9&&(!this.swarm||this.swarm.flock.seen[i]&&this.visible(x[i],y[i],tx,ty,this.radius[i]+.04));
      if((v>.06&&!this.learned)||close) {
        let dx=vx[i],dy=vy[i];
        if(close){
          const dist=Math.max(EPS,Math.sqrt(range2));
          const focus=Math.min(1,(3-dist)/1.6);
          dx=dx*(1-focus)+tx*focus/dist;
          dy=dy*(1-focus)+ty*focus/dist;
        }
        let angle=Math.atan2(dy,dx)-yaw[i];
        if(angle>Math.PI)angle-=2*Math.PI;
        if(angle< -Math.PI)angle+=2*Math.PI;
        const next=yaw[i]+turn*angle;
        yaw[i]=next>Math.PI ? next-2*Math.PI : next< -Math.PI ? next+2*Math.PI : next;
      }
      if(actual>.012) {
        // A backstep or sidestep still has to lift a foot. Shorten a
        // recovery step and cap its cadence, even in a violent collision.
        const c=Math.cos(yaw[i]),s=Math.sin(yaw[i]);
        const forward=(dx*c+dy*s)/actual;
        let length=stride[rig[i]];
        const blend=this.waves?.run[i];
        if(blend&&sprintStrides[rig[i]]>0)length+=blend*(sprintStrides[rig[i]]-length);
        const rate=actual/length*(1+.42*Math.min(1,1-forward));
        phase[i]=(phase[i]+Math.min(rate,2.1)*dt)%1;
        if(phase[i]>=1)phase[i]=0; // Float32 rounded a value just below one.
      }
    }
  }

  /** Use seconds, e.g. 1/30 for a fixed update. Split a long frame to prevent
   * tunnelling. The target can move freely between calls. */
  step(dt:number, px:number, py:number, near:readonly NearBody[] = []) {
    if(!(dt>0))return;
    this.nearBodies=near;
    const n=Math.ceil(dt*20), h=dt/n;
    for(let k=0;k<n;k++) {
      this.treads.begin(this);
      if(this.nearFalls.size)this.nearFalls.begin(this);
      this.constraints.relief.begin(this,h);
      if(this.swarm)this.swarm.update(h,px,py,this,PACE);
      else this.field.update(h,px,py,this.x,this.y,this.floorHeight);
      this.clearContacts();
      this.pairs(true);
      this.steer(h,px,py);
      if(this.learned&&near.length)this.yieldGap(h,px,py,near);
      this.exclusions?.update(px,py,near,this.blocks,this.radius);
      this.constraints.begin(this,h,px,py,near);
      const maxStep=this.learned?3.3*h:0;
      this.separate(px,py,near,maxStep,true);
      this.constraints.solve(this,h,this.lastX,this.lastY);
      this.constraints.supports(this,false);
      this.advance(h,px,py);
      this.steps.update(this,h);
    }
  }
}
