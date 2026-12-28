// Read-only 200 Hz impact observer. Distinct recipients must have positive
// horizontal impulse in the direction away from the runner. Measure any
// following sideways motion separately, without claiming sole causation.
import type { DoubleBuffer } from '@mujoco/mujoco';
import type { Pack } from './pack.ts';
import type { TeenSurge } from './teenSurge.ts';
type Hit={i:number;t:number;x:number;y:number;z:number;ix:number;iy:number;originX:number;originY:number;part:string;up:boolean;side:number;low:boolean;pushX:number;pushY:number;armY:number;arm:number;skull:number};
const empty=()=>({v:0,peak:0,moved:0,first:0,impulse:0,air:0,longest:0,passed:0,down:false,downAt:0});
export class SurgeMeter {
  private pack:Pack;
  private drive:TeenSurge;
  private owner:Int16Array;
  private limb:string[];
  private foot:Uint8Array;
  private window:number[]=[];
  private stepX=0;
  private flight=0;
  private hits=new Map<number,Hit>();
  private burst:Float64Array;
  private last:Float64Array;
  private px:Float64Array;
  private py:Float64Array;
  private arm:Float64Array;
  private armY:Float64Array;
  private skull:Float64Array;
  private origin:Float64Array;
  private side:Float64Array;
  private progress=empty();
  private start=0;
  constructor(pack:Pack,drive:TeenSurge,roots:Int16Array,names:string[]){
    this.drive=drive;this.pack=pack;
    const {s}=drive;
    this.owner=Int16Array.from({length:pack.model.ngeom},(_,g)=>roots[s.bodyRoot[s.geomBody[g]]]);
    this.limb=Array.from(this.owner,(_,g)=>(names[s.geomBody[g]]??'').replace(/_p[0-9]+$/,''));
    this.foot=Uint8Array.from(this.limb,v=>+v.endsWith('_foot'));
    const row=()=>new Float64Array(pack.sims.length);
    this.burst=row();this.last=row();this.px=row();this.py=row();this.arm=row();this.armY=row();this.skull=row();this.origin=row();this.side=row();
  }
  reset(){
    this.progress=empty();this.window=[];this.flight=0;this.hits.clear();
    this.burst.fill(0);this.last.fill(-1);this.px.fill(0);this.py.fill(0);this.arm.fill(0);this.armY.fill(0);this.skull.fill(0);
    const q=this.pack.data.qpos as Float64Array;
    this.start=this.stepX=q[this.drive.s.rootQ];
    this.pack.sims.forEach((s,i)=>{this.origin[i]=q[s.rootQ];this.side[i]=q[s.rootQ+1]});
  }
  afterStep(f6:DoubleBuffer){
    const {pack,owner,drive:{s,index},progress:a}=this,{sims,data:d,mj,model:m}=pack;
    const q=d.qpos as Float64Array,t=d.time,dt=s.dt,contacts=d.contact;
    const x=q[s.rootQ],y=q[s.rootQ+1];
    let air=true;
    for(let k=0;k<d.ncon;k++){
      const hit=contacts.get(k)!;
      try{
        if(hit.dist>0)continue;
        const i=owner[hit.geom1],j=owner[hit.geom2];
        if(i!==index&&j!==index||i===j)continue;
        const sign=i===index?1:-1,other=sign>0?j:i,limb=sign>0?hit.geom1:hit.geom2;
        if(this.foot[limb])air=false;
        if(other<0)continue;
        mj.mj_contactForce(m,d,k,f6);
        const F=f6.GetView() as Float64Array,R=hit.frame as Float64Array;
        const ix=sign*dt*(R[0]*F[0]+R[3]*F[1]+R[6]*F[2]);
        const iy=sign*dt*(R[1]*F[0]+R[4]*F[1]+R[7]*F[2]);
        const r=sims[other].rootQ,dx=q[r]-x,dy=q[r+1]-y;
        const away=(ix*dx+iy*dy)/Math.max(.04,Math.hypot(dx,dy));
        const h=this.hits.get(other);
        // Sum the actual signed impulses over the approach and the first
        // quarter second after crossing threshold, including recoil and friction.
        if(!h&&t-this.last[other]>.075){
          this.burst[other]=0;this.px[other]=this.py[other]=0;
          this.armY[other]=this.arm[other]=this.skull[other]=0;
        }
        if(!h||t-h.t<=.25){
          this.px[other]+=ix;this.py[other]+=iy;
          if(/arm|hand/.test(this.limb[limb])){
            this.armY[other]+=iy;this.arm[other]+=Math.max(0,away);
          }
          if(this.limb[limb]==='head')this.skull[other]+=Math.max(0,away);
          if(h){
            h.pushX=this.px[other];h.pushY=this.py[other];
            h.armY=this.armY[other];h.arm=this.arm[other];h.skull=this.skull[other];
          }
        }
        if(away<=0)continue;
        this.last[other]=t;this.burst[other]+=away;a.impulse+=away;
        if(this.burst[other]<6||h)continue;
        if(!a.first)a.first=t;
        this.side[other]=q[r+1];
        const [cx,cy,cz]=hit.pos as Float64Array;
        this.hits.set(other,{i:other,t,x:cx,y:cy,z:cz,ix,iy,originX:q[r],originY:q[r+1],part:this.limb[limb],
          pushX:this.px[other],pushY:this.py[other],armY:this.armY[other],arm:this.arm[other],skull:this.skull[other],
          up:!sims[other].crawler&&sims[other].posture().up,side:0,low:false});
      }finally{hit.delete()}
    }
    contacts.delete();
    if(air&&a.v>1.4&&!a.first&&q[s.rootQ+2]>.69*s.standingPelvis){
      a.air+=dt;this.flight+=dt;a.longest=Math.max(a.longest,this.flight);
    }else this.flight=0;
  }
  sample(){
    const {progress:a,drive:{s,index},pack:{data:d,sims}}=this,q=d.qpos as Float64Array;
    const x=q[s.rootQ],t=d.time;
    this.window.push(x-this.stepX);this.stepX=x;
    if(this.window.length>15)this.window.shift();
    a.v=this.window.reduce((u,v)=>u+v,0)/.30;
    a.moved=x-this.start;a.passed=0;
    if(s.posture().low&&!a.down){a.down=true;a.downAt=t}
    if(!a.down)a.peak=Math.max(a.peak,a.v);
    for(const [i,hit] of this.hits){
      const other=sims[i],r=other.rootQ;
      if(t-hit.t<=.85){
        hit.side=Math.max(hit.side,Math.abs(q[r+1]-this.side[i]));
        hit.low ||= hit.up&&other.posture().low;
      }
      if(x>q[r]+.18&&this.origin[i]>this.start&&i!==index)a.passed++;
    }
  }
  stats(){
    const hits=Array.from(this.hits.values(),h=>({...h}));
    return {...this.progress,hits,i:this.drive.index,enabled:this.drive.enabled,blend:this.drive.blend,
      scatter:hits.filter(h=>h.up&&h.side>=.22).length,falls:hits.filter(h=>h.low).length};
  }
}
