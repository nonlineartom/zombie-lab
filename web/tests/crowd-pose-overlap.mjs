// Geometric holdout, independent from the contact solver and its body radii.
// Reconstruct the recorded MuJoCo capsules on the blended rendered motion.
// Count a pair once per sampled frame per category, regardless of how many
// body parts collide. Legs and clothing have separate mesh clearance checks.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {crowdGeometry,floats} from '../scripts/crowd-geometry.mjs';
import {CrowdFlow as Before} from '../../evidence/crush/oldFlow.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {knockFrame,knockBlend} from '../src/knockPose.ts';
import {district} from '../src/district.ts';
const [count=1000,seconds=30,sampleHz=5]=process.argv.slice(2).map(Number);
const ref='../../evidence/travel/actors-holdout.';
const meta=JSON.parse(await readFile(new URL(ref+'json',import.meta.url)));
const track=await floats(ref+'f32');
assert.equal(meta.hz%sampleHz,0);
const n=count-meta.radii.length;
const clamp=t=>t>1?1:t<0?0:t;
// Closest points on finite 3D segments. Degenerate cases include heads
// and hands represented by spheres.
function depth(p,i,q,j){
  const r=p[i+6]+q[j+6],dx=p[i]-q[j],dy=p[i+1]-q[j+1],dz=p[i+2]-q[j+2];
  const ax=p[i+3],ay=p[i+4],az=p[i+5],bx=q[j+3],by=q[j+4],bz=q[j+5];
  if(Math.abs(dz)>r+Math.abs(az)+Math.abs(bz)||Math.abs(dx)>r+Math.abs(ax)+Math.abs(bx)||
     Math.abs(dy)>r+Math.abs(ay)+Math.abs(by))return 0;
  const u=ax*ax+ay*ay+az*az,v=bx*bx+by*by+bz*bz,w=ax*bx+ay*by+az*bz;
  const a=ax*dx+ay*dy+az*dz,b=bx*dx+by*dy+bz*dz;
  const delta=u*v-w*w;
  let s=delta>1e-13?clamp((w*b-v*a)/delta):0;
  let t=v>1e-12?(b+w*s)/v:0;
  if(t<0||t>1||v<=1e-12){
    t=clamp(t);
    if(u>1e-12)s=clamp((t*w-a)/u);
  }
  const d2=(dx+s*ax-t*bx)**2+(dy+s*ay-t*by)**2+(dz+s*az-t*bz)**2;
  return d2<r*r?r-Math.sqrt(d2):0;
}
assert.equal(depth([0,0,0,0,0,0,.125],0,[-1,0,0,3,0,0,.125],0),.25);
assert.equal(depth([0,0,0,1,0,0,.125],0,[.5,-.5,0,0,1,0,.125],0),.25);
assert.equal(depth([0,0,0,0,0,0,.125],0,[.5,-.5,0,0,1,0,.125],0),0);
const strides=6,delta=[0,1,-1,36,-36,35,-35,37,-37];
function pose(f,i,rig,actor){
  const x=f.x[i],y=f.y[i],frame=(rig.walk.length-1)*(f.phase[i]%1),k=Math.floor(frame),u=frame-k;
  const a=rig.walk[k],b=rig.walk[k+1],age=f.knockdown?.[i]??-1;
  let yaw=f.yaw[i],blend=0,lo,hi,t,hip=0;
  if(age>=0){
    const rigId=f.rig[i],p=knockFrame(rigId,f.knockSide[i],age),idx=Math.floor(p);
    blend=knockBlend(rigId,age);lo=rig.knocks[idx];hi=rig.knocks[idx+1];t=p-idx;
    yaw+=Math.atan2(Math.sin(f.knockYaw[i]-yaw),Math.cos(f.knockYaw[i]-yaw))*blend;
  }else hip=f.steps?.stepHip[i]??0;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const dst=actor.buf;
  let j=0,extent=0,core=0;
  for(const pt of rig.parts){
    if(pt.group===1)continue;
    let reach=0;
    for(let m=0;m<6;m+=3){
      const off=pt.index+m;
      let dx=a[off]+u*(b[off]-a[off]),dy=a[off+1]+u*(b[off+1]-a[off+1]);
      let dz=a[off+2]+u*(b[off+2]-a[off+2]);
      if(blend){
        dx+=(lo[off]+(hi[off]-lo[off])*t-dx)*blend;
        dy+=(lo[off+1]+(hi[off+1]-lo[off+1])*t-dy)*blend;
        dz+=(lo[off+2]+(hi[off+2]-lo[off+2])*t-dz)*blend;
      }
      reach=Math.max(reach,dx*dx+dy*dy);
      dst[j+m]=x+c*dx-s*dy;dst[j+m+1]=y+s*dx+c*dy;dst[j+m+2]=(f.z?.[i]??0)+hip+dz;
    }
    extent=Math.max(extent,Math.sqrt(reach)+pt.rad);
    dst[j+3]-=dst[j];dst[j+4]-=dst[j+1];dst[j+5]-=dst[j+2];dst[j+6]=pt.rad;
    j+=7;
    if(!pt.group)core=j;
  }
  actor.extent=extent;actor.end=j;actor.core=core;actor.falling=age>=0;
  assert.ok(extent<1.59,'pose exceeds audit bin span');
}
const result=[];
for(const legacy of [true,false]){
  const rigs=await crowdGeometry(legacy);
  for(const r of rigs)r.parts=r.parts.map((p,i)=>({...p,index:i*strides})).sort((a,b)=>a.group-b.group);
  for(const [seq,seed] of meta.seeds.entries()){
    const near=meta.radii.map(radius=>({x:0,y:0,radius}));
    const f=new (legacy?Before:CrowdFlow)(n,seed,district,true,true);
    const falls=legacy?null:new Knockdowns(f);
    f.stride.set(rigs.map(r=>r.loop.distance));
    const actors=Array.from(f.rig,k=>({buf:new Float64Array(rigs[k].parts.length*7)}));
    const head=new Int32Array(36*36),next=new Int32Array(n);
    const total={core:0,armCore:0,arms:0,coreUpright:0,armUpright:0,coreOver100:0,worst:0};
    const byPair={},byArm={};let samples=0;
    for(let tick=0;tick<seconds*meta.hz;tick++){
      const j=(seq*meta.ticks+tick%meta.ticks)*meta.dim;
      for(let b=0;b<near.length;b++){near[b].x=track[j+2+b*2];near[b].y=track[j+3+b*2]}
      f.step(1/meta.hz,track[j],track[j+1],near);
      if((tick+1)%(meta.hz/sampleHz))continue;
      samples++;head.fill(-1);
      for(let i=0;i<n;i++){
        const a=actors[i],x=f.x[i],y=f.y[i],bin=Math.floor(18+x/3.2)+36*Math.floor(18+y/3.2);
        pose(f,i,rigs[f.rig[i]],a);
        for(const v of delta)for(let other=head[bin+v];other>=0;other=next[other]){
          const b=actors[other];
          if((x-f.x[other])**2+(y-f.y[other])**2>(a.extent+b.extent)**2)continue;
          let core=0,armCore=0,arms=0,arm=0;
          for(let p=0;p<a.end;p+=7)for(let q=0;q<b.end;q+=7){
            const d=depth(a.buf,p,b.buf,q);
            if(!d)continue;
            if(p<a.core&&q<b.core)core=Math.max(core,d);
            else if(p>=a.core&&q>=b.core)arms=Math.max(arms,d);
            else if(d>armCore){armCore=d;arm=p>=a.core?i:other}
          }
          const upright=!(a.falling||b.falling);
          total.worst=Math.max(total.worst,core);
          if(core>.04){
            total.core++;if(upright)total.coreUpright++;
            if(core>.10)total.coreOver100++;
            const types=[f.rig[i],f.rig[other]].sort((a,b)=>a-b).join('/');
            const key=(upright?'':'down ')+types;
            byPair[key]=(byPair[key]??0)+1;
          }
          if(armCore>.04){
            total.armCore++;if(upright)total.armUpright++;
            const id=f.rig[arm];byArm[id]=(byArm[id]??0)+1;
          }
          if(arms>.04)total.arms++;
        }
        next[i]=head[bin];head[bin]=i;
      }
    }
    const top=o=>Object.fromEntries(Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,8));
    const row={legacy,count,seed,seconds,samples,actors:n,falls:falls?.total??0,...total,worst:+total.worst.toFixed(4),top:top(byPair),byArm};
    result.push(row);console.log(JSON.stringify(row));
  }
}
if(count===1000&&seconds>=24){
  const sum=(legacy,key)=>result.filter(r=>r.legacy===legacy).reduce((s,r)=>s+r[key],0);
  assert.ok(sum(false,'core')<sum(true,'core')*.2,'severe core overlap regressed');
  assert.ok(sum(false,'armCore')<sum(true,'armCore')*.6,'arm/core overlap regressed');
}
