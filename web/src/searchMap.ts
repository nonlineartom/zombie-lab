import type {SwarmFlock} from './swarmFlock.ts';
import type {Rect} from './crowdFlow.ts';
import type {Actor} from './hordeWorld.ts';

// The centre of this field is the last sighting, including second-hand
// reports. An empty visible lane is evidence against that exit. The grid
// has finer resolution near the sighting to preserve short-term accuracy.
export const offsets=[-5.4,-2.8,-1.24,-.46,0,.46,1.24,2.8,5.4] as const;
export const searchCells=offsets.length**2,searchInputs=12+searchCells;
const clip=(v:number)=>Math.max(-1,Math.min(1,v));

export class SearchMap {
  private readonly blocks:readonly Rect[];
  readonly width:number;
  readonly height:number;
  readonly x=new Float32Array(searchInputs);
  u=0;v=0;
  constructor(blocks:readonly Rect[],width:number,height:number){
    this.blocks=blocks;this.width=width;this.height=height;
  }
  open(px:number,py:number){
    if(Math.abs(px)>this.width-.19||Math.abs(py)>this.height-.19)return false;
    for(const b of this.blocks)if(Math.abs(px-b.x)<b.w*.5+.17&&Math.abs(py-b.y)<b.d*.5+.17)return false;
    return true;
  }
  // No player state, future route, role, terrain label or keypress.
  read(i:number,a:Actor,yaw:number,f:SwarmFlock){
    const gx=f.goalX[i],gy=f.goalY[i],dx=gx-a.x,dy=gy-a.y,r=Math.hypot(dx,dy);
    const u=this.u=r>.001?dx/r:Math.cos(yaw),v=this.v=r>.001?dy/r:Math.sin(yaw);
    const ax=Math.cos(yaw),ay=Math.sin(yaw),x=this.x;
    x[0]=clip(f.age[i]/3-1);x[1]=f.confidence[i];
    x[2]=clip((f.trackX[i]*u+f.trackY[i]*v)/4);
    x[3]=clip((f.trackY[i]*u-f.trackX[i]*v)/4);
    x[4]=clip((a.vx*u+a.vy*v)*.57);
    x[5]=clip((a.vy*u-a.vx*v)*.57);
    x[6]=ax*u+ay*v;x[7]=ay*u-ax*v;
    x[8]=clip(r/8-1);x[9]=f.pressure[i];x[10]=Math.min(1,f.density[i]*5);
    x[11]=Math.min(1,Math.hypot(f.trackX[i],f.trackY[i]));
    let j=12;
    for(const along of offsets)for(const side of offsets){
      const bx=gx+along*u-side*v,by=gy+along*v+side*u;
      x[j++]=!this.open(bx,by)?-1:f.canSee(i,a.x,a.y,yaw,bx,by)?0:1;
    }
    return x;
  }
}
