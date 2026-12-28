// District routing for many simultaneous, locally observed destinations.
// A single visibility graph covers the obstacle corners. Its costs change
// with traffic, never with a hidden target. Each query joins this graph at
// visible corners, so a walker can chase a stale sighting or follow a peer.
import type {Rect} from './crowdFlow.ts';

const SPACING=2.5, W=63, MID=31, AREA=W*W;
const cell=(x:number,y:number)=>(MID+Math.round(y/SPACING))*W+MID+Math.round(x/SPACING);
const clip=(n:number,b:number)=>Math.min(b,Math.max(-b,n));
const length=(x:number,y:number)=>Math.sqrt(x*x+y*y);
const OPEN=.69; // Includes the widest 64.5 cm disk in this district.
const CORNER=OPEN+.17;

export class SwarmRoutes {
  // Results are overwritten on each query, including the zero-distance case.
  dx=0;dy=0;visible=false;density=0;clearance=0;goalX=0;goalY=0;
  private px=0;private py=0;private vx=0;private vy=0;
  private age=Infinity;
  private entry=Infinity;
  private n:number;
  private boxes:Float64Array;
  private cx:Float64Array;
  private cy:Float64Array;
  private links:Float64Array;
  private cost:Float64Array;
  private hop:Int32Array;
  private head=new Float32Array(AREA);
  private heat=new Float32Array(AREA);
  private starts:Int32Array;
  private ends:Int32Array;
  private source:Float64Array;
  private sink:Float64Array;

  private readonly half:number;
  constructor(blocks:readonly Rect[],half=50){
    this.half=half;
    const n=this.n=blocks.length*4;
    const b=this.boxes=new Float64Array(n);
    const x=this.cx=new Float64Array(n),y=this.cy=new Float64Array(n);
    this.links=new Float64Array(n*n);this.cost=new Float64Array(n*n);this.hop=new Int32Array(n*n);
    this.starts=new Int32Array(n);this.ends=new Int32Array(n);
    this.source=new Float64Array(n);this.sink=new Float64Array(n);
    for(let k=0;k<n;k+=4){
      const r=blocks[k>>2];
      b[k]=r.x;b[k+1]=r.y;b[k+2]=r.w/2;b[k+3]=r.d/2;
      for(let j=0;j<4;j++){
        x[k+j]=r.x+(j&1?1:-1)*(r.w/2+CORNER);
        y[k+j]=r.y+(j&2?1:-1)*(r.d/2+CORNER);
      }
    }
    for(let i=0;i<n;i++)for(let j=0;j<i;j++){
      const ok=this.clear(x[i],y[i],x[j],y[j],OPEN);
      this.links[i*n+j]=this.links[j*n+i]=ok?length(x[i]-x[j],y[i]-y[j]):Infinity;
    }
    this.reset();
  }

  reset(){
    this.age=Infinity;this.px=this.py=this.vx=this.vy=0;
    this.heat.fill(0);this.reprice();
    this.dx=this.dy=this.density=this.clearance=this.goalX=this.goalY=0;this.visible=false;
  }

  /** First expanded rectangle crossed by a segment, or -1 if clear.
   * The axis and segment-normal tests include the swept disk clearance. */
  private hit(ax:number,ay:number,bx:number,by:number,pad:number){
    const b=this.boxes,dx=bx-ax,dy=by-ay,mx=ax+dx*.5,my=ay+dy*.5;
    const u=Math.abs(dx),v=Math.abs(dy);
    let first=-1,t=Infinity;
    for(let k=0;k<b.length;k+=4){
      const w=b[k+2]+pad,h=b[k+3]+pad;
      if(Math.abs(mx-b[k])>w+u*.5||Math.abs(my-b[k+1])>h+v*.5)continue;
      const x=b[k]-ax,y=b[k+1]-ay;
      if(Math.abs(x*dy-y*dx)>w*v+h*u)continue;
      const a=Math.max(u?(x*Math.sign(dx)-w)/u:-Infinity,v?(y*Math.sign(dy)-h)/v:-Infinity);
      if(a<t){t=a;first=k}
    }
    this.entry=t;
    return first;
  }

  clear(ax:number,ay:number,bx:number,by:number,radius:number){
    return Math.max(Math.abs(ax),Math.abs(ay),Math.abs(bx),Math.abs(by))<=this.half-radius&&
      this.hit(ax,ay,bx,by,radius)<0;
  }

  // Estimate traversal cost in metres of clear running. The endpoints
  // themselves do not dominate the estimate when a group is tightly packed.
  private price(ax:number,ay:number,bx:number,by:number,d:number){
    const u=(bx-ax)*.25,v=(by-ay)*.25,a=this.heat;
    return d*(1+.27*(a[cell(ax+u,ay+v)]+a[cell(ax+2*u,ay+2*v)]+a[cell(bx-u,by-v)]));
  }

  private reprice(){
    const {n,cost,cx,cy,links,hop}=this;
    for(let i=0;i<n;i++){
      cost[i*n+i]=0;
      for(let j=0;j<i;j++){
        hop[i*n+j]=j;hop[j*n+i]=i;
        const d=links[i*n+j];
        cost[i*n+j]=cost[j*n+i]=d===Infinity?d:this.price(cx[i],cy[i],cx[j],cy[j],d);
      }
    }
    // In the district there are just 32 vertices. Reusing the same tails
    // allows distinct detours without a shortest path search per walker.
    for(let k=0;k<n;k++)for(let i=0;i<n;i++){
      const before=cost[i*n+k];
      if(before===Infinity||k===i)continue;
      for(let j=0;j<n;j++){
        const through=before+cost[k*n+j];
        if(through<cost[i*n+j]){cost[i*n+j]=through;hop[i*n+j]=hop[i*n+k]}
      }
    }
  }

  /** Shared work, independent of individual reactions or identities. */
  update(dt:number,px:number,py:number,x:Float32Array,y:Float32Array,floorHeight:Float32Array){
    const initial=this.age===Infinity;
    if(!initial&&dt>0){
      const u=(px-this.px)/dt,v=(py-this.py)/dt,a=Math.min(1,dt*2.7);
      if(u*u+v*v>49){this.vx=this.vy=0}
      else{this.vx+=a*(u-this.vx);this.vy+=a*(v-this.vy)}
    }
    this.px=px;this.py=py;
    if((this.age+=dt)<.24)return;
    this.age=0;
    const {head,heat}=this;
    head.fill(0);
    for(let i=0;i<x.length;i++)if(floorHeight[i]<=0)head[cell(x[i],y[i])]++;
    // A short spatial and temporal low-pass prevents rapid lane flipping
    // when pairs straddle a bin. A fallen walker is still a possible step.
    for(let k=W+1;k<AREA-W-1;k++){
      const mass=4*head[k]+2*(head[k-1]+head[k+1]+head[k-W]+head[k+W])+
        head[k-1-W]+head[k+1-W]+head[k-1+W]+head[k+1+W];
      const density=Math.min(1,mass/(16*SPACING*SPACING*1.55));
      heat[k]+=((initial?1:.54)*(density-heat[k]));
    }
    this.reprice();
  }

  /** Attach either end at visible corners of the first blocking object.
   * If an adjacent object hides all its corners, widen to the entire graph. */
  private join(ax:number,ay:number,r:number,wall:number,
               idx:Int32Array,cost:Float64Array,all:boolean){
    const {cx,cy}=this;
    let count=0;
    const stop=all?cx.length:wall+4;
    for(let i=all?0:wall;i<stop;i++){
      if(!this.clear(ax,ay,cx[i],cy[i],r))continue;
      const d=length(cx[i]-ax,cy[i]-ay);
      idx[count]=i;
      cost[count++]=this.price(ax,ay,cx[i],cy[i],d);
    }
    return count;
  }

  private via(ax:number,ay:number,bx:number,by:number,r:number,wall:number,all=false):number {
    const {starts,ends,source,sink,n,cost}=this;
    const tail=this.hit(bx,by,ax,ay,r);
    const u=this.join(ax,ay,r,wall,starts,source,all);
    const v=this.join(bx,by,r,tail,ends,sink,all);
    let best=Infinity,point=-1,end=-1;
    for(let i=0;i<u;i++){
      const p=starts[i];
      for(let j=0;j<v;j++){
        const c=source[i]+cost[p*n+ends[j]]+sink[j];
        if(c<best){best=c;point=p;end=ends[j]}
      }
    }
    // Avoid turning back towards a corner already underfoot if its
    // successor can now be reached directly with full clearance.
    if(point>=0&&end!==point&&Math.abs(ax-this.cx[point])+Math.abs(ay-this.cy[point])<.8){
      const next=this.hop[point*n+end];
      if(this.clear(ax,ay,this.cx[next],this.cy[next],r))return next;
    }
    return point===-1&&!all?this.via(ax,ay,bx,by,r,wall,true):point;
  }

  /** flank ∈ [-1,1], lead ∈ [0,1]. For a perceived goal, missing velocity
   * means stationary. The live target has no influence on that query. */
  guide(ax:number,ay:number,radius:number,flank:number,lead:number,
        goalX?:number,goalY?:number,trackX?:number,trackY?:number) {
    const local=goalX!==undefined&&goalY!==undefined;
    const tx=local?goalX:this.px,ty=local?goalY:this.py;
    const gx=tx-ax,gy=ty-ay,d=length(gx,gy);
    const b=this.boxes;
    let room=this.half-Math.max(Math.abs(ax),Math.abs(ay));
    for(let i=0;i<b.length;i+=4){
      const gap=Math.max(Math.abs(ax-b[i])-b[i+2],Math.abs(ay-b[i+1])-b[i+3]);
      room=Math.min(room,gap);
    }
    this.clearance=room;
    this.density=this.heat[cell(ax,ay)]||0;
    // A walker can be pushed up to the actual wall. Shrink the query
    // padding instead of moving that body out of collision resolution.
    const r=Math.max(0,Math.min(radius+.055,room-.00001));
    this.visible=this.clear(ax,ay,tx,ty,r);
    let bx=tx,by=ty;
    if(d>2&&(flank||lead)){
      const u=trackX??(local?0:this.vx),v=trackY??(local?0:this.vy),speed=length(u,v);
      const shell=Math.min(1,(d-2)/13),t=Math.min(7,10/Math.max(.001,speed));
      const motion=Math.min(1,speed*2),ratio=motion/Math.max(.001,speed);
      const lateral=12*shell*clip(flank,1),ahead=shell*Math.max(0,Math.min(1,lead))*t;
      let offX=u*ahead-lateral*(v*ratio+(1-motion)*gy/d);
      let offY=v*ahead+lateral*(u*ratio+(1-motion)*gx/d);
      // Never send a scout to an intercept point behind itself.
      const projection=-(offX*gx+offY*gy);
      if(projection>.6*d*d){const f=.6*d*d/projection;offX*=f;offY*=f}
      // An intercept is only useful where the perceived player could run.
      // Trim at the first wall on that ray, so a projection drifting over
      // a narrow barrier cannot flip the approach between opposite faces.
      if(this.hit(tx,ty,tx+offX,ty+offY,r+.10)>=0){
        const f=Math.max(0,this.entry-.01);
        offX*=f;offY*=f;
      }
      bx+=offX;by+=offY;
    }
    const border=this.half-r-.02;
    bx=clip(bx,border);by=clip(by,border);
    for(let k=0;k<b.length;k+=4){
      const x=bx-b[k],y=by-b[k+1],w=b[k+2]+r+.08,h=b[k+3]+r+.08;
      const ex=w-Math.abs(x),ey=h-Math.abs(y);
      if(ex<=0||ey<=0)continue;
      if(ex<ey)bx+=x<0?-ex:ex;
      else by+=y<0?-ey:ey;
    }
    this.goalX=bx;this.goalY=by;
    const wall=bx===tx&&by===ty&&this.visible?-1:this.hit(ax,ay,bx,by,r);
    if(wall>=0){
      const p=this.via(ax,ay,bx,by,r,wall);
      if(p<0){this.dx=this.dy=0;return}
      bx=this.cx[p];by=this.cy[p];
    }
    const dx=bx-ax,dy=by-ay,m=length(dx,dy);
    if(m<1e-6){this.dx=this.dy=0;return}
    this.dx=dx/m;this.dy=dy/m;
  }
}
