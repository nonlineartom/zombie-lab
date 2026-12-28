// Geometric samples taken from the displayed MuJoCo falls. A settled body
// can flex under the crossing without switching between step and wall on
// each frame. Classify by the mid-rest trunk height. For foot clearance
// below we use the current interpolated pose, including limbs and head.
import {knockTiming,segments} from './knockPose.ts';
import {starts,sizes,torso,tread} from './treadSamples.ts';

const N=segments[1]+1, clamp=(x:number)=>Math.max(0,Math.min(1,x));
const index=(side:number)=>side===-1?1:side===1?2:side===2?3:0;
export function groundedHeight(rig:number,side:number){
  if(rig===4)return 0;
  return .01*torso[(4*(rig>4?rig-1:rig)+index(side))*N+(N>>1)];
}
export class GroundPose {
  x=0;y=0;angle=0;
  private size=0;
  private samples=new Float32Array(4*96);
  set(rig:number,age:number,side:number,yaw:number,x:number,y:number){
    this.x=x;this.y=y;this.angle=yaw;
    const {fall,rest}=knockTiming(rig);
    const frame=clamp((age-fall)/rest)*(N-1),j=Math.min(N-2,Math.floor(frame));
    const u=(frame-j)*.01,v=.01-u,n=this.size=sizes[rig],start=starts[rig]+(index(side)*N+j)*n;
    const c=Math.cos(yaw),s=Math.sin(yaw),out=this.samples;
    for(let i=0;i<n;i+=4){
      const k=i+start,a=v*tread[k]+u*tread[k+n],b=v*tread[k+1]+u*tread[k+n+1];
      out[i]=x+c*a-s*b;out[i+1]=y+s*a+c*b;
      out[i+2]=v*tread[k+2]+u*tread[k+n+2];out[i+3]=.01*tread[k+3];
    }
    return this;
  }
  // The tread is an oblong area from heel to toe. Sample the upper
  // surface under it, with a narrow approach margin for a smooth lift.
  height(x:number,y:number,c:number,s:number,span:number,width:number,margin:number){
    let max=0;
    const a=this.samples;
    for(let k=0;k<this.size;k+=4){
      const px=a[k]-x,py=a[k+1]-y,r=a[k+3];
      const dx=Math.max(0,Math.abs(px*c+py*s)-span);
      const dy=Math.max(0,Math.abs(py*c-px*s)-width);
      const d=dx*dx+dy*dy;
      if(d>=(r+margin)**2)continue;
      // Radius is included at the crown to keep the sole off the skin.
      let z=a[k+2]+r;
      if(d>r*r){
        const t=1-(Math.sqrt(d)-r)/margin;
        z*=t*t*(3-2*t);
      }
      if(z>max)max=z;
    }
    return max;
  }
}
