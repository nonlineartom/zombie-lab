// Independent separation bound between each falling core capsule and the
// actual articulated support. Samples on the upper axis are <=3 mm apart.
// Subtract half that spacing to cover the unsampled intervals as well.
import {coreStarts,coreEndpoints,coreRadii} from '../src/contactCoreSamples.ts';
import {knockFrame} from '../src/knockPose.ts';
export function minimumGap(f,i,g){
  const rig=f.rig[i],t=knockFrame(rig,f.knockSide[i],f.knockdown[i]),a=Math.floor(t),q=t-a;
  const c=Math.cos(f.knockYaw[i]),s=Math.sin(f.knockYaw[i]),points=g.capsules;
  let gap=Infinity;
  const read=k=>.0001*((1-q)*coreEndpoints[k]+q*coreEndpoints[k+30]);
  for(let j=0;j<5;j++){
    const k=coreStarts[rig]+30*a+6*j,ax=read(k),ay=read(k+1),az=read(k+2);
    const dx=read(k+3)-ax,dy=read(k+4)-ay,dz=read(k+5)-az;
    const length=Math.hypot(dx,dy,dz),n=Math.max(1,Math.ceil(length/.003));
    for(let h=0;h<points.length;h+=8){
      const u=points[h+3],v=points[h+4],w=points[h+5],l=u*u+v*v+w*w;
      const r=points[h+6]+coreRadii[rig][j]+length/(2*n);
      for(let p=0;p<=n;p++){
        const x=ax+dx*p/n,y=ay+dy*p/n,z=az+dz*p/n;
        const a=f.x[i]+x*c-y*s-points[h],b=f.y[i]+x*s+y*c-points[h+1],d=f.z[i]+z-points[h+2];
        const t=l?Math.max(0,Math.min(1,(a*u+b*v+d*w)/l)):0;
        const m=(a-t*u)**2+(b-t*v)**2+(d-t*w)**2;
        gap=Math.min(gap,Math.sqrt(m)-r);
      }
    }
  }
  return gap;
}
