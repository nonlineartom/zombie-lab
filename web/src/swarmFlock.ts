// Local perception for the district. No motion integration, player prediction
// or path decisions here. A packet keeps its original observation time on
// every hop. A crowd can pass on a sighting but cannot keep it fresh by echo.
import type { CrowdAttention } from './crowdAttention.ts';
import type { Hunt } from './hunt.ts';
import type { WildCrowd } from './wildCrowd.ts';
import type { Rect } from './crowdFlow.ts';

export interface FlockBodies {
  wild?:WildCrowd;
  attention?:CrowdAttention;
  hunt?:Hunt;
  x:Float32Array; y:Float32Array; vx:Float32Array; vy:Float32Array;
  yaw:Float32Array; floorHeight:Float32Array; radius:Float32Array;
}

const RANGE=3, W=54, ZERO=W/2, CELLS=W*W;
const bin=(x:number,y:number)=>(ZERO+Math.floor(y/RANGE))*W+ZERO+Math.floor(x/RANGE);
const OFFSETS=[0,1,-1,W,-W,W-1,W+1,-W-1,-W+1];
const SAMPLE=.20, LIFE=6;
const LATTICE=17; // 7.5 m spacing covers the district with a padded border.
function noise(field:Float32Array,h:number,u:number,v:number){
  return (1-v)*((1-u)*field[h]+u*field[h+1])+v*((1-u)*field[h+LATTICE]+u*field[h+LATTICE+1]);
}
const bound=(v:number)=>Math.max(-1,Math.min(1,v));
const edge=(x:number,m=48.8)=>Math.min(m,Math.max(-m,x));
const vector=(x:number,y:number)=>1/Math.max(1,Math.sqrt(x*x+y*y));
const inward=(x:number,m:number)=>bound((x-Math.max(-m,Math.min(m,x)))*.56);
const TAU=Math.PI*2;
function blocked(o:Rect,x:number,y:number,dx:number,dy:number){
  const hx=Math.abs(dx)*.5,hy=Math.abs(dy)*.5;
  if(Math.abs(x+dx*.5-o.x)>o.w*.5+hx||Math.abs(y+dy*.5-o.y)>o.d*.5+hy)return false;
  return Math.abs((x-o.x)*dy-(y-o.y)*dx)<=o.w*hy+o.d*hx;
}

/** Every output is indexed like the proxy arrays. Scalar intensities are
 * normalized. age is seconds since the original observation (99 = searching),
 * track is m/s and goal is a world position. Vector norms are at most one
 * apart from track (4) and social (.65). Call adopt if a proxy is replaced. */
export class SwarmFlock {
  readonly seen:Uint8Array;
  readonly confidence:Float32Array;
  readonly age:Float32Array;
  readonly goalX:Float32Array; readonly goalY:Float32Array;
  readonly trackX:Float32Array; readonly trackY:Float32Array;
  readonly alignX:Float32Array; readonly alignY:Float32Array;
  readonly cohereX:Float32Array; readonly cohereY:Float32Array;
  readonly avoidX:Float32Array; readonly avoidY:Float32Array;
  readonly density:Float32Array; readonly pressure:Float32Array;
  readonly searchX:Float32Array; readonly searchY:Float32Array;
  readonly bias:Float32Array;
  readonly socialX:Float32Array; readonly socialY:Float32Array;
  private readonly n:number;
  private readonly blocks:readonly Rect[];
  private readonly starts=new Int32Array(CELLS+1);
  private readonly slots:Int32Array;
  private readonly mask=new Int32Array(CELLS);
  private readonly bins:Int32Array;
  private readonly packedX:Float32Array; private readonly packedY:Float32Array;
  private readonly neighbours:Int32Array;
  private readonly wake:Int32Array;
  private readonly priorBias:Float32Array; private readonly priorPressure:Float32Array;
  private readonly ticked:Float64Array;
  private readonly stamp:Float64Array;
  private readonly sent:Float64Array;
  private readonly mailTrust:Float32Array;
  private readonly mailX:Float32Array; private readonly mailY:Float32Array;
  private readonly mailVX:Float32Array; private readonly mailVY:Float32Array;
  private readonly tendency=new Float32Array(LATTICE*LATTICE);
  private readonly driftX=new Float32Array(LATTICE*LATTICE);
  private readonly driftY=new Float32Array(LATTICE*LATTICE);
  private readonly trust:Float32Array;
  private readonly phase:Float32Array;
  private readonly personality:Float32Array;
  private readonly range2:Float32Array;
  private time=0;
  private cursor=0;
  private remainder=0;
  private readonly step:number;
  private readonly rim:number;
  private readonly limit:number;
  constructor(count:number,seed:number,blocks:readonly Rect[]=[],half=50){
    this.step=half===50?7.5:10;this.rim=half-4.2;this.limit=half-1.2;
    this.blocks=blocks;this.n=count;
    const floats=()=>new Float32Array(count);
    this.seen=new Uint8Array(count);
    this.confidence=floats();this.age=floats();
    this.goalX=floats();this.goalY=floats();this.trackX=floats();this.trackY=floats();
    this.alignX=floats();this.alignY=floats();this.cohereX=floats();this.cohereY=floats();
    this.avoidX=floats();this.avoidY=floats();this.searchX=floats();this.searchY=floats();
    this.socialX=floats();this.socialY=floats();
    this.density=floats();this.pressure=floats();this.bias=floats();
    this.slots=new Int32Array(count);this.bins=new Int32Array(count);this.wake=new Int32Array(count);
    this.neighbours=new Int32Array(count);this.packedX=floats();this.packedY=floats();
    this.priorBias=floats();this.priorPressure=floats();
    this.ticked=new Float64Array(count);this.sent=new Float64Array(count);
    this.mailX=floats();this.mailY=floats();this.mailVX=floats();this.mailVY=floats();this.mailTrust=floats();
    this.stamp=new Float64Array(count);
    this.trust=floats();this.phase=floats();this.personality=floats();this.range2=floats();
    // A neighbour up to RANGE away can be hidden only by one of these boxes.
    for(let cell=0;cell<CELLS;cell++){
      const x=(cell%W-ZERO+.5)*RANGE,y=(Math.floor(cell/W)-ZERO+.5)*RANGE;
      if(blocks.length>31){this.mask[cell]=-1;continue}
      for(let k=0;k<blocks.length;k++){
        const o=blocks[k];
        if(Math.abs(o.x-x)<=o.w*.5+1.5*RANGE&&Math.abs(o.y-y)<=o.d*.5+1.5*RANGE)this.mask[cell]|=1<<k;
      }
    }
    this.reset(seed);
  }
  reset(seed:number){
    this.time=this.cursor=this.remainder=0;
    let state=seed^0x93d7f1d;
    const draw=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    for(let j=0;j<this.tendency.length;j++){
      this.tendency[j]=draw()*2-1;
      const theta=draw()*TAU;
      this.driftX[j]=Math.cos(theta);this.driftY[j]=Math.sin(theta);
    }
    for(let i=0;i<this.n;i++){
      this.personality[i]=draw()*2-1;
      this.range2[i]=(18+5*draw())**2;
      this.phase[i]=draw()*TAU;
      this.adopt(i);
    }
  }
  adopt(i:number){
    this.seen[i]=0;this.age[i]=99;this.ticked[i]=this.sent[i]=this.stamp[i]=-100;
    this.mailTrust[i]=this.mailX[i]=this.mailY[i]=this.mailVX[i]=this.mailVY[i]=0;
    this.confidence[i]=this.trust[i]=this.bias[i]=this.pressure[i]=this.density[i]=0;
    this.trackX[i]=this.trackY[i]=this.goalX[i]=this.goalY[i]=0;
    this.socialX[i]=this.socialY[i]=this.alignX[i]=this.alignY[i]=0;
    this.cohereX[i]=this.cohereY[i]=this.avoidX[i]=this.avoidY[i]=0;
    this.searchX[i]=this.searchY[i]=0;
  }
  // Separating axis test of a line segment against a rectangle. All hard
  // obstacles muffle social cues as well, including low district barriers.
  clear(x:number,y:number,dx:number,dy:number,mask=-1){
    for(let j=0;j<this.blocks.length;j++){
      if((mask&(1<<j))&&blocked(this.blocks[j],x,y,dx,dy))return false;
    }
    return true;
  }
  // Static visibility of a hypothetical point, with exactly the same
  // angular cutoff and occluders as a real sighting.
  canSee(i:number,ax:number,ay:number,yaw:number,px:number,py:number){
    const dx=px-ax,dy=py-ay,d2=dx*dx+dy*dy;
    return d2<=this.range2[i]&&(d2<=9||
      Math.cos(yaw)*dx+Math.sin(yaw)*dy>-.31*Math.sqrt(d2))&&this.clear(ax,ay,dx,dy);
  }
  // Read both groups' previous calls before either group acts. The bounded
  // articulated pool is small (at most 23), so this stays linear in crowd
  // size. An outsider supplies no position or target heading to the receiver.
  exchange(a:FlockBodies,b:FlockBodies){
    const u=a.hunt,v=b.hunt;
    if(!u||!v)return;
    u.outside.fill(0);v.outside.fill(0);
    if(u.config.quiet&&v.config.quiet)return;
    for(let i=0;i<a.x.length;i++){
      if(a.floorHeight[i]>0)continue;
      const x=a.x[i],y=a.y[i];
      neighbours:for(let j=0;j<b.x.length;j++){
        const dx=b.x[j]-x;
        if(Math.abs(dx)>=RANGE)continue;
        const dy=b.y[j]-y,r2=dx*dx+dy*dy;
        if(r2>=RANGE*RANGE||b.floorHeight[j]>0)continue;
        for(const block of this.blocks)if(blocked(block,x,y,dx,dy))continue neighbours;
        const w=1-r2/(RANGE*RANGE);
        u.outside[i]=Math.max(u.outside[i],v.call[j]*w);
        v.outside[j]=Math.max(v.outside[j],u.call[i]*w);
      }
    }
  }
  update(dt:number,px:number,py:number,b:FlockBodies){
    const n=this.n;
    if(!(dt>0)||!n)return;
    const first=this.time===0;
    this.time+=dt;
    const {x,y,floorHeight}=b,{starts,bins,slots}=this;
    starts.fill(0);
    let waking=0;
    for(let i=0;i<n;i++){
      if(floorHeight[i]>0){
        bins[i]=-1;
        if(this.ticked[i]>=0)this.adopt(i);
        continue;
      }
      if(!first&&this.ticked[i]<0)this.wake[waking++]=i;
      const h=bin(x[i],y[i]);
      bins[i]=h;starts[h]++;
    }
    // Turn counts into contiguous cell spans. Filling each span backwards
    // preserves the old newest-first list order, including floating-point
    // accumulation order and ties between equally credible reports.
    let total=0;
    for(let k=0;k<CELLS;k++){
      total+=starts[k];
      starts[k]=total;
    }
    starts[CELLS]=total;
    for(let i=0;i<n;i++){
      const h=bins[i];
      if(h<0)continue;
      const o=--starts[h];
      slots[o]=i;this.packedX[o]=x[i];this.packedY[o]=y[i];
    }
    // Prevent same-round order effects in the local pressure and bias fields.
    this.priorBias.set(this.bias);this.priorPressure.set(this.pressure);
    const portion=this.remainder+n*Math.min(1,dt/SAMPLE);
    const amount=first?n:Math.floor(portion+1e-9);
    this.remainder=first?0:portion-amount;
    // Consecutive slots are spatially mixed by CrowdFlow's spawn sampler.
    // Each sample is independent of wall clock and frame rate.
    // Publish previous observations before making this round of decisions.
    // This gives each relay one local reaction period. A walker receiving
    // news in this round cannot pass it through an arbitrary chain at once.
    const start=this.cursor;
    for(let k=0;k<amount;k++){
      const i=this.cursor;
      if(++this.cursor===n)this.cursor=0;
      this.sent[i]=this.stamp[i];this.mailTrust[i]=this.trust[i];
      this.mailX[i]=this.goalX[i];this.mailY[i]=this.goalY[i];
      this.mailVX[i]=this.trackX[i];this.mailVY[i]=this.trackY[i];
    }
    for(let k=0;k<amount;k++){
      const i=start+k>=n?start+k-n:start+k;
      if(floorHeight[i]<=0)this.sample(i,px,py,b);
    }
    // A replacement or a newly recovered walker should never spend its
    // first 200 ms looking at the previous occupant's memory or a null goal.
    for(let k=0;k<waking;k++){
      const i=this.wake[k];
      if(this.ticked[i]<0)this.sample(i,px,py,b);
    }
  }
  private sample(i:number,px:number,py:number,b:FlockBodies){
    const {x,y,yaw,vx,vy,radius}=b;
    const wild=b.wild;
    wild?.begin(i);b.hunt?.begin(i);b.attention?.begin(i);
    const vx0=vx[i],vy0=vy[i],r0=radius[i],stamp=this.stamp[i];
    const {priorBias,priorPressure,sent,mailTrust}=this;
    const ax=x[i],ay=y[i],h=this.bins[i],mask=this.mask[h],now=this.time;
    // Most cells are near either zero or one obstacle. Resolve a lone
    // occluder once per observer and keep full segment tests for all peers.
    const single=mask>0&&!(mask&(mask-1))?this.blocks[31-Math.clz32(mask)]:undefined;
    const dx=px-ax,dy=py-ay,d2=dx*dx+dy*dy;
    const sight=this.canSee(i,ax,ay,yaw[i],px,py);
    const fresh=this.ticked[i]<0;
    this.ticked[i]=now;
    // A sighting can be relayed only on a subsequent decision. Compare
    // both sources at the current instant, including transport delay.
    let peer=-1,cred=this.trust[i]*Math.max(0,1-(now-this.stamp[i])/LIFE);
    let weight=0,ux=0,uy=0,cx=0,cy=0,rx=0,ry=0,squeeze=0,lean=0;
    // Filter on contiguous positions before touching per-walker state.
    // Only advance the write cursor on a hit. A reject is overwritten.
    // Each of the nine distinct spans contributes at most its own length.
    let nearCount=0;
    for(let k=0;k<9;k++){
      const cell=h+OFFSETS[k],end=this.starts[cell+1];
      for(let t=this.starts[cell];t<end;t++){
        const tx=this.packedX[t]-ax,ty=this.packedY[t]-ay,r2=tx*tx+ty*ty;
        this.neighbours[nearCount]=this.slots[t];
        nearCount+=+(r2<RANGE*RANGE);
      }
    }
    for(let t=0;t<nearCount;t++){
      const j=this.neighbours[t];
      if(j===i)continue;
      const tx=x[j]-ax,ty=y[j]-ay,r2=tx*tx+ty*ty;
      if(single?blocked(single,ax,ay,tx,ty):mask&&!this.clear(ax,ay,tx,ty,mask))continue;
      const w=1-r2/(RANGE*RANGE);
      weight+=w;
      ux+=w*vx[j];uy+=w*vy[j];
      cx+=w*tx;cy+=w*ty;
      lean+=w*priorBias[j];
      const distance=Math.max(.01,Math.sqrt(r2));
      const closing=(tx*(vx0-vx[j])+ty*(vy0-vy[j]))/distance;
      b.hunt?.peer(i,j,w);
      b.attention?.peer(i,j,w);
      wild?.peer(i,j,tx,ty,distance,w,closing,vx[j]-vx0,vy[j]-vy0);
      const gap=distance-r0-radius[j];
      if(wild?.fever)wild.fever.peer(i,j,gap,closing,radius[j],wild.brace[j]);
      const near=Math.max(0,.44+.34*Math.min(1.2,Math.max(0,closing))-gap);
      const force=(near+.13*w*priorPressure[j])/distance;
      rx-=force*tx;ry-=force*ty;
      squeeze+=near;
      if(!sight&&sent[j]>stamp){
        const c=mailTrust[j]*(1-(now-sent[j])/LIFE)*(.965-.031*r2/9);
        if(c>cred){cred=c;peer=j}
      }
    }
    const mean=1/Math.max(1,weight);
    const dense=this.density[i]=Math.min(1,weight/18);
    const pressure=this.pressure[i]=Math.min(1,squeeze*.61);
    const a=1/Math.max(.65/mean,Math.sqrt(ux*ux+uy*uy));
    const c=1/Math.max(.76/mean,Math.sqrt(cx*cx+cy*cy));
    const barrier=vector(rx*1.8,ry*1.8)*1.8;
    const alignX=this.alignX[i]=ux*a,alignY=this.alignY[i]=uy*a;
    const cohereX=this.cohereX[i]=cx*c,cohereY=this.cohereY[i]=cy*c;
    const avoidX=this.avoidX[i]=rx*barrier,avoidY=this.avoidY[i]=ry*barrier;
    // Short-range steering leaves hard separation to the contact solver.
    const cohesion=.25*(1-dense)*(1-pressure);
    const fx=.32*alignX+cohesion*cohereX+.50*avoidX;
    const fy=.32*alignY+cohesion*cohereY+.50*avoidY;
    const scale=.65/Math.max(.65,Math.sqrt(fx*fx+fy*fy));
    this.socialX[i]=fx*scale;this.socialY[i]=fy*scale;
    const personality=this.personality[i],phi=this.phase[i];
    // A seeded random field biases nearby walkers in similar directions.
    // Slow exchange with peers lets the preference travel across cells.
    const mx=ax/this.step+8,my=ay/this.step+8,ix=Math.floor(mx),iy=Math.floor(my);
    let u=mx-ix,v=my-iy;
    u*=u*(3-2*u);v*=v*(3-2*v);
    const cell=iy*LATTICE+ix;
    const local=noise(this.tendency,cell,u,v);
    const wish=bound(1.46*local+.41*personality+.56*lean*mean);
    const bias=this.bias[i]=fresh?wish:this.bias[i]+.12*(wish-this.bias[i]);
    // An exploratory heading is always available, even before anyone senses
    // the target. Slow turns and a force away from the perimeter keep searches
    // coherent without giving the direction of the player to distant agents.
    const nx=noise(this.driftX,cell,u,v),ny=noise(this.driftY,cell,u,v);
    const angle=.185*now+.36*personality+.48*bias+.28*Math.sin(phi+.54*now);
    const ct=Math.cos(angle),st=Math.sin(angle);
    let sx=ct*nx-st*ny+.72*alignX+.46*avoidX-inward(ax,this.rim);
    let sy=st*nx+ct*ny+.72*alignY+.46*avoidY-inward(ay,this.rim);
    const norm=Math.sqrt(sx*sx+sy*sy);
    if(norm<.001){sx=ct;sy=st}else{sx/=norm;sy/=norm}
    this.searchX[i]=sx;this.searchY[i]=sy;
    if(sight){
      const uncertainty=.026*Math.sqrt(d2);
      const gx=px+uncertainty*Math.sin(phi+now*.83);
      const gy=py+uncertainty*Math.cos(phi*1.49+now*.71);
      const elapsed=now-this.stamp[i];
      let mx=0,my=0;
      if(this.seen[i]&&elapsed>.001&&elapsed<.65){
        const k=Math.min(.8,elapsed*2.3);
        mx=(1-k)*this.trackX[i]+k*(gx-this.goalX[i])/elapsed;
        my=(1-k)*this.trackY[i]+k*(gy-this.goalY[i])/elapsed;
      }
      const clip=4/Math.max(4,Math.sqrt(mx*mx+my*my));
      this.trackX[i]=mx*clip;this.trackY[i]=my*clip;
      this.goalX[i]=gx;this.goalY[i]=gy;
      this.stamp[i]=now;this.trust[i]=1;
    }else if(peer>=0){
      this.stamp[i]=this.sent[peer];
      this.goalX[i]=this.mailX[peer];this.goalY[i]=this.mailY[peer];
      this.trackX[i]=this.mailVX[peer];this.trackY[i]=this.mailVY[peer];
      this.trust[i]=cred/(1-(now-this.stamp[i])/LIFE);
    }
    this.seen[i]=+sight;
    if(now-this.stamp[i]<LIFE){
      const elapsed=this.age[i]=now-this.stamp[i];
      this.confidence[i]=this.trust[i]*(1-elapsed/LIFE);
    }else{
      this.confidence[i]=this.trust[i]=0;
      this.age[i]=99;
      this.trackX[i]=this.trackY[i]=0;
      this.goalX[i]=edge(ax+6*sx,this.limit);this.goalY[i]=edge(ay+6*sy,this.limit);
    }
  }
}
