import type {Actor, Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {Rect} from './crowdFlow.ts';
import type {PhysicalHunt} from './huntPhysical.ts';

export const approachInputs = 48;
const clamp = (x:number) => Math.max(0,Math.min(1,x));
const signed = (x:number) => Math.max(-1,Math.min(1,x));
const cs = Array.from({length:8},(_,j)=>Math.cos(Math.PI*j/4));
const sn = Array.from({length:8},(_,j)=>Math.sin(Math.PI*j/4));

// A coarse clearance fan in the local forward frame. Same nine obstacles
// as route planning. A probe can see the *map*, never the pilot's heading.
function room(x:number,y:number,blocks:readonly Rect[],width:number,height:number) {
  let r = Math.min(width-Math.abs(x),height-Math.abs(y));
  for(const o of blocks)r=Math.min(r,Math.max(Math.abs(x-o.x)-o.w*.5,Math.abs(y-o.y)-o.d*.5));
  return clamp((r-.25)*1.7);
}

export function visible(z:Actor,b:Actor,blocks:readonly Rect[]){
  const x=b.x-z.x,y=b.y-z.y;
  if(x*x+y*y>=9)return false;
  for(const o of blocks){
    if(Math.abs(z.x+.5*x-o.x)>.5*(o.w+Math.abs(x))||
       Math.abs(z.y+.5*y-o.y)>.5*(o.d+Math.abs(y)))continue;
    if(Math.abs((z.x-o.x)*y-(z.y-o.y)*x)<=.5*(o.w*Math.abs(y)+o.d*Math.abs(x)))return false;
  }
  return true;
}

export class ApproachSensors {
  private readonly peers:Actor[]=[];
  readonly x = new Float32Array(approachInputs);
  ux = 0;
  uy = 0;
  private readonly blocks:readonly Rect[];
  private readonly width:number;
  private readonly height:number;
  constructor(blocks:readonly Rect[],width:number,height:number){
    this.blocks=blocks;this.width=width;this.height=height;
  }
  read(i:number,a:Actor[],s:Sim,t:Traits,p:Motion,mind:PhysicalHunt){
    const z=a[i],f=mind.flock,x=this.x,seen=f.seen[i],mat=s.pelvisR();
    const dx=seen?p.x-z.x:mat[0],dy=seen?p.y-z.y:mat[3],d=Math.max(.01,Math.hypot(dx,dy));
    const u=this.ux=dx/d,v=this.uy=dy/d;
    const V=s.data.qvel as Float64Array,Q=s.data.qpos as Float64Array;
    x[0]=seen;x[1]=seen?signed((d-3)/4):1;
    x[2]=seen?signed((u*p.vx+v*p.vy)*.45):0;
    x[3]=seen?signed((u*p.vy-v*p.vx)*.45):0;
    x[4]=signed((z.vx*u+z.vy*v)*.7);
    x[5]=signed((z.vy*u-z.vx*v)*.7);
    x[6]=mat[0]*u+mat[3]*v;x[7]=mat[3]*u-mat[0]*v;
    x[8]=signed(mat[6]*2);x[9]=signed(mat[7]*2);
    x[10]=signed(5*((Q[s.rootQ+2]-s.groundZ)/s.standingPelvis-1));
    x[11]=signed(4*(s.posture().head/s.standingHead-1));
    x[12]=signed(V[s.rootV+2]);
    x[13]=signed(V[s.rootV+3]*.4);x[14]=signed(V[s.rootV+4]*.4);x[15]=signed(V[s.rootV+5]*.4);
    x[16]=t.values.l_leg;x[17]=t.values.r_leg;x[18]=t.values.speed;
    x[19]=mind.effort[i];x[20]=mind.angle[i];x[21]=f.pressure[i];
    x[22]=f.avoidX[i]*u+f.avoidY[i]*v;x[23]=f.avoidY[i]*u-f.avoidX[i]*v;
    this.peers.length=0;
    if(seen)for(const other of a){
      if(other!==z&&other.up&&visible(z,other,this.blocks))this.peers.push(other);
    }
    for(let j=0;j<8;j++){
      const c=u*cs[j]-v*sn[j],h=v*cs[j]+u*sn[j];
      x[24+j]=room(z.x+.84*c,z.y+.84*h,this.blocks,this.width,this.height);
      if(!seen){x[32+j]=x[40+j]=0;continue}
      const bx=p.x+c*1.26,by=p.y+h*1.26;
      x[32+j]=room(bx,by,this.blocks,this.width,this.height);
      let nearest=4;
      for(const other of this.peers){
        const ox=other.x+.22*other.vx-bx,oy=other.y+.22*other.vy-by;
        nearest=Math.min(nearest,ox*ox+oy*oy);
      }
      x[40+j]=1-.5*Math.sqrt(nearest);
    }
    return x;
  }
}

// The player-motion heads predict residual velocity along and across the
// observed bearing. Outputs are metres of travel, never an absolute goal.
const hidden=40, code=24, results=5;
export const approachSize=(approachInputs+1)*hidden+(hidden+1)*code+(code+1)*results;
export class ApproachNet {
  private readonly w:Float32Array;
  private readonly h=new Float32Array(hidden);
  private readonly c=new Float32Array(code);
  private readonly out=new Float32Array(results);
  constructor(weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==approachSize||!this.w.every(Number.isFinite))throw Error('Invalid approach net');
  }
  private layer(x:Float32Array,y:Float32Array,p:number,linear=false){
    const offset=p+x.length*y.length;
    for(let j=0;j<y.length;j++){
      let v=this.w[offset+j];
      for(let k=0;k<x.length;k++)v+=x[k]*this.w[p++];
      y[j]=linear?v:Math.tanh(v);
    }
    return offset+y.length;
  }
  predict(x:Float32Array){
    let p=this.layer(x,this.h,0);
    p=this.layer(this.h,this.c,p);
    const y=this.out;
    this.layer(this.c,y,p,true);
    y[0]=1/(1+Math.exp(-y[0]));
    for(let k=0;k<4;k++)y[k+1]=(x[2+(k&1)]/.45+y[k+1])*(k<2?.6:1.6);
    return y;
  }
}
