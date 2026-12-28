// Positional contact constraints for planar proxies. Never edit a physical
// position. Return finite contact loads to the next articulated solve.
import type {CrowdFlow,NearBody,NearGround,Rect} from './crowdFlow.ts';
import {fillKnockShape} from './knockPose.ts';
import {SkinTread} from './skinTread.ts';
import {sole} from './sole.ts';
import {CrowdRelief} from './crowdRelief.ts';

const H=1.5, ROW=106, ORIGIN=ROW/2, EPS=1e-6;
const neighbors=[0,1,-1,ROW,-ROW,ROW+1,ROW-1,-ROW+1,-ROW-1];
const key=(x:number,y:number)=>(ORIGIN+Math.floor(y/H))*ROW+ORIGIN+Math.floor(x/H);
// A few millimetres of compliance absorb solver tolerance. The full target
// clearance is the sum of the uncompressed collision radii plus this skin.
const SKIN=.016, HALO=.205, BUFFER=.004;
export const PREDICT_RANGE=.54;
const REUSE_LIMIT=((PREDICT_RANGE-HALO)*.49)**2;
const STEP=[.40,.48,.40,.40,0,.40,.48,.48,.48,.40,.48];
// Non-zero values all indicate a grounded body. Rebuild the contact rows
// if a rising support crosses either walking limit during projection.
export function stepBand(h:number){
  return h<=0?0:h<=.40+EPS?1:h<=.48+EPS?2:3;
}
// PhysicalGround samples low torsos up to 58.5 cm. A walker already on one
// may finish the step as its support rises. New steps use STEP unchanged.
export const NEAR_TOP=.585+EPS;

/** An upright walker can cross a prone surface when the visible pose is
 * within reach of its step. Crawlers and other falling bodies cannot. */
export function withinReach(rig:number,height:number) {
  return height>0&&height<=STEP[rig]+EPS;
}
export function canStepHeight(f:CrowdFlow,i:number,height:number) {
  return f.knockdown[i]<=0&&withinReach(f.rig[i],height);
}
export function canStep(f:CrowdFlow,i:number,base:number) {
  return f.recovering[base]!==2&&canStepHeight(f,i,f.floorHeight[base]);
}
// Keep every torso a stride crossed, independently of which one bore
// most of the load. A change of weight between the feet must not close
// the first exit. A replacement body in the same slot gets no permission.
export class TreadContacts {
  private last=new Map<number,NearGround[]>();
  private now=new Map<number,NearGround[]>();
  private spare:NearGround[][]=[];
  begin(f:CrowdFlow){
    for(const list of this.last.values()){list.length=0;this.spare.push(list)}
    this.last.clear();
    const empty=this.last;this.last=this.now;this.now=empty;
    f.priorNear.set(f.stepNear);
    for(const [i,list] of this.last){
      let high=0;
      for(const g of list){
        const height=g.forecast??g.top;
        if(height<=high||withinReach(f.rig[i],height))continue;
        const slot=f.nearBodies.findIndex(b=>b.ground===g);
        if(slot>=0){f.priorNear[i]=slot;high=height}
      }
    }
  }
  record(i:number,g:NearGround){
    let list=this.now.get(i);
    if(!list){list=this.spare.pop()??[];this.now.set(i,list)}
    list.push(g);
  }
  crossed(i:number,g:NearGround){return this.last.get(i)?.includes(g)??false}
  forget(i:number){this.last.delete(i);this.now.delete(i)}
  clear(){this.last.clear();this.now.clear()}
}
export function canStepNear(f:CrowdFlow,i:number,ground:NearGround) {
  if(canStepHeight(f,i,ground.top))return true;
  return f.knockdown[i]<=0&&ground.top>0&&ground.top<=NEAR_TOP&&
    ground.top<=STEP[f.rig[i]]+.105&&f.treads.crossed(i,ground);
}
function crossing(f:CrowdFlow,i:number,k:number) {
  if(!k)return false;
  const g=f.nearBodies[k/5-1]?.ground;
  return !!g&&(canStepNear(f,i,g)||f.nearFalls.on(i,g));
}

class Candidates {
  count=0;
  a:Int32Array;
  b:Int32Array;
  constructor(n:number){this.a=new Int32Array(n);this.b=new Int32Array(n)}
  add(i:number,j:number) {
    if(this.count===this.a.length) {
      const a=new Int32Array(this.count*2+16),b=new Int32Array(a.length);
      a.set(this.a); b.set(this.b); this.a=a; this.b=b;
    }
    this.a[this.count]=i;this.b[this.count++]=j;
  }
}

// Preserve the predictor's order, including pairs that could step over each
// other when first seen. This is the superset for one substep only. A pair
// outside PREDICT_RANGE cannot enter HALO if both endpoints move less than
// half the difference. Check each rebuild against the original positions.
export class NeighbourRows {
  readonly offsets:Int32Array;
  readonly bin:Int32Array;
  readonly radius:Float32Array;
  readonly priorX:Float32Array;
  readonly priorY:Float32Array;
  private dirty=new Uint8Array(ROW*ROW);
  rows:Int32Array;
  reused=0;
  rescanned=0;

  constructor(x:Float32Array,y:Float32Array){
    this.priorX=x;this.priorY=y;
    this.offsets=new Int32Array(x.length+1);
    this.bin=new Int32Array(x.length);
    this.radius=new Float32Array(x.length);
    this.rows=new Int32Array(10*x.length+32);
  }
  reset(){this.reused=this.rescanned=0}
  append(k:number,j:number){
    if(k===this.rows.length){
      const grown=new Int32Array(k*2);
      grown.set(this.rows);this.rows=grown;
    }
    this.rows[k]=j;
  }
  begin(){this.dirty.fill(0)}
  valid(i:number,h:number,a:number,b:number,r:number){
    const last=this.bin[i];
    if(h!==last||r>this.radius[i]||(a-this.priorX[i])**2+(b-this.priorY[i])**2>REUSE_LIMIT){
      // Insertion visits ascending IDs. Only previously inserted actors
      // can affect this row, including a neighbour changing bins.
      for(let k=0;k<9;k++)this.dirty[h+neighbors[k]]=this.dirty[last+neighbors[k]]=1;
    }
    if(this.dirty[h]){this.rescanned++;return false}
    this.reused++;return true;
  }
}

// Consecutive sweeps of a focused list use the same pair order, radii and
// skin. On a complete sweep, any pair we rejected had clear endpoints.
// Until at least one endpoint participates in a correction, the pair is
// still clear. Its row can be asleep even when the sweep reverses direction.
class AwakePairs {
  head:Int32Array;
  next=new Int32Array(0);
  words=new Int32Array(0);
  constructor(n:number){this.head=new Int32Array(n)}
  begin(pair:Candidates){
    if(this.next.length<pair.count*2){
      this.next=new Int32Array(2*pair.a.length);
      this.words=new Int32Array((pair.a.length+31)>>>5);
    }
    const {head,next,words}=this;
    head.fill(-1);words.fill(0,0,(pair.count+31)>>>5);
    for(let k=0;k<pair.count;k++){
      const i=pair.a[k],j=pair.b[k];
      next[2*k]=head[i];head[i]=2*k;
      next[2*k+1]=head[j];head[j]=2*k+1;
    }
  }
  wake(i:number){
    const {head,next,words}=this;
    // Link 2*k or 2*k+1 belongs to row k. Setting a bit never removes
    // another row. Each endpoint therefore wakes at most once per list.
    for(let e=head[i];e>=0;e=next[e])words[e>>>6]|=1<<((e>>>1)&31);
    head[i]=-1;
  }
}

// Scratch space only for large crowds. The full scan stays in use for
// small groups. Awake lists allocate their extra space only on a long solve.
class FocusRows {
  readonly awake:AwakePairs;
  readonly cells:Uint16Array;
  readonly outer=new Uint8Array(ROW*ROW);
  readonly dirty:Int32Array;
  readonly hits:Uint8Array;
  readonly pending:Uint8Array;
  readonly startX:Float32Array;
  readonly startY:Float32Array;
  constructor(n:number){
    this.awake=new AwakePairs(n);
    this.cells=new Uint16Array(n);this.dirty=new Int32Array(n);this.hits=new Uint8Array(n);this.pending=new Uint8Array(n);
    this.startX=new Float32Array(n);this.startY=new Float32Array(n);
  }
}

export class CrowdConstraints {
  readonly cache?:NeighbourRows;
  readonly relief:CrowdRelief;
  private heads=new Int32Array(ROW*ROW);
  private next:Int32Array;
  private invMass:Float32Array;
  private refX:Float32Array;
  private refY:Float32Array;
  private pair:Candidates;
  private resting=new Candidates(128);
  private local=new Float64Array(256);
  private fixed=new Candidates(128);
  private walls=new Candidates(128);
  private previous=new Float64Array(0);
  private owner=new Float64Array(0);
  private forecast=new Float64Array(0);
  private hardRadius=new Float64Array(0);
  private initial=true;
  reaction=new Float64Array(0);
  private blocks:readonly Rect[];
  private cellMask=new Uint8Array(ROW*ROW);
  private active=new Uint8Array(ROW*ROW);
  private movable:Uint8Array;
  private zone?:FocusRows;
  private wasLow:Uint8Array;
  private wasSolid:Uint8Array;
  private wasWalking:Uint8Array;
  private focused=false;
  private maxShift=0;
  private massVelX:Float32Array;
  private massVelY:Float32Array;
  private shape={ax:0,ay:0,bx:0,by:0,r:0};
  private footprint=new SkinTread();
  private foot={x:0,y:0,z:0};
  readonly yieldX:Float32Array;
  readonly yieldY:Float32Array;
  readonly wallSlide:Uint8Array;
  private readonly edge:number;
  constructor(n:number,blocks:readonly Rect[],cache?:NeighbourRows,half=50) {
    this.edge=half-.001;
    this.cache=cache;
    this.relief=new CrowdRelief(blocks,this.edge);
    this.next=new Int32Array(n); this.pair=new Candidates(n*3);
    this.refX=new Float32Array(n);this.refY=new Float32Array(n);
    this.invMass=new Float32Array(n);
    this.movable=new Uint8Array(n);
    if(n>=3000)this.zone=new FocusRows(n);
    this.wasLow=new Uint8Array(n);
    this.wasSolid=new Uint8Array(n);
    this.wasWalking=new Uint8Array(n);
    this.wallSlide=new Uint8Array(n);
    this.yieldX=new Float32Array(n);this.yieldY=new Float32Array(n);
    this.massVelX=new Float32Array(n);this.massVelY=new Float32Array(n);
    this.blocks=blocks;
    for(const b of blocks)this.mark(b.x,b.y,b.w/2+1,b.d/2+1,1);
  }
  reset(){this.initial=true;this.yieldX.fill(0);this.yieldY.fill(0);this.cache?.reset();this.relief.reset()}
  private mark(x:number,y:number,w:number,d:number,bit:number) {
    const a=Math.max(0,ORIGIN+Math.floor((x-w)/H)),b=Math.min(ROW-1,ORIGIN+Math.floor((x+w)/H));
    const c=Math.max(0,ORIGIN+Math.floor((y-d)/H)),e=Math.min(ROW-1,ORIGIN+Math.floor((y+d)/H));
    for(let v=c;v<=e;v++)for(let u=a;u<=b;u++)this.cellMask[v*ROW+u]|=bit;
  }
  begin(f:CrowdFlow,dt:number,px:number,py:number,near:readonly NearBody[]) {
    const n=near.length+1,size=5*n;
    if(this.owner.length!==size){
      this.owner=new Float64Array(size);this.previous=new Float64Array(2*n);this.initial=true;
      this.forecast=new Float64Array(size);
      this.hardRadius=new Float64Array(n);
      this.reaction=new Float64Array(2*n);
    }
    const {owner,previous,cellMask,invMass,massVelX,massVelY,reaction}=this;
    reaction.fill(0);
    for(let i=0;i<cellMask.length;i++)cellMask[i]&=1;
    for(let j=0;j<n;j++) {
      const k=5*j,c=near[j-1],x=j?c.x:px,y=j?c.y:py,r=j?(c.radius??.32):.22;
      const u=(x-previous[2*j])/dt,v=(y-previous[2*j+1])/dt;
      const skip=this.initial||u*u+v*v>49;
      previous[2*j]=x;previous[2*j+1]=y;
      owner[k]=x;owner[k+1]=y;owner[k+2]=r;this.hardRadius[j]=r+BUFFER;owner[k+3]=skip?0:u;owner[k+4]=skip?0:v;
      this.mark(x,y,r+1,r+1,2);
    }
    this.initial=false;
    for(let i=0;i<f.count;i++) {
      this.wallSlide[i]=0;
      this.wasLow[i]=stepBand(f.floorHeight[i]);
      this.wasSolid[i]=f.recovering[i]===2?1:0;
      this.wasWalking[i]=f.knockdown[i]<=0?1:0;
      // A planted stance can resist a walking neighbour. A moving
      // actor gives first, but hard minimum clearances still apply.
      const swing=Math.min(1,f.speed[i]*2.15);
      invMass[i]=(.18+(.18+.64*swing)*f.mobility[i])/(f.restRadius[i]*f.restRadius[i]);
      if(f.wild&&f.knockdown[i]<0)invMass[i]*=1-.44*f.wild.brace[i];
      // When the tread below a planted foot rises past its step height
      // the walker has to transfer weight onto the free leg. Share that
      // displacement with standing neighbours instead of falling back
      // onto the same rising surface on every solver iteration.
      if(f.priorNear[i]>=0&&f.knockdown[i]<0){
        const g=near[f.priorNear[i]]?.ground;
        if(g&&!withinReach(f.rig[i],g.forecast??g.top)&&canStepNear(f,i,g))invMass[i]*=.08;
      }
      massVelX[i]=f.vx[i]+f.pushX[i];massVelY[i]=f.vy[i]+f.pushY[i];
      if(this.wasLow[i])continue;
      // Measure closing speed before the pilot's anticipatory clearance pass.
      const x=f.x[i],y=f.y[i],mask=cellMask[key(x,y)];
      if(!(mask&2))continue;
      for(let k=0;k<owner.length;k+=5) {
        const dx=x-owner[k],dy=y-owner[k+1],r=f.radius[i]+owner[k+2],d2=dx*dx+dy*dy;
        const shell=k?f.restRadius[i]+owner[k+2]:f.playerSpace(i);
        if(d2>=(shell+.13)**2||crossing(f,i,k))continue;
        const d=Math.sqrt(d2),nx=d>EPS?dx/d:1,ny=d>EPS?dy/d:0;
        const speed=(owner[k+3]-massVelX[i])*nx+(owner[k+4]-massVelY[i])*ny;
        if(d<r)this.hit(f,i,r-d,speed,nx,ny);
        // Resolve an approaching shoulder against a compressible walker.
        // Only the actual closing speed and instantaneous compression
        // contribute. A group simply walking together has zero drag.
        // Until a fall reaches the floor the moving body still has
        // mass. Measure resistance using the uncompressed width so that
        // folding a shoulder never causes a loss of contact pressure.
        const gap=d-shell,u=Math.min(1,(.13-gap)*10);
        const magnitude=Math.min(640,Math.max(0,2350*(.052-gap)+225*speed))*
          Math.min(1.9,f.restRadius[i]*f.restRadius[i]*8.4)*u;
        const j=k/5*2;
        reaction[j]-=nx*magnitude;reaction[j+1]-=ny*magnitude;
      }
    }
    // Allow for the swept volume of a full-body root approaching across
    // a narrow opening. Keep the trigger for an actual impact at the
    // original physical radius.
    for(let k=5;k<owner.length;k+=5)
      owner[k+2]+=.022+Math.min(.055,.065*Math.hypot(owner[k+3],owner[k+4]));
    owner[2]+=near.length?.12:BUFFER;
    // Predict a closing gap, rather than waiting for two exclusion surfaces
    // to meet and having to clear a trapped disk in a single frame.
    const future=this.forecast;
    for(let k=0;k<owner.length;k+=5){
      const dx=owner[k+3],dy=owner[k+4],h=Math.min(.36,.44/Math.sqrt(dx*dx+dy*dy+EPS));
      future[k]=owner[k]+dx*h;future[k+1]=owner[k+1]+dy*h;
      future[k+2]=owner[k+2]+.045;
    }
  }

  private hit(f:CrowdFlow,i:number,depth:number,speed:number,nx:number,ny:number) {
    const {compression,impact,normalX,normalY}=f.contacts;
    if(speed>impact[i]||(!impact[i]&&depth>compression[i])){
      normalX[i]=nx;normalY[i]=ny;impact[i]=Math.max(0,speed);
    }
    if(depth>compression[i])compression[i]=depth;
  }

  private candidate(f:CrowdFlow,i:number,j:number,a:number,b:number,r:number,keep=true){
    const dx=a-f.x[j],dy=b-f.y[j],q=r+f.radius[j];
    if(dx*dx+dy*dy>=q*q)return;
    if(f.supportBase[i]===j||f.supportBase[j]===i)return;
    if(this.wasLow[i]&&this.wasLow[j]&&f.floorHeight[i]&&f.floorHeight[j])return;
    if((f.floorHeight[i]>0&&canStep(f,j,i))||(f.floorHeight[j]>0&&canStep(f,i,j)))return;
    if(!!f.floorHeight[i]!==!!f.floorHeight[j]){
      if(f.floorHeight[i])this.resting.add(j,i);else this.resting.add(i,j);
    }
    if(keep)this.pair.add(i,j);
  }

  // Fixed roots and walls are both filtered by the active region. Use
  // one test in the global and local passes to keep their margins equal.
  private fixedCandidates(f:CrowdFlow,i:number,h:number,a:number,b:number,r:number){
    const {cellMask,owner,fixed}=this;
    const mask=cellMask[h];
    if((mask&2)&&!f.floorHeight[i])for(let k=0;k<owner.length;k+=5){
      const dx=a-owner[k],dy=b-owner[k+1],q=r+owner[k+2]+.32;
      if(dx*dx+dy*dy<q*q&&!crossing(f,i,k))fixed.add(i,k);
    }
    this.wallCandidates(i,mask,a,b,r);
  }

  private wallCandidates(i:number,mask:number,a:number,b:number,r:number){
    const {blocks,walls}=this;
    if(mask&1)for(let k=0;k<blocks.length;k++){
      const o=blocks[k];
      if(Math.abs(a-o.x)<o.w*.5+r&&Math.abs(b-o.y)<o.d*.5+r)walls.add(i,k);
    }
    if(Math.abs(a)+r>this.edge||Math.abs(b)+r>this.edge)walls.add(i,-1);
  }

  private build(f:CrowdFlow) {
    const {heads,next,refX,refY,pair,fixed,walls,cache}=this;
    const {x,y,radius,floorHeight:low,supportBase}=f;
    heads.fill(-1);pair.count=fixed.count=walls.count=this.resting.count=0;
    cache?.begin();refX.set(x);refY.set(y);
    for(let i=0;i<f.count;i++){
      const a=x[i],b=y[i],r=radius[i]+HALO,h=key(a,b);
      if(cache&&cache.valid(i,h,a,b,radius[i])){
        // Cached rows account for most of a rebuild. Standing disks need
        // only distance and support checks, in the same predictor order.
        // Keep all questions of load or stepping in candidate().
        const from=cache.offsets[i],end=cache.offsets[i+1],base=supportBase[i];
        for(let k=from;k<end;k++){
          const j=cache.rows[k];
          if(low[i]||low[j])this.candidate(f,i,j,a,b,r);
          else if((a-x[j])**2+(b-y[j])**2<(r+radius[j])**2&&base!==j&&supportBase[j]!==i)pair.add(i,j);
        }
      }else{
        for(let k=0;k<9;k++)for(let j=heads[h+neighbors[k]];j>=0;j=next[j])
          this.candidate(f,i,j,a,b,r);
      }
      next[i]=heads[h];heads[h]=i;
      this.fixedCandidates(f,i,h,a,b,r);
    }
    this.maxShift=0;this.focused=false;
  }

  // Only report penetrations and approach speeds that exist before solving.
  // A neighbour pushed into someone during an iteration has not acquired
  // an extra impact velocity. A persistent shove is observed again next step.
  private sample(f:CrowdFlow) {
    const {pair,massVelX,massVelY}=this, {x,y,radius}=f;
    for(let k=0;k<pair.count;k++) {
      const i=pair.a[k],j=pair.b[k],dx=x[i]-x[j],dy=y[i]-y[j],sum=radius[i]+radius[j];
      const dd=dx*dx+dy*dy;if(dd>=sum*sum)continue;
      const d=Math.sqrt(dd),nx=d>EPS?dx/d:1,ny=d>EPS?dy/d:0;
      const speed=(massVelX[j]-massVelX[i])*nx+(massVelY[j]-massVelY[i])*ny;
      this.hit(f,i,sum-d,speed,nx,ny);this.hit(f,j,sum-d,speed,-nx,-ny);
      if(f.contacts.pair&&speed>.09&&f.knockdown[i]<0&&f.knockdown[j]<0)
        f.contacts.pair(i,j,nx,ny,speed,massVelX[j]*nx+massVelY[j]*ny);
    }
  }

  // Reading occupancy before the balance observer prevents recovery into
  // an occupied footprint. Recheck after projection for the rendered step.
  supports(f:CrowdFlow,occupancy:boolean) {
    const {x,y,radius,rig,knockdown,knockYaw,knockSide,floorHeight,occupied,stepOver,stepHeight,stepLoad}=f;
    const {owner,heads,next,shape:s}=this;
    if(occupancy){occupied.fill(0);f.occupiedNear.fill(0);this.yieldX.fill(0);this.yieldY.fill(0)}
    else{stepOver.fill(-1);f.stepNear.fill(-1);stepHeight.fill(0);stepLoad.fill(0)}
    for(let i=0;i<f.count;i++){
      if(floorHeight[i]<=0)continue;
      if(!fillKnockShape(s,rig[i],knockdown[i],knockSide[i],knockYaw[i])){
        s.ax=s.ay=s.bx=s.by=0;s.r=radius[i];
      }
      const u=s.bx-s.ax,v=s.by-s.ay,inv=1/Math.max(EPS,u*u+v*v),h=key(x[i],y[i]);
      if(occupancy)this.footprint.set(rig[i],knockdown[i],knockSide[i],knockYaw[i],x[i],y[i]);
      if(occupancy)for(let k=0;k<owner.length;k+=5){
        const dx=x[i]-owner[k],dy=y[i]-owner[k+1],r=this.hardRadius[k/5]+.01;
        const t=Math.max(0,Math.min(1,-(u*(dx+s.ax)+v*(dy+s.ay))*inv));
        const fx=x[i]-this.forecast[k],fy=y[i]-this.forecast[k+1];
        if(dx*dx+dy*dy<(r+radius[i])**2||(dx+s.ax+u*t)**2+(dy+s.ay+v*t)**2<(r+s.r)**2||
          fx*fx+fy*fy<(r+radius[i]+.09)**2){
          occupied[i]=f.occupiedNear[i]=1;break;
        }
      }
      for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){
        for(let j=heads[h+row*ROW+col];j>=0;j=next[j]){
          if(j===i||floorHeight[j]>0)continue;
          const a=x[i]-x[j],b=y[i]-y[j];
          const t=Math.max(0,Math.min(1,-(u*(a+s.ax)+v*(b+s.ay))*inv));
          const dist2=(a+s.ax+u*t)**2+(b+s.ay+v*t)**2;
          if(occupancy){
            if(a*a+b*b<(radius[i]+radius[j]+.001)**2)occupied[i]=1;
            if(!occupied[i]&&a*a+b*b<4.7&&knockdown[j]<0){
              const c=Math.cos(f.yaw[j]),q=Math.sin(f.yaw[j]),p=this.foot;
              const giant=rig[j]===10,span=giant?.16:.12,width=giant?.09:.055;
              for(let leg=0;leg<2;leg++){
                sole(p,rig[j],f.phase[j],leg);
                // Match StepOver's planted sole and visible shoe centroid.
                p.x+=leg?f.steps.stepRX[j]:f.steps.stepLX[j];
                p.y+=(leg?-1:1)*(giant?.034:.017)+(leg?f.steps.stepRY[j]:f.steps.stepLY[j]);
                if(this.footprint.height(x[j]+p.x*c-p.y*q,y[j]+p.x*q+p.y*c,c,q,span,width,.015)>.01){
                  occupied[i]=1;break;
                }
              }
            }
            if(f.recovering[i]&&knockdown[j]<0&&dist2<(s.r+radius[j]+.36)**2){
              // Clear both the trunk and the ends of the actual silhouette.
              // This is a steering bias only. A walker already crossing it
              // keeps a way out even when the centre is behind that walker.
              const d=Math.sqrt(dist2),gap=d-s.r-radius[j];
              const q=Math.min(2.25,(.36-gap)*4.2)/Math.max(.06,d);
              this.yieldX[j]-=(a+s.ax+u*t)*q;
              this.yieldY[j]-=(b+s.ay+v*t)*q;
            }
            continue;
          }
          if(dist2>=(s.r+radius[j])**2||!canStep(f,j,i))continue;
          const load=Math.min(1,(s.r+radius[j]-Math.sqrt(dist2))/radius[j]);
          if(load*floorHeight[i]<=stepLoad[j]*stepHeight[j])continue;
          stepOver[j]=i;stepHeight[j]=floorHeight[i];stepLoad[j]=load;
        }
      }
    }
    if(occupancy)this.relief.hold(f);else this.supportNear(f);
  }

  // Real MuJoCo bodies share the same step cost and reach as a fallen
  // proxy. Their position is read-only and their current tread, if supplied,
  // also drives the individual soles in StepOver.
  private supportNear(f:CrowdFlow){
    const {x,y,radius,stepOver,stepHeight,stepLoad,stepNear,nearBodies}=f;
    const {heads,next}=this;
    for(let i=0;i<nearBodies.length;i++){
      const s=nearBodies[i].ground;
      if(!s||s.top<=0||s.top>NEAR_TOP)continue;
      const u=s.bx-s.ax,v=s.by-s.ay,inv=1/Math.max(EPS,u*u+v*v);
      const h=key((s.ax+s.bx)*.5,(s.ay+s.by)*.5);
      for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){
        for(let j=heads[h+row*ROW+col];j>=0;j=next[j]){
          const dx=x[j]-s.ax,dy=y[j]-s.ay;
          const t=Math.max(0,Math.min(1,(u*dx+v*dy)*inv));
          const d=(dx-t*u)**2+(dy-t*v)**2;
          if(d>=(s.r+radius[j])**2){
            // The shoulders can extend beyond the diagram of the prone
            // torso. Keep the exit open across that last strip, with no
            // load or lift once the soles leave the measured surface.
            const b=nearBodies[i];
            if((x[j]-b.x)**2+(y[j]-b.y)**2<(radius[j]+(b.radius??.32))**2&&
               !canStepHeight(f,j,s.top)&&canStepNear(f,j,s)){
              f.treads.record(j,s);
              if(stepOver[j]<0&&stepNear[j]<0)stepNear[j]=i;
            }
            continue;
          }
          if(!canStepNear(f,j,s))continue;
          f.treads.record(j,s);
          const load=Math.min(1,(s.r+radius[j]-Math.sqrt(d))/radius[j]);
          if(load*s.top<=stepLoad[j]*stepHeight[j])continue;
          stepOver[j]=-1;stepNear[j]=i;stepHeight[j]=s.top;stepLoad[j]=load;
        }
      }
    }
  }

  // A fallen body extends well past its centre. Resolve a second contact
  // against its measured projected capsule. The disk at the hips remains
  // a hard constraint when there is no room for the limbs to spread.
  private silhouettes(f:CrowdFlow,dt:number) {
    const {x,y,radius,knockdown,knockSide,knockYaw,rig}=f;
    const {shape:s,heads,next,owner,invMass}=this;
    const maxStep=dt*1.8;
    for(let i=0;i<f.count;i++) {
      if(knockdown[i]<0||!fillKnockShape(s,rig[i],knockdown[i],knockSide[i],knockYaw[i]))continue;
      const u=s.bx-s.ax,v=s.by-s.ay,inv=1/Math.max(EPS,u*u+v*v),h=key(x[i],y[i]);
      for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){
        for(let j=heads[h+row*ROW+col];j>=0;j=next[j]) {
          if(j===i)continue;
          if(f.floorHeight[i]>0&&canStep(f,j,i))continue;
          if(f.floorHeight[i]>0&&f.floorHeight[j]>0&&(this.wasLow[j]||knockdown[i]<knockdown[j]))continue;
          const a=x[i]+s.ax-x[j],b=y[i]+s.ay-y[j];
          const t=Math.max(0,Math.min(1,-(u*a+v*b)*inv));
          const dx=a+u*t,dy=b+v*t,d2=dx*dx+dy*dy,r=s.r+radius[j];
          if(d2>=r*r||d2<EPS*EPS)continue;
          const d=Math.sqrt(d2),q=Math.min(maxStep,(r-d)*.78)/d;
          const part=f.floorHeight[i]>0?0:f.floorHeight[j]>0?1:invMass[i]/(invMass[i]+invMass[j]);
          x[i]+=dx*q*part;y[i]+=dy*q*part;
          x[j]-=dx*q*(1-part);y[j]-=dy*q*(1-part);
          this.maxShift=Math.max(this.maxShift,(x[j]-this.refX[j])**2+(y[j]-this.refY[j])**2);
        }
      }
      if(!f.floorHeight[i])for(let k=0;k<owner.length;k+=5){
        if(crossing(f,i,k))continue;
        const a=x[i]+s.ax-owner[k],b=y[i]+s.ay-owner[k+1];
        const t=Math.max(0,Math.min(1,-(u*a+v*b)*inv));
        const dx=a+u*t,dy=b+v*t,d2=dx*dx+dy*dy,r=s.r+owner[k+2];
        if(d2>=r*r||d2<EPS*EPS)continue;
        const d=Math.sqrt(d2),q=Math.min(maxStep,r-d)/d;
        x[i]+=dx*q;y[i]+=dy*q;
      }
      this.maxShift=Math.max(this.maxShift,(x[i]-this.refX[i])**2+(y[i]-this.refY[i])**2);
    }
  }

  // Project only the sparse list of potential contacts. Positions are
  // updated immediately so loads travel down a chain within this update.
  private sweep(f:CrowdFlow,reverse:boolean,skin:number,sense=false,awake?:AwakePairs,sparse=false) {
    const {x,y,radius,vx,vy}=f;
    const {invMass,pair,fixed,walls,owner,refX,refY,blocks}=this;
    let shift=this.maxShift,worst=0;
    const words=sparse?awake!.words:undefined,end=(pair.count+31)>>>5;
    let t=0,w=reverse?end-1:0,remaining=-1;
    for(;;){
      let k;
      if(!words){
        if(t===pair.count)break;
        k=reverse?pair.count-1-t:t;t++;
      }else{
        // Read the word again after a correction. A later contact in
        // this very word may have just become eligible for projection.
        let pending=remaining&words[w];
        while(!pending){
          w+=reverse?-1:1;
          if(w<0||w===end)break;
          pending=words[w];remaining=-1;
        }
        if(!pending)break;
        const bit=reverse?31-Math.clz32(pending):31-Math.clz32(pending&-pending);
        remaining=reverse?(1<<bit)-1:-2<<bit;
        k=(w<<5)+bit;
      }
      const i=pair.a[k],j=pair.b[k];
      const dx=x[i]-x[j],dy=y[i]-y[j],r=radius[i]+radius[j],target=r+skin+BUFFER,d2=dx*dx+dy*dy;
      if(d2>=target*target)continue;
      if(awake){
        if(awake.head[i]>=0)awake.wake(i);
        if(awake.head[j]>=0)awake.wake(j);
      }
      const d=Math.sqrt(d2);
      const q=target-d+Math.min(.012,skin<.002?.55*(target-d):0);
      let nx:number,ny:number;
      if(d>EPS){nx=dx/d;ny=dy/d}
      else{const a=i*2.39+j*1.75;nx=Math.cos(a);ny=Math.sin(a)}
      // If two bodies touch the ground on different ticks, retain the
      // first footprint, irrespective of the lengths of the two falls.
      const share=f.floorHeight[i]>0?(f.floorHeight[j]>0&&!this.wasLow[i]&&
        (this.wasLow[j]||f.knockdown[i]<f.knockdown[j])?1:0):
        f.floorHeight[j]>0?1:this.focused&&!this.movable[i]?0:this.focused&&!this.movable[j]?1:
          invMass[i]/(invMass[i]+invMass[j]);
      if(d<r+BUFFER){
        if(sense&&d<r)this.pressure(f,i,j,r-d,nx,ny);
        worst=Math.max(worst,r+BUFFER-d);
        const speed=(vx[j]-vx[i])*nx+(vy[j]-vy[i])*ny;
        if(speed>0) {
          vx[i]+=nx*speed*share;vy[i]+=ny*speed*share;
          vx[j]-=nx*speed*(1-share);vy[j]-=ny*speed*(1-share);
        }
      }
      x[i]+=nx*q*share;y[i]+=ny*q*share;x[j]-=nx*q*(1-share);y[j]-=ny*q*(1-share);
      shift=Math.max(shift,(x[i]-refX[i])**2+(y[i]-refY[i])**2,(x[j]-refX[j])**2+(y[j]-refY[j])**2);
    }
    const savedWalls=walls.count;
    for(let t=0;t<fixed.count;t++) {
      const k=reverse?fixed.count-1-t:t,i=fixed.a[k],j=fixed.b[k];
      const dx=x[i]-owner[j],dy=y[i]-owner[j+1],r=radius[i]+owner[j+2],d2=dx*dx+dy*dy;
      if(d2>=(r+skin)**2)continue;
      // A wall can block the radial escape from the player. The steering
      // pass already budgets tangential travel to regain the gait margin.
      // Preserve that budget while all hard contacts remain clear.
      if(j===0&&this.wallSlide[i]&&d2>=(radius[i]+this.hardRadius[0])**2)continue;
      const d=Math.sqrt(d2),nx=d>EPS?dx/d:1,ny=d>EPS?dy/d:0;
      if(d<r) {
        worst=Math.max(worst,r-d);
      }
      const goal=r+skin+Math.min(.008,skin<.002?.4*(r+skin-d):0);
      if(awake&&awake.head[i]>=0)awake.wake(i);
      x[i]=owner[j]+nx*goal;y[i]=owner[j+1]+ny*goal;
      // One root correction can cross the wall candidate halo. Check the
      // new position before this sweep ends, even if later roots are clear.
      if(Math.abs(x[i]-refX[i])>HALO||Math.abs(y[i]-refY[i])>HALO)
        this.wallCandidates(i,this.cellMask[key(x[i],y[i])],x[i],y[i],radius[i]);
      if(t+1===fixed.count||fixed.a[reverse?k-1:k+1]!==i)
        shift=Math.max(shift,(x[i]-refX[i])**2+(y[i]-refY[i])**2);
    }
    for(let k=0;k<walls.count;k++) {
      const i=walls.a[k],j=walls.b[k],r=radius[i];
      if(awake&&awake.head[i]>=0)awake.wake(i);
      if(j<0){
        const q=this.edge-r;
        x[i]=Math.max(-q,Math.min(q,x[i]));y[i]=Math.max(-q,Math.min(q,y[i]));
      }else{
        const b=blocks[j],dx=x[i]-b.x,dy=y[i]-b.y;
        const sx=.5*b.w+r-Math.abs(dx),sy=.5*b.d+r-Math.abs(dy);
        if(sx<0||sy<0)continue;
        const nx=sx<sy?(dx<0?-1:1):0,ny=nx===0?(dy<0?-1:1):0;
        const depth=Math.min(sx,sy);
        x[i]+=nx*(depth+.00001);y[i]+=ny*(depth+.00001);
        worst=Math.max(worst,depth);
      }
      shift=Math.max(shift,(x[i]-refX[i])**2+(y[i]-refY[i])**2);
    }
    walls.count=savedWalls;
    this.maxShift=shift;
    return worst;
  }

  private pressure(f:CrowdFlow,i:number,j:number,depth:number,nx:number,ny:number) {
    const c=f.contacts;
    if(depth>c.compression[i]) {
      c.compression[i]=depth;
      if(!c.impact[i]){c.normalX[i]=nx;c.normalY[i]=ny}
    }
    if(depth>c.compression[j]) {
      c.compression[j]=depth;
      if(!c.impact[j]){c.normalX[j]=-nx;c.normalY[j]=-ny}
    }
  }

  // A disk between three approaching bodies can have opposing normals.
  // In that case the nearest feasible point on the union of circular
  // exclusion regions lies on one arc or at the meeting of two arcs.
  private untangle(f:CrowdFlow,anticipate=0) {
    const {fixed,resting}=this,{x,y,radius}=f,roots=anticipate?this.forecast:this.owner;
    let changed=false;
    for(let k=0;k<fixed.count+(anticipate?0:resting.count);k++){
      const foot=k>=fixed.count;
      const i=foot?resting.a[k-fixed.count]:fixed.a[k],j=foot?resting.b[k-fixed.count]:fixed.b[k];
      const ox=x[i],oy=y[i],r=radius[i];
      if(f.floorHeight[i])continue;
      let owner=roots,end=owner.length;
      if(anticipate){
        if(k&&fixed.a[k-1]===i)continue;
        if(k+1===fixed.count||fixed.a[k+1]!==i)continue;
        let pinched=0;
        for(let p=k;p<fixed.count&&fixed.a[p]===i;p++){
          const q=fixed.b[p];
          if((ox-owner[q])**2+(oy-owner[q+1])**2<(r+owner[q+2]+.03)**2)pinched++;
        }
        if(pinched<2)continue;
      }
      if(!anticipate){
        if(foot){
          if((ox-x[j])**2+(oy-y[j])**2>=(r+radius[j]-.00015)**2)continue;
        }else if((ox-owner[j])**2+(oy-owner[j+1])**2>=(r+owner[j+2]-.00015)**2)continue;
        // Include unwalkable low bodies in the same nearest-free-arc
        // query as the physical owners. The older body never moves.
        if(resting.count) {
          if(this.local.length<end+5*resting.count)this.local=new Float64Array(end+10*resting.count);
          owner=this.local;owner.set(roots);
          for(let t=0;t<resting.count;t++){
            if(resting.a[t]!==i)continue;
            const ix=resting.b[t];
            owner[end]=x[ix];owner[end+1]=y[ix];owner[end+2]=radius[ix]+BUFFER;end+=5;
          }
        }
      }
      let best=Infinity,a=ox,b=oy;
      const test=(tx:number,ty:number)=>{
        const d=(ox-tx)**2+(oy-ty)**2;
        if(d>=best||Math.max(Math.abs(tx),Math.abs(ty))+r>this.edge)return;
        for(let p=0;p<end;p+=5){
          if((tx-owner[p])**2+(ty-owner[p+1])**2<(r+owner[p+2]+.0001)**2&&!crossing(f,i,p))return;
        }
        for(const w of this.blocks)if(Math.abs(tx-w.x)<w.w*.5+r&&Math.abs(ty-w.y)<w.d*.5+r)return;
        a=tx;b=ty;best=d;
      };
      for(let u=0;u<end;u+=5){
        const ax=owner[u],ay=owner[u+1],ra=owner[u+2]+r+.001;
        const dist=Math.hypot(ox-ax,oy-ay);
        if(dist>ra+1.6||dist<EPS)continue;
        test(ax+ra*(ox-ax)/dist,ay+ra*(oy-ay)/dist);
        for(let v=0;v<u;v+=5){
          const dx=owner[v]-ax,dy=owner[v+1]-ay,rb=r+owner[v+2]+.001;
          const d=Math.sqrt(dx*dx+dy*dy);
          if(d>ra+rb||d<=Math.abs(ra-rb)+EPS)continue;
          const l=(d*d+ra*ra-rb*rb)/(2*d),h=Math.sqrt(Math.max(0,ra*ra-l*l));
          test(ax+(l*dx-h*dy)/d,ay+(l*dy+h*dx)/d);
          test(ax+(l*dx+h*dy)/d,ay+(l*dy-h*dx)/d);
        }
      }
      if(best<Infinity){
        const m=Math.min(1,(anticipate||.072)/Math.max(EPS,Math.sqrt(best)));
        let tx=ox+m*(a-ox),ty=oy+m*(b-oy);
        // The chosen exit is clear, but a shorter step toward it can cut
        // through a crate corner. Keep the tangential component on the
        // entry face even when the following focus finds no body pairs.
        if(m<1)for(const w of this.blocks){
          const sx=w.w*.5+r,sy=w.d*.5+r;
          const dx=sx-Math.abs(tx-w.x),dy=sy-Math.abs(ty-w.y);
          if(dx<=0||dy<=0)continue;
          const outsideX=Math.abs(ox-w.x)>=sx,outsideY=Math.abs(oy-w.y)>=sy;
          if(outsideX&&!outsideY||outsideX===outsideY&&dx<dy)tx=w.x+(ox<w.x?-1:1)*(sx+.00001);
          else ty=w.y+(oy<w.y?-1:1)*(sy+.00001);
        }
        x[i]=tx;y[i]=ty;changed=true;
      }
    }
    return changed;
  }

  // By the fourth pass practically all contacts are clear. Keep extra
  // sweeps local to the few areas being squeezed by a moving owner.
  private focus(f:CrowdFlow,wide=false) {
    const {active,pair,fixed,owner}=this,{x,y,radius}=f;
    active.fill(0);
    let needed=false;
    for(let k=0;k<pair.count;k++){
      const i=pair.a[k],j=pair.b[k],d=(x[i]-x[j])**2+(y[i]-y[j])**2;
      if(d>=(radius[i]+radius[j]+BUFFER)**2)continue;
      active[key(x[i],y[i])]=2;active[key(x[j],y[j])]=2;needed=true;
    }
    for(let k=0;k<fixed.count;k++){
      const i=fixed.a[k],j=fixed.b[k],d=(x[i]-owner[j])**2+(y[i]-owner[j+1])**2;
      if(d>=(radius[i]+owner[j+2])**2)continue;
      active[key(x[i],y[i])]=2;needed=true;
    }
    if(!needed)return false;
    for(let h=0;h<active.length;h++)if(active[h]===2){
      const w=wide?3:1;
      for(let a=-w;a<=w;a++)for(let b=-w;b<=w;b++){
        const p=h+a*ROW+b;if(active[p]===0)active[p]=1;
      }
    }
    for(let i=0;i<f.count;i++)this.movable[i]=active[key(x[i],y[i])];
    this.focused=true;
    this.trim(pair,f,true);this.trim(fixed,f,false);this.trim(this.walls,f,false);
    return true;
  }

  // Repeat a focused sweep after a global contact pass. The balance observer
  // has finished, so every radius, owner and step classification is stable.
  // Before the previous sweep, every unresolved contact was in a cell with
  // active = 2. Another cell can now become unresolved only through movement.
  private refocus(f:CrowdFlow,wide:boolean,zone:FocusRows,aligned:boolean) {
    const {x,y,radius:r,floorHeight:low,count:n}=f;
    const {heads,next,refX,refY,active,owner,cellMask,cache}=this;
    const {cells,outer,dirty,hits,pending}=zone;
    cache?.begin();
    const lastX=aligned?refX:zone.startX,lastY=aligned?refY:zone.startY;
    outer.fill(0);heads.fill(-1);
    let count=0;
    for(let i=0;i<n;i++){
      const h=cells[i]=key(x[i],y[i]);
      next[i]=heads[h];heads[h]=i;
      hits[i]=cache&&cache.valid(i,h,x[i],y[i],r[i])?1:0;
      // Bit 0 selects the same dirty endpoints as a full fresh scan.
      // Bit 1 asks for the spatial hash as well as the old pair list.
      let mode=(active[h]===2||x[i]!==lastX[i]||y[i]!==lastY[i])?1:0;
      if((mode&&(!this.movable[i]||!cache))||(x[i]-refX[i])**2+(y[i]-refY[i])**2>.01||
          r[i]>.646||(!aligned&&(low[i]||r[i]!==cache?.radius[i])))mode|=2;
      pending[i]=mode;
      if(mode)dirty[count++]=i;
      // Keep *all* low/upright rows, including remote bodies, because
      // untangle and the final support check read the untrimmed list.
      if(low[i])for(let k=0;k<9;k++)outer[h+neighbors[k]]=1;
    }
    active.fill(0);
    let needed=false;
    // Two endpoints each within 10 cm of build() cannot have crossed
    // from outside the 20.5 cm candidate margin to within the 4 mm skin.
    // At least one must be dirty and then movable at the previous focus,
    // so every such row survived trim(). Scan all exceptions in the hash,
    // including the first pass after a fall and any oversized test disk.
    const prior=this.pair;
    for(let t=0;t<prior.count;t++){
      const i=prior.a[t],j=prior.b[t];
      if((pending[i]|pending[j])!==1)continue;
      if((x[i]-x[j])**2+(y[i]-y[j])**2>=(r[i]+r[j]+BUFFER)**2)continue;
      active[cells[i]]=active[cells[j]]=2;needed=true;
    }
    for(let t=0;t<count;t++){
      const i=dirty[t],a=x[i],b=y[i],h=cells[i];
      if(pending[i]&2)for(let k=0;k<9;k++)for(let j=heads[h+neighbors[k]];j>=0;j=next[j]){
        if(!((pending[i]|pending[j])&1)||i===j||(a-x[j])**2+(b-y[j])**2>=(r[i]+r[j]+BUFFER)**2)continue;
        if(f.supportBase[i]===j||f.supportBase[j]===i)continue;
        if(this.wasLow[i]&&this.wasLow[j]&&low[i]&&low[j])continue;
        if((low[i]&&canStep(f,j,i))||(low[j]&&canStep(f,i,j)))continue;
        active[h]=active[cells[j]]=2;needed=true;
      }
      if((pending[i]&1)&&!low[i]&&(cellMask[h]&2))for(let k=0;k<owner.length;k+=5){
        if((a-owner[k])**2+(b-owner[k+1])**2<(r[i]+owner[k+2])**2&&!crossing(f,i,k)){
          active[h]=2;needed=true;break;
        }
      }
    }
    // With no region to trim, the ordinary pass leaves its full rows
    // available to the final contact and support queries.
    if(!needed){this.build(f);return this.focus(f,wide)}
    // Match focus() exactly, including the clipped edges of the world.
    const w=wide?3:1;
    for(let h=0;h<active.length;h++)if(active[h]===2){
      for(let a=-w;a<=w;a++)for(let b=-w;b<=w;b++){
        const p=h+a*ROW+b;if(active[p]===0)active[p]=1;
      }
      for(let a=-w-1;a<=w+1;a++)for(let b=-w-1;b<=w+1;b++)outer[h+a*ROW+b]=1;
    }
    const {pair,fixed,walls,resting,movable}=this;
    refX.set(x);refY.set(y);
    pair.count=resting.count=fixed.count=walls.count=0;
    // Reinsert in ascending ID order, including actors outside the
    // search, so later rows and the final foot queries see identical
    // bucket order. The extra ring covers every neighbour of a movable
    // actor. Remote low-body rows are still needed by untangle().
    heads.fill(-1);
    for(let i=0;i<n;i++){
      const h=cells[i],move=movable[i]=active[h];
      if(!outer[h]){next[i]=heads[h];heads[h]=i;continue}
      const a=x[i],b=y[i],rad=r[i]+HALO;
      if(hits[i]&&cache){
        for(let k=cache.offsets[i];k<cache.offsets[i+1];k++){
          const j=cache.rows[k];
          const keep=move||movable[j];
          if(low[i]||low[j])this.candidate(f,i,j,a,b,rad,!!keep);
          else if(keep&&(a-x[j])**2+(b-y[j])**2<(rad+r[j])**2&&
            f.supportBase[i]!==j&&f.supportBase[j]!==i)pair.add(i,j);
        }
      }else for(let k=0;k<9;k++)for(let j=heads[h+neighbors[k]];j>=0;j=next[j]){
        const keep=move||movable[j];
        if(keep||low[i]||low[j])this.candidate(f,i,j,a,b,rad,!!keep);
      }
      next[i]=heads[h];heads[h]=i;
      if(move)this.fixedCandidates(f,i,h,a,b,rad);
    }
    this.maxShift=0;this.focused=true;
    return true;
  }

  private trim(rows:Candidates,f:CrowdFlow,two:boolean) {
    const {a,b,count}=rows,{movable}=this;
    let p=0;
    for(let k=0;k<count;k++){
      const i=a[k],j=b[k];
      if(!movable[i]&&(!two||!movable[j]))continue;
      a[p]=i;b[p]=j;p++;
    }
    rows.count=p;
  }

  solve(f:CrowdFlow,dt:number,lastX:Float32Array,lastY:Float32Array) {
    this.project(f,dt);
    this.relief.finish(f,dt,lastX,lastY,this.wasLow,this.owner,this.hardRadius,BUFFER,this.resting,this.pair,this.fixed);
    if(f.nearFalls.size){
      f.nearFalls.update(f,dt);
      for(const [i,fall] of f.nearFalls){
        if(stepBand(f.floorHeight[i])>stepBand(fall.previousTop))
          this.relief.clearRaised(f,i,fall.previousTop,lastX,lastY,this.wasLow,this.owner,this.hardRadius,BUFFER);
      }
    }
  }

  private project(f:CrowdFlow,dt:number) {
    this.build(f);
    this.sample(f);
    this.untangle(f,dt*.75);
    this.sweep(f,false,SKIN,true);
    this.supports(f,true);
    f.observer?.(f,dt);
    this.relief.landing(f,this.wasLow);
    if(f.nearFalls.size)f.nearFalls.update(f,dt);
    for(let i=0;i<f.count;i++)if(this.wasLow[i]!==stepBand(f.floorHeight[i])||
      this.wasSolid[i]!==Number(f.recovering[i]===2)||this.wasWalking[i]!==Number(f.knockdown[i]<=0)){
      this.build(f);break;
    }
    this.relief.remember(f);
    this.silhouettes(f,dt);
    this.relief.restore(f);
    for(let pass=1;pass<6;pass++){
      if(pass===3)for(let k=0;k<this.owner.length;k+=5)this.owner[k+2]=this.hardRadius[k/5];
      if(this.maxShift>.18*HALO*HALO)this.build(f);
      const worst=this.sweep(f,(pass&1)!==0,pass<4?SKIN:.002);
      if(worst<.00008&&this.maxShift<.18*HALO*HALO)return;
    }
    if(this.maxShift>.18*HALO*HALO)this.build(f);
    if(!this.focus(f))return;
    let aligned=false;
    // The first focus can run several sweeps after build(). Until the
    // next rebuild, change detection needs the exact positions at focus.
    const zone=this.zone;
    if(zone){zone.startX.set(f.x);zone.startY.set(f.y)}
    let stable=0;
    for(let pass=0;pass<125;pass++){
      // Avoid building incident lists for brief or very small contacts.
      // The fourth sweep is still complete. It identifies the first
      // affected endpoints for the sparse sweeps that follow.
      const awake=zone&&stable>=3&&this.pair.count>=512?zone.awake:undefined;
      if(awake&&stable===3)awake.begin(this.pair);
      const worst=this.sweep(f,(pass&1)!==0,.0004,false,awake,stable>3&&!!awake);
      stable++;
      if(pass===24||(pass%30===29&&this.untangle(f))||this.maxShift>.18*HALO*HALO){
        stable=0;
        if(zone){
          if(!this.refocus(f,pass>=24,zone,aligned))return;
          aligned=true;
        }else{
          this.build(f);if(!this.focus(f,pass>=24))return;
        }
        continue;
      }
      if(worst<.00025)break;
    }
  }
}
