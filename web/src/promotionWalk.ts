// One phase convention for distant poses and entering physics slots.
import type { Binding, Frame } from './hordeWorld.ts';
import { walkAngles as bearing } from './soleSamples.ts';
type Sample = Pick<Frame, 'pos' | 'rot' | 't'>;
type Rig = Binding['rigs'][number];
type Loop = {start:number; end:number; distance:number; dx:number; dy:number};
// Register the horizontal walk trace to the clearance disk, preserving all
// joint angles and vertical travel. The long stalker trace drifts sideways
// by 43 cm on its third stride. The crawler's trunk stays ahead of its hips.
const sway=[1,1,1,1,1,1,1,1,.51,1,1];
// Register against the swept trunk and arms. A centre biased toward
// the forward head lean also leaves space for the next walker's stride.
const offset=[-.097,-.134,-.14,-.102,-.182,-.142,-.124,-.112,-.203,-.092,.126];
const lateral=[.049,-.048,-.053,.022,-.007,.041,-.012,-.016,-.112,.021,.021];
// -atan2(loop.dy,loop.dx) from the deployed sample-walks bank. A rig that
// naturally walks diagonally would otherwise drag the planted foot sideways.
const cos=bearing.map(Math.cos),sin=bearing.map(Math.sin);
export function walkScale(rig:number){return sway[rig]}
export function walkOffset(rig:number){return offset[rig]}
export function walkBearing(rig:number){return bearing[rig]}
export function walkLocal(rig:number,dx:number,dy:number):[number,number]{
  const c=cos[rig]*sway[rig],s=sin[rig]*sway[rig];
  return [c*dx-s*dy+offset[rig],s*dx+c*dy+lateral[rig]];
}
// Choose a complete stride from the trace by matching joint positions, joint orientations
// and the frames either side of the seam. Restarts, falls and idle segments score poorly.
export function gait(r:Rig, limit:number, bind:Binding, frames:readonly Sample[]):Loop {
  const root=r.root, base=root*3, last=frames.length-1;
  if(last<4) throw Error('Too few frames to sample the crowd');
  const hz=last/(frames[last].t-frames[0].t);
  const difference=(a:Sample,b:Sample)=>{
    const dx=a.pos[base]-b.pos[base],dy=a.pos[base+1]-b.pos[base+1];
    let score=0;
    for(let i=root;i<limit;i++){
      if(i===bind.player)continue;
      const j=i*3,k=i*4;
      const x=a.pos[j]-b.pos[j]-dx, y=a.pos[j+1]-b.pos[j+1]-dy, z=a.pos[j+2]-b.pos[j+2];
      const dot=a.rot[k]*b.rot[k]+a.rot[k+1]*b.rot[k+1]+a.rot[k+2]*b.rot[k+2]+a.rot[k+3]*b.rot[k+3];
      score+=x*x+y*y+z*z+.05*(1-Math.abs(dot));
    }
    return score / (limit-root);
  };
  const crawler=r.id==='legless';
  const floor=crawler?0:bind.rest.pos[base+2]*.7;
  let best=Infinity,loop:Loop|undefined;
  for(let start=1;start<last-2;start++){
    let low=0;
    for(let end=start+1;end<Math.min(last,start+30);end++){
      if(frames[end].pos[base+2]<floor)low++;
      const seconds=(end-start)/hz;
      if(end-start<Math.min(7,last-2)||seconds<.68)continue;
      const a=frames[start],b=frames[end];
      const dx=b.pos[base]-a.pos[base],dy=b.pos[base+1]-a.pos[base+1];
      const cost=difference(a,b)+.35*(difference(frames[start-1],frames[end-1])+difference(frames[start+1],frames[end+1]))
        +100*low+.01*Math.max(0,.7-frames[start].t)+.002*Math.abs(seconds-1.2)
        +Math.max(0,(crawler?.06:.28)-dx/seconds)**2+dy*dy*.014;
      if(cost<best){
        best=cost;
        loop={start,end,dx,dy,distance:Math.max(Math.hypot(dx,dy),crawler?.10:.21)};
      }
    }
  }
  if(!loop)throw Error('No usable walking interval for '+r.id);
  return loop;
}

