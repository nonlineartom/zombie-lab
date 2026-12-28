// Display-only contacts for reduced walkers. The shared motion solver owns
// every root transform, phase and crossing. A close shoe should stay over the
// same patch of ground while its hip is deflected, even during a turn.
import type * as T from 'three';

interface Shell {
  mesh:T.InstancedMesh;
  table:T.DataTexture;
}

// Find the material points that actually meet the floor on each shoe.
// A new low point is allowed to take over as a foot rolls off its heel.
// Evaluate the *same point* on both samples, so rolling is not treated as slip.
export class ShoeTrace {
  private which:Int32Array;
  private points:Float32Array;

  at=0;
  x=0;y=0;h=0;
  private paths:Float32Array[];
  private walk:number;
  private stride:number;
  private boost:number;
  constructor(part:Shell,bones:T.Bone[],paths:Float32Array[],walk:number,stride:number,sprint:number){
    this.walk=walk;this.stride=stride;this.boost=sprint?sprint-stride:0;
    this.paths=paths;
    const frames=paths.length;
    const ids=bones.map(b=>{
      for(let p:T.Object3D|null=b;p;p=p.parent){
        if(p.name==='LeftFoot')return 0;
        if(p.name==='RightFoot')return 1;
      }
      return -1;
    });
    const attr=part.mesh.geometry.attributes,ix=attr.traceIndices,weight=attr.traceWeights;
    const tex=part.table.image.data as Uint16Array,n=ix.count;
    const lo=new Uint16Array(2*frames).fill(65535),source=new Int32Array(2*frames).fill(-1);
    for(let i=0;i<n;i++){
      let leg=-1,w=0;
      for(let j=0;j<4;j++){
        const a=weight.getComponent(i,j);
        if(a>w){w=a;leg=ids[ix.getComponent(i,j)]}
      }
      if(leg<0)continue;
      for(let k=0;k<frames;k++){
        const y=tex[(k*n+i)*4+1],p=k*2+leg;
        if(y<lo[p]){lo[p]=y;source[p]=i}
      }
    }
    const selected=Array.from(new Set(source));
    if(selected.includes(-1))throw Error('Missing foot in reduced mesh');
    const span=3*frames;
    this.which=Int32Array.from(source,v=>selected.indexOf(v)*span);
    const points=this.points=new Float32Array(selected.length*span);
    for(let j=0;j<selected.length;j++)for(let f=0;f<frames;f++){
      const a=(f*n+selected[j])*4,b=j*span+3*f;
      points[b]=(tex[a]-32768)/8192;
      points[b+1]=(32768-tex[a+2])/8192;
      points[b+2]=(tex[a+1]-32768)/8192;
    }
  }
  distance(walk:number,old:number,mix:number){
    let d=walk-old;
    if(d<-.5*this.walk)d+=this.walk;
    return d*(this.stride+mix*this.boost)/this.walk;
  }
  private widthAt(t:number){
    const i=Math.floor(t),a=this.paths[i],b=this.paths[i+1];
    return (1-(t-i))*(a[17]-a[8])+(t-i)*(b[17]-b[8]);
  }
  width(walk:number,run:number,mix:number){
    const a=this.widthAt(walk);
    return mix?a+mix*(this.widthAt(run)-a):a;
  }
  private ahead(leg:number,phase:number){
    const i=Math.floor(phase),a=this.paths[i],b=this.paths[i+1],k=leg*9;
    return (1-(phase-i))*(a[k+6]-a[k])+(phase-i)*(b[k+6]-b[k]);
  }
  swing(leg:number,walk:number,run:number,mix:number){
    const a=this.ahead(leg,walk);
    return mix?a+mix*(this.ahead(leg,run)-a):a;
  }
  private get(p:number,walk:number,run:number,mix:number){
    const a=this.points,i=Math.floor(walk),k=3*i+p;
    const x=a[k]+(walk-i)*(a[k+3]-a[k]);
    if(!mix)return x;
    const j=Math.floor(run),l=3*j+p;
    return x+mix*(a[l]+(run-j)*(a[l+3]-a[l])-x);
  }
  load(p:number,walk:number,run:number,mix:number){
    this.x=this.get(p,walk,run,mix);
    this.y=this.get(p+1,walk,run,mix);
  }
  contact(leg:number,walk:number,run:number,mix:number){
    let best=Infinity,at=0;
    for(let j=0;j<(mix?4:2);j++){
      const k=2*(Math.floor(j<2?walk:run)+(j&1))+leg,p=this.which[k];
      if(j&&p===at)continue;
      const y=this.get(p+2,walk,run,mix);
      if(y<best){best=y;at=p}
    }
    this.at=at;this.h=best;
    this.load(at,walk,run,mix);
  }
}

const clip=(v:number)=>Math.max(0,Math.min(1,v));
class Foot {
  readonly u:Float32Array;
  readonly v:Float32Array;
  readonly lift:Float32Array;
  readonly warpX:Float32Array;
  readonly warpY:Float32Array;
  private state:Uint8Array;
  private leadX:Float32Array;
  private leadY:Float32Array;
  gap=0;dx=0;dy=0;
  constructor(n:number){
    this.u=new Float32Array(n);this.v=new Float32Array(n);this.lift=new Float32Array(n);
    this.warpX=new Float32Array(n);this.warpY=new Float32Array(n);
    this.state=new Uint8Array(n);this.leadX=new Float32Array(n);this.leadY=new Float32Array(n);
  }
  start(i:number){
    this.u[i]=this.v[i]=this.lift[i]=0;
    this.state[i]=+(this.gap<.017);
  }
  // Transform the preceding sole point into the new body frame. This
  // accounts for actual translation, turning and changes of blended pose.
  measure(i:number,leg:number,trace:ShoeTrace,walk:number,run:number,mix:number,
    oldWalk:number,oldRun:number,oldMix:number,tx:number,ty:number,c:number,s:number,wx:number,wy:number){
    trace.contact(leg,walk,run,mix);
    const x=trace.x,y=trace.y;
    this.gap=trace.h;
    trace.load(trace.at,oldWalk,oldRun,oldMix);
    const a=trace.x+this.u[i]+this.warpX[i],b=trace.y+this.v[i]+this.warpY[i];
    const ahead=trace.swing(leg,walk,run,mix);
    this.warpX[i]=Math.min(.49,Math.max(-.49,wx*ahead));
    const side=wy*ahead;
    this.warpY[i]=leg?Math.max(-.21,Math.min(.086,side)):Math.max(-.086,Math.min(.21,side));
    this.dx=tx+c*a-s*b-x-this.warpX[i];this.dy=ty+s*a+c*b-y-this.warpY[i];
  }
  returning(i:number){return this.state[i]>=2}
  grounded(i:number){return this.state[i]===1&&this.gap+this.lift[i]<.019}
  move(i:number,dt:number,leg:number,idle:number,canTransfer:boolean,mix:number){
    const h=this.gap,u=this.u[i],v=this.v[i],dx=this.dx,dy=this.dy;
    let state=this.state[i],a=0,b=0,z=-Math.max(0,h-.002)*idle;
    const up=h+this.lift[i];
    if(state===1&&up>.029&&idle<.5)state=0;
    if(state===1){
      a=dx;b=dy;
      const reach=Math.sqrt(a*a+b*b),inward=leg?b:-b;
      if((reach>.124||inward>.087)&&canTransfer&&up<.020){
        // Once this leg is out of reach, transfer weight and catch the
        // deflection with a short step. The lead is measured, not clocked.
        state=2;
        const x=(u-dx)*.195/dt,y=(v-dy)*.195/dt;
        const scale=.122/Math.max(.122,Math.sqrt(x*x+y*y));
        this.leadX[i]=x*scale;this.leadY[i]=y*scale;
      }else{
        const scale=.164/Math.max(.164,reach);
        a*=scale;b*=scale;
        b=leg?Math.min(.104,b):Math.max(-.104,b);
      }
    }
    if(state===2){
      const free=clip((up-.010)/.016),ax=dx+free*(u-dx),ay=dy+free*(v-dy);
      const x=this.leadX[i]-ax,y=this.leadY[i]-ay,d=Math.sqrt(x*x+y*y);
      const step=Math.min(1,free*dt*1.75/Math.max(.001,d));
      a=ax+step*x;b=ay+step*y;
      z=Math.max(z,Math.min(.062,.50*d)-h);
      if(step===1||d<.023)state=3;
    }else if(state===3){
      a=dx;b=dy;
      if(up<.019||h+z>.019)state=+(up<.019);
    }else if(!state){
      // An airborne shoe can return to its measured path. At standstill
      // settle a stranded swing leg, without playing an idle clip.
      const d=Math.sqrt(u*u+v*v),keep=Math.max(0,1-1.3*dt/Math.max(.001,d));
      a=u*keep;b=v*keep;
      if(up<.017)state=1;
    }
    const reach=Math.sqrt(a*a+b*b),scale=.174/Math.max(.174,reach);
    a*=scale;b*=scale;
    b=leg?Math.min(.105,b):Math.max(-.105,b);
    const prev=this.lift[i],limit=dt*1.05;
    this.lift[i]=state===1&&idle===1?Math.min(.014-h,prev+Math.max(-limit,Math.min(limit,z-prev))):
      prev+Math.max(-limit,Math.min(limit,z-prev));
    // Limit real-world shoe velocity during a violent direction change.
    // Swing can travel quickly, while roll-off begins at contact speed.
    const speed=1.2+clip((h+this.lift[i]-.009)/.032)*(3.2+1.2*mix);
    const ex=a-dx,ey=b-dy,travel=Math.sqrt(ex*ex+ey*ey);
    if(travel>speed*dt){
      const k=speed*dt/travel;
      a=dx+k*ex;b=dy+k*ey;
      const size=.206/Math.max(.206,Math.sqrt(a*a+b*b));
      a*=size;b*=size;
    }
    this.u[i]=a;this.v[i]=b;this.state[i]=state;
  }
}

export class GroundStride {
  private time:Float64Array;
  private x:Float32Array;private y:Float32Array;
  private c:Float32Array;private s:Float32Array;
  private walk:Float32Array;private run:Float32Array;private mix:Float32Array;
  private stopped:Float32Array;private brace:Float32Array;
  private wx:Float32Array;private wy:Float32Array;
  private l:Foot;private r:Foot;
  left=0;right=0;lx=0;ly=0;rx=0;ry=0;
  constructor(n:number){
    const a=()=>new Float32Array(n);
    this.time=new Float64Array(n).fill(NaN);
    this.x=a();this.y=a();this.c=a();this.s=a();
    this.walk=a();this.run=a();this.mix=a();this.stopped=a();this.brace=a();this.wx=a();this.wy=a();
    this.l=new Foot(n);this.r=new Foot(n);
  }
  reset(){this.time.fill(NaN)}
  release(i:number){this.time[i]=NaN}
  sample(i:number,now:number,trace:ShoeTrace,x:number,y:number,yaw:number,walk:number,run:number,mix:number,weight:number){
    const dt=now-this.time[i],l=this.l,r=this.r;
    if(dt!==0){
      const c=Math.cos(yaw),s=Math.sin(yaw),dx=this.x[i]-x,dy=this.y[i]-y;
      const tx=c*dx+s*dy,ty=c*dy-s*dx,rc=c*this.c[i]+s*this.s[i],rs=c*this.s[i]-s*this.c[i];
      const reset=!(dt>0&&dt<.16&&dx*dx+dy*dy<.16&&rc>.66);
      let gain=0;
      if(reset){
        this.wx[i]=this.wy[i]=0;
        this.walk[i]=walk;this.run[i]=run;this.mix[i]=mix;
      }else{
        // Redirect the measured fore-aft stride along actual travel. A
        // backstep reverses leg reach without turning the torso around.
        const d=Math.sqrt(tx*tx+ty*ty),speed=d/dt;
        const forward=-tx/Math.max(.00001,d),side=-ty/Math.max(.00001,d);
        gain=clip((speed-.1)/.46)*clip((1-forward)/.14);
        const scale=d/Math.max(.00001,d,trace.distance(walk,this.walk[i],mix));
        const alpha=Math.min(1,dt*10);
        this.wx[i]+=alpha*(gain*(forward*scale-1)-this.wx[i]);
        this.wy[i]+=alpha*(gain*side*scale-this.wy[i]);
      }
      l.measure(i,0,trace,walk,run,mix,this.walk[i],this.run[i],this.mix[i],tx,ty,rc,rs,this.wx[i],this.wy[i]);
      r.measure(i,1,trace,walk,run,mix,this.walk[i],this.run[i],this.mix[i],tx,ty,rc,rs,this.wx[i],this.wy[i]);
      if(reset){
        this.stopped[i]=this.brace[i]=0;l.start(i);r.start(i);
      }else{
        const slow=dx*dx+dy*dy<.0121*dt*dt&&Math.abs(rs)<.55*dt;
        const pause=this.stopped[i]=Math.min(.42,Math.max(0,this.stopped[i]+(slow?dt:-2.2*dt)));
        // A side/backward shove or sharp pivot can otherwise leave a shoe
        // hanging throughout a very slow forward swing. Get weight onto it
        // before the loaded leg runs out of reach.
        const push=(Math.max(0,tx)+Math.abs(ty)+.16*Math.abs(rs))/dt;
        const brace=this.brace[i]=Math.max(this.brace[i]-dt*3,clip((push-.08)/.16));
        const idle=Math.max(brace*(1-clip((gain-.55)/.45)),clip((pause-.10)/.32));
        if(l.dx*l.dx+l.dy*l.dy>=r.dx*r.dx+r.dy*r.dy){
          l.move(i,dt,0,r.returning(i)?1:idle,r.grounded(i),mix);
          r.move(i,dt,1,l.returning(i)?1:idle,l.grounded(i),mix);
        }else{
          r.move(i,dt,1,l.returning(i)?1:idle,l.grounded(i),mix);
          l.move(i,dt,0,r.returning(i)?1:idle,r.grounded(i),mix);
        }
      }
      // Keep both ankles on their own side of a lateral catch. Move the
      // less loaded shoe first, before solving the actual knee positions.
      const missing=.099-trace.width(walk,run,mix)-l.v[i]-l.warpY[i]+r.v[i]+r.warpY[i];
      if(missing>0){
        const share=clip(.5+18*(l.gap+l.lift[i]-r.gap-r.lift[i]));
        l.v[i]+=share*missing;r.v[i]-=(1-share)*missing;
      }
      this.time[i]=now;this.x[i]=x;this.y[i]=y;this.c[i]=c;this.s[i]=s;
      this.walk[i]=walk;this.run[i]=run;this.mix[i]=mix;
    }
    this.left=weight*l.lift[i];this.right=weight*r.lift[i];
    this.lx=weight*(l.u[i]+l.warpX[i]);this.ly=weight*(l.v[i]+l.warpY[i]);
    this.rx=weight*(r.u[i]+r.warpX[i]);this.ry=weight*(r.v[i]+r.warpY[i]);
    return Math.max(Math.abs(this.left),Math.abs(this.right),Math.abs(this.lx),Math.abs(this.ly),
      Math.abs(this.rx),Math.abs(this.ry))>.001;
  }
}

