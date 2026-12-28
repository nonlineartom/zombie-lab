// Reproduce the collision capsules on the rendered pose. Useful both for
// measuring crowd overlap independently and for fitting a coarse tread.
import {resources} from '../training/evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {knockBank,knockLength,knockSides} from '../src/knockPose.ts';
import {gait,walkBearing,walkLocal} from '../src/promotionWalk.ts';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function floats(name){
  const buf=await readFile(new URL(name,import.meta.url));
  return new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
}
function rot(q,j,x,y,z){
  const w=q[j],a=q[j+1],b=q[j+2],c=q[j+3];
  const u=2*(b*z-c*y),v=2*(c*x-a*z),t=2*(a*y-b*x);
  return [x+w*u+b*t-c*v,y+w*v+c*u-a*t,z+w*t+a*v-b*u];
}
export async function crowdGeometry(legacy=false){
  const [assets,raw,down]=await Promise.all([resources(),floats('../public/crowd-walk.bin'),floats('../public/crowd-knock.bin')]);
  const h=new Horde(...assets,7),bind=h.binding(),m=h.pack.model;
  const bank=knockBank(down),[version,n,count,dt]=raw;
  assert.equal(version,1);assert.equal(n,bind.names.length);
  const frames=Array.from({length:count},(_,i)=>({t:i*dt,
    pos:raw.subarray(4+i*7*n,4+i*7*n+n*3),rot:raw.subarray(4+i*7*n+n*3,4+(i+1)*7*n)}));
  try{
    return bind.rigs.map((r,k)=>{
      const end=bind.rigs[k+1]?.root??n,loop=gait(r,end,bind,frames),base=r.root*3;
      const parts=[];
      for(let g=0;g<m.ngeom;g++){
        const b=m.geom_bodyid[g];
        if(b<r.root||b>=end||(!m.geom_contype[g]&&!m.geom_conaffinity[g]))continue;
        assert.ok([2,3].includes(m.geom_type[g]),'Only spheres and capsules are supported');
        const axis=rot(m.geom_quat,4*g,0,0,m.geom_type[g]===3?m.geom_size[g*3+1]:0);
        const points=[1,-1].map(s=>axis.map((t,l)=>m.geom_pos[3*g+l]+t*s));
        const part=bind.names[b].replace(r.suffix,'');
        const group=/pelvis|head|chest/.test(part)?0:/leg|thigh|shin|foot/.test(part)?1:2;
        parts.push({part,group,points,b:b-r.root,rad:m.geom_size[g*3]});
      }
      const project=(p,q,root=0,bearing=0,x=0,y=0,dx=0,dy=0)=>{
        const out=new Float32Array(parts.length*6),c=Math.cos(bearing),s=Math.sin(bearing);
        let index=0;
        for(const {b,points} of parts)for(const pt of points){
          const j=(root+b)*3,[u,v,w]=rot(q,(root+b)*4,...pt);
          const a=p[j]-x+u,d=p[j+1]-y+v;
          out[index++]=a*c-d*s+dx;out[index++]=a*s+d*c+dy;out[index++]=p[j+2]+w;
        }
        return out;
      };
      const walk=[],knocks=[],first=frames[loop.start].pos;
      for(let i=loop.start;i<loop.end;i++){
        const {pos,rot}=frames[i],t=(i-loop.start)/(loop.end-loop.start);
        const x=pos[base],y=pos[base+1],dx=x-first[base]-t*loop.dx,dy=y-first[base+1]-t*loop.dy;
        walk.push(project(pos,rot,r.root,legacy?0:walkBearing(k),x,y,...(legacy?[dx,dy]:walkLocal(k,dx,dy))));
      }
      walk.push(walk[0]);
      const {poses,n:j}=bank[k];
      if(j)for(let i=0;i<knockLength*knockSides.length;i++){
        const a=i*j*7;
        knocks.push(project(poses.subarray(a,a+j*3),poses.subarray(a+j*3,a+j*7)));
      }
      return {id:r.id,parts,walk,knocks,loop};
    });
  }finally{h.dispose()}
}
