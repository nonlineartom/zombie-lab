// Secondary solver cycles for the district. Bake to the same coordinates as
// the existing walk. One distance clock controls both poses during a change
// of gait. No frame or wall time from a chase is stored in this bank.
import {Quaternion} from 'three';
import type {Binding,Frame} from './hordeWorld.ts';
import {gait,walkBearing,walkLocal} from './promotionWalk.ts';
import {sprintStrides} from './sprintStrides.ts';

type FramePose=Pick<Frame,'pos'|'rot'>;
type WalkFrame=FramePose&{t:number};
export interface SprintCycle {
  poses:FramePose[];
  cycles:number;
  offset:number;
  speed:number;
  error:number;
  seam:number;
}
export type SprintBank=(SprintCycle|undefined)[];

function check(ok:boolean){
  if(!ok)throw Error('Invalid or incompatible sprint.bin');
}

// Solver output is continuous but the first and last measured pose rarely
// match exactly. Split that residual equally around the seam, tapering to
// zero with zero slope. Leave the middle 60% of the stride untouched.
// Rotate along the short arc, including when the recording flips q to -q.
function closeLoop(poses:FramePose[],end:FramePose){
  const first=poses[0],n=poses.length;
  const a=new Quaternion(),b=new Quaternion(),inv=new Quaternion(),d=new Quaternion();
  for(let j=0,k=0;j<first.pos.length;j+=3,k+=4){
    const dx=end.pos[j]-first.pos[j],dy=end.pos[j+1]-first.pos[j+1],dz=end.pos[j+2]-first.pos[j+2];
    const read=(q:Quaternion,p:FramePose)=>q.set(p.rot[k+1],p.rot[k+2],p.rot[k+3],p.rot[k]).normalize();
    read(a,first);read(b,end);
    b.multiply(a.invert()); // Relative rotation, applied in treadmill coordinates.
    inv.copy(b).invert();
    for(let i=0;i<n;i++){
      const taper=1-5*Math.min(i,n-i)/n;
      if(taper<=0)continue;
      const t=(i<n/2?.5:-.5)*taper*taper,p=poses[i];
      p.pos[j]+=t*dx;p.pos[j+1]+=t*dy;p.pos[j+2]+=t*dz;
      d.identity().slerp(t<0?inv:b,Math.abs(t)).multiply(read(a,p)).normalize();
      p.rot[k]=d.w;p.rot[k+1]=d.x;p.rot[k+2]=d.y;p.rot[k+3]=d.z;
    }
  }
}

// Compare ankle separation along the direction of travel and the two ankle
// heights. Never assume a sample begins with a particular support foot.
// Some installed walk traces cover two strides in one phase revolution.
function align(walk:Float64Array,run:Float64Array,cycles:number){
  const n=run.length/3,m=walk.length/3;
  let best=Infinity,offset=0;
  for(let k=0;k<4*n;k++){
    let error=0;
    for(let i=0;i<m;i++){
      const rel=i*cycles*n/m+k*.25,j=Math.floor(rel),u=rel-j;
      const a=3*(j%n),b=3*((j+1)%n);
      for(let q=0;q<3;q++){
        const diff=walk[3*i+q]-run[a+q]-u*(run[b+q]-run[a+q]);
        error+=diff*diff*(q===0?1:4);
      }
    }
    if(error<best){best=error;offset=k/(4*n)}
  }
  return {offset,error:Math.sqrt(best/m)};
}

// Layout in Float32 values. [91,1,count], then one header per selected rig
// [rig,bodyCount,intervals,dt,dx,dy] + intervals+1 world pos/quat frames.
export function sprintBank(data:Float32Array,bind:Binding,walk:readonly WalkFrame[],
                           distances:readonly number[]=sprintStrides):SprintBank {
  const count=data[2];
  check(data[0]===91&&data[1]===1&&Number.isInteger(count)&&count>=0&&count<=bind.rigs.length);
  const result:SprintBank=new Array(bind.rigs.length);
  const seen=new Set<number>();
  let p=3;
  for(let row=0;row<count;row++){
    const k=data[p++],size=data[p++],n=data[p++],dt=data[p++],dx=data[p++],dy=data[p++];
    check(Number.isInteger(k)&&k>=0&&k<bind.rigs.length&&!seen.has(k));
    const rig=bind.rigs[k],limit=bind.rigs[k+1]?.root??bind.names.length;
    check(size===limit-rig.root&&size>0&&Number.isInteger(n)&&n>=6&&n<=120&&dt>0&&dt<=.12);
    seen.add(k);
    const start=p;p+=7*size*(n+1);
    check(p<=data.length);
    // Omit a stale or untrained clip independently of every other rig.
    if(!distances[k])continue;
    const stride=Math.hypot(dx,dy),cycles=Math.round(distances[k]/stride);
    const l=3*(bind.names.indexOf('l_foot'+rig.suffix)-rig.root);
    const r=3*(bind.names.indexOf('r_foot'+rig.suffix)-rig.root);
    if(!(stride>.3&&Math.abs(stride*cycles-distances[k])<.001&&
        (cycles===1||cycles===2)&&l>0&&r>0&&l<3*size&&r<3*size))continue;
    const loop=gait(rig,limit,bind,walk),m=loop.end-loop.start,root=rig.root*3;
    const speed=stride/(dt*n),pace=loop.distance/(walk[loop.end].t-walk[loop.start].t);
    if(!(speed>pace*1.05&&speed<6))continue;
    const w=new Float64Array(3*m),run=new Float64Array(3*n);
    const bearing=walkBearing(k),a=Math.cos(bearing),b=Math.sin(bearing);
    const base=walk[loop.start].pos;
    let meanX=0,meanY=0;
    for(let i=0;i<m;i++){
      const q=walk[i+loop.start].pos;
      const [x,y]=walkLocal(k,q[root]-base[root]-loop.dx*i/m,q[root+1]-base[root+1]-loop.dy*i/m);
      meanX+=x/m;meanY+=y/m;
      w[i*3]=a*(q[root+l]-q[root+r])-b*(q[root+l+1]-q[root+r+1]);
      w[i*3+1]=q[root+l+2];w[i*3+2]=q[root+r+2];
    }
    const c=dx/stride,s=-dy/stride,yaw=-Math.atan2(dy,dx),u=Math.cos(yaw*.5),v=Math.sin(yaw*.5);
    const poses:FramePose[]=[];
    let seam=0,ok=true,lo=0,hi=0;
    for(let i=0;i<=n;i++){
      const j=start+7*size*i,h=j+3*size;
      const pos=new Float32Array(size*3),rot=new Float32Array(size*4);
      // Remove exactly the distance accumulated by the proxy per cycle.
      // Measured vertical motion, lateral sway and acceleration remain.
      for(let t=0;t<size;t++){
        const g=3*t,d=4*t;
        const x=data[j+g]-data[start]-dx*i/n,y=data[j+g+1]-data[start+1]-dy*i/n;
        pos[g]=c*x-s*y;pos[g+1]=s*x+c*y;pos[g+2]=data[j+g+2];
        const qw=data[h+d],qx=data[h+d+1],qy=data[h+d+2],qz=data[h+d+3];
        rot[d]=u*qw-v*qz;rot[d+1]=u*qx-v*qy;rot[d+2]=u*qy+v*qx;rot[d+3]=u*qz+v*qw;
        if(!(Math.abs(qw*qw+qx*qx+qy*qy+qz*qz-1)<.01&&Math.abs(x)<2.5&&
          Math.abs(y)<2.5&&pos[g+2]>-.2&&pos[g+2]<3.2))ok=false;
      }
      if(i===n){
        for(let j=0;j<pos.length;j++)seam+=(pos[j]-poses[0].pos[j])**2;
        seam=Math.sqrt(seam/size);
        if(Math.hypot(pos[0],pos[1])>.002)ok=false;
        if(ok&&seam<.13)closeLoop(poses,{pos,rot});
        break;
      }
      if(pos[2]<.63*bind.rest.pos[root+2])ok=false;
      poses.push({pos,rot});
    }
    if(!ok||!(seam<.13))continue;
    for(let i=0;i<n;i++){
      const {pos}=poses[i];
      run[3*i]=pos[l]-pos[r];run[3*i+1]=pos[l+2];run[3*i+2]=pos[r+2];
      lo=Math.min(lo,run[3*i]);hi=Math.max(hi,run[3*i]);
      meanX-=pos[0]/n;meanY-=pos[1]/n;
    }
    if(!(lo<-.10&&hi>.10))continue;
    for(const {pos} of poses)for(let t=0;t<size;t++){
      pos[3*t]+=meanX;pos[3*t+1]+=meanY;
    }
    const phase=align(w,run,cycles);
    if(phase.error<.59)result[k]={poses,cycles,speed,seam,...phase};
  }
  check(p===data.length);
  return result;
}

export async function loadSprints(bind:Binding,walk:readonly WalkFrame[]):Promise<SprintBank>{
  if(!bind.waves||!sprintStrides.some(d=>d>0))return [];
  try{
    const file=await fetch('sprint.bin');
    if(file.ok)return sprintBank(new Float32Array(await file.arrayBuffer()),bind,walk);
  }catch{
    // Optional asset. An older offline install still has its walking tables.
  }
  return [];
}
