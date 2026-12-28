// Current foot collision centers in the same frame as the walk renderer.
// Endpoint data are measured once on the deployed gait. Interpolate across
// the seam, including for very short strides, without a per-query allocation.
import { walkBearing, walkLocal } from './promotionWalk.ts';
import { soleSamples, liftLimits } from './soleSamples.ts';

const tables=soleSamples.map((src,rig)=>{
  const n=src.length/8,out=new Float32Array((n+1)*6);
  const c=Math.cos(walkBearing(rig))*.001,s=Math.sin(walkBearing(rig))*.001;
  for(let i=0;i<n;i++){
    const [x,y]=walkLocal(rig,src[i*8]*.001,src[i*8+1]*.001);
    for(let j=0;j<2;j++){
      const a=i*8+2+j*3,b=i*6+j*3;
      out[b]=x+c*src[a]-s*src[a+1];
      out[b+1]=y+s*src[a]+c*src[a+1];
      out[b+2]=.001*src[a+2];
    }
  }
  out.copyWithin(n*6,0,6);
  return out;
});

export function stepLimit(rig:number){return liftLimits[rig]}
export function sole(out:{x:number;y:number;z:number},rig:number,phase:number,side:number){
  const table=tables[rig],n=table.length/6-1;
  if(!n){out.x=out.y=out.z=0;return}
  const p=(phase-Math.floor(phase))*n,k=Math.floor(p),u=p-k,j=6*k+side*3;
  out.x=table[j]+u*(table[j+6]-table[j]);
  out.y=table[j+1]+u*(table[j+7]-table[j+1]);
  out.z=table[j+2]+u*(table[j+8]-table[j+2]);
}
