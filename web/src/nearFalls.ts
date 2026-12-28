// A falling walker already riding an articulated body takes its vertical
// support from that body's live MuJoCo capsules.
import type {CrowdFlow,NearGround} from './crowdFlow.ts';
import {canStepNear,NEAR_TOP} from './crowdContacts.ts';
import {knockBlend,knockFrame,knockTiming} from './knockPose.ts';
import {groundedHeight} from './groundPose.ts';
import {coreStarts,coreEndpoints,coreRadii} from './contactCoreSamples.ts';

// Maximum height qz + t*dz + sqrt(radius^2 - |q.xy + t*d.xy|^2)
// for a segment against one sphere. Project onto its line, move to the
// stationary point of the upper envelope, then clamp to the segment.
function edge(x:number,y:number,z:number,u:number,v:number,w:number,r2:number){
  const h=u*u+v*v;
  if(h<1e-14){
    const d=r2-x*x-y*y;
    return d<0?0:z+Math.max(0,w)+Math.sqrt(d);
  }
  const a=-(x*u+y*v)/h;
  const d=r2-(x+a*u)**2-(y+a*v)**2;
  if(d<0)return 0;
  const t=Math.max(0,Math.min(1,a+w*Math.sqrt(d/(h*(h+w*w)))));
  const gap=r2-(x+t*u)**2-(y+t*v)**2;
  return gap<0?0:z+t*w+Math.sqrt(gap);
}

// Difference of the two center segments is a parallelogram. Its rounded
// upper surface has four edge extrema and at most one interior maximum.
export function verticalGap(x:number,y:number,z:number,u:number,v:number,w:number,
                            a:number,b:number,c:number,r:number){
  const r2=r*r;
  let top=Math.max(0,edge(x,y,z,u,v,w,r2),edge(x+a,y+b,z+c,u,v,w,r2),
                     edge(x,y,z,a,b,c,r2),edge(x+u,y+v,z+w,a,b,c,r2));
  const nz=u*b-v*a;
  if(Math.abs(nz)>1e-12){
    const nx=v*c-w*b,ny=w*a-u*c,m=Math.sign(nz)*r/Math.sqrt(nx*nx+ny*ny+nz*nz);
    const dx=-m*nx-x,dy=-m*ny-y;
    const t=(dx*b-dy*a)/nz,s=(dy*u-dx*v)/nz;
    if(t>=0&&t<=1&&s>=0&&s<=1)top=Math.max(top,z+w*t+c*s+nz*m);
  }
  return top;
}

function fallClearance(f:CrowdFlow,i:number,ground:NearGround,age:number){
  const p=ground.capsules;
  if(!p)return 0;
  const rig=f.rig[i],yaw=f.knockYaw[i],cos=Math.cos(yaw),sin=Math.sin(yaw);
  const frame=knockFrame(rig,f.knockSide[i],age),a=Math.floor(frame),t=frame-a;
  const offset=coreStarts[rig]+30*a,d=coreEndpoints,radii=coreRadii[rig];
  let high=0;
  for(let j=0;j<5;j++){
    const k=offset+6*j;
    const x=(d[k]*(1-t)+d[k+30]*t)*.0001,y=(d[k+1]*(1-t)+d[k+31]*t)*.0001;
    const z=(d[k+2]*(1-t)+d[k+32]*t)*.0001;
    const u=x-(d[k+3]*(1-t)+d[k+33]*t)*.0001,v=y-(d[k+4]*(1-t)+d[k+34]*t)*.0001;
    const w=z-(d[k+5]*(1-t)+d[k+35]*t)*.0001;
    const ax=f.x[i]+cos*x-sin*y,ay=f.y[i]+sin*x+cos*y,du=cos*u-sin*v,dv=sin*u+cos*v;
    for(let k=0;k<p.length;k+=8){
      const gap=p[k+6]+radii[j]+.004,dx=p[k]-ax,dy=p[k+1]-ay,dz=p[k+2]-z;
      const bx=p[k+3],by=p[k+4],bz=p[k+5];
      if(Math.abs(dx)>gap+Math.abs(du)+Math.abs(bx)||Math.abs(dy)>gap+Math.abs(dv)+Math.abs(by)||
         dz+Math.max(0,w)+Math.max(0,bz)+gap<=high)continue;
      high=Math.max(high,verticalGap(dx,dy,dz,du,dv,w,bx,by,bz,gap));
    }
  }
  return high;
}

type Surface={index:number;ground:NearGround;height:number};
type Fall={surfaces:Surface[];hip:number;sole:number;previous:number;previousTop:number};

export class NearFalls extends Map<number,Fall>{
  // Capture only existing material under a walker on the exact transition
  // to a fall. A foot may span two bodies while stepNear reports just one.
  start(f:CrowdFlow,i:number){
    if(f.knockdown[i]!==0)return;
    let fall:Fall|undefined;
    for(let j=0;j<f.nearBodies.length;j++){
      const b=f.nearBodies[j],g=b.ground,r=f.radius[i];
      if(!g?.capsules||!g.height||!canStepNear(f,i,g))continue;
      if((b.x-f.x[i])**2+(b.y-f.y[i])**2>=(r+(b.radius??.32))**2)continue;
      if(!g.height(f.x[i],f.y[i],1,0,r*.78,r*.78,.01))continue;
      fall??={surfaces:[],hip:f.steps.stepHip[i],sole:Math.max(f.steps.stepLeft[i],f.steps.stepRight[i]),previous:f.z[i],previousTop:f.floorHeight[i]};
      fall.surfaces.push({index:j,ground:g,height:0});
    }
    if(fall)this.set(i,fall);
  }

  begin(f:CrowdFlow){
    for(const [i,fall] of this){
      if(f.knockdown[i]<0){this.delete(i);continue}
      fall.previous=f.z[i];
      for(let k=fall.surfaces.length-1;k>=0;k--){
        const s=fall.surfaces[k],b=f.nearBodies[s.index];
        if(b?.ground!==s.ground||!(s.ground.top>0&&s.ground.top<=NEAR_TOP)||
            (b.x-f.x[i])**2+(b.y-f.y[i])**2>(f.radius[i]+(b.radius??.32)+.08)**2)
          fall.surfaces.splice(k,1);
      }
    }
  }

  on(i:number,g:NearGround){
    const fall=this.get(i);
    if(fall)for(const s of fall.surfaces)if(s.ground===g)return true;
    return false;
  }

  update(f:CrowdFlow,dt:number){
    for(const [i,fall] of this){
      const age=f.knockdown[i];
      if(age<0){this.delete(i);f.z[i]=0;continue}
      const rig=f.rig[i],time=knockTiming(rig);
      let height=Math.max(0,fall.previous-dt*2.25,f.supportBase[i]>=0?f.z[i]:0);
      for(const s of fall.surfaces){
        const g=s.ground;
        s.height=fallClearance(f,i,g,age);
        height=Math.max(height,s.height);
        if(age<time.fall&&fall.sole>0&&g.height){
          // Walking IK hands off its hip and sole elevations to the
          // measured fall. Keep foot support until the trunk takes load.
          const foot=g.height(f.x[i],f.y[i],1,0,.17,.11,.015);
          if(!foot)continue;
          const stance=fall.hip+(foot-fall.hip)*knockBlend(rig,age);
          const t=Math.min(1,(time.fall-age)/.20);
          const touchdown=t<1?fallClearance(f,i,g,time.fall):0;
          const load=touchdown+(stance-touchdown)*t*t*(3-2*t);
          height=Math.max(height,load);
          if(t>0&&foot+.01>=load)s.height=Math.max(s.height,load);
        }
      }
      fall.previousTop=f.floorHeight[i];
      f.z[i]=height;
      if(f.floorHeight[i])f.floorHeight[i]=groundedHeight(rig,f.knockSide[i])+f.z[i];
      if(!fall.surfaces.length&&!height)this.delete(i);
    }
  }
}
