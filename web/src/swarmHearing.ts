// Listen to footsteps rather than the player. Once every fifth of a second,
// estimate the movement of nearby pursuers. Only real reports can generate
// a source, so listening alone cannot feed an endless chain of new reports.
import type { CrowdFlow } from './crowdFlow.ts';
import type { SwarmFlock } from './swarmFlock.ts';

const cell=5,row=32,count=row*row;
const addr=(x:number,y:number)=>(16+Math.floor(y/cell))*row+16+Math.floor(x/cell);
const array=()=>new Float32Array(count);
export class SwarmHearing {
  private age=0;
  private level=array();
  private sourceX=array();
  private sourceY=array();
  private loudest=new Int32Array(count);
  private amp=array();
  constructor(){this.reset()}
  reset(){
    this.age=0;this.loudest.fill(-1);this.amp.fill(0);
  }
  update(dt:number,flow:CrowdFlow,f:SwarmFlock){
    this.age+=dt;
    if(this.age<.2-1e-8)return;
    this.age-=.2;
    const {level,sourceX,sourceY,loudest,amp}=this;
    level.fill(0);sourceX.fill(0);sourceY.fill(0);amp.fill(0);loudest.fill(-1);
    for(let i=0;i<flow.count;i++){
      const belief=f.confidence[i];
      if(belief<.22||flow.speed[i]<.21||flow.knockdown[i]>=0)continue;
      const x=flow.x[i],y=flow.y[i],j=addr(x,y);
      const power=belief*Math.min(2,flow.speed[i]);
      level[j]+=power;sourceX[j]+=power*x;sourceY[j]+=power*y;
    }
    // A single shuffler is barely audible. A moving pack can attract
    // another group across a short, empty stretch of the yard.
    for(let i=0;i<count;i++){
      const v=level[i];if(v<.25)continue;
      const x=sourceX[i]/=v,y=sourceY[i]/=v;
      const r=Math.min(24,5+7*Math.sqrt(v)),inv=1/(r*r);
      const ix=i%row,iy=(i/row)|0,b=Math.ceil(r/cell);
      for(let my=Math.max(0,iy-b);my<=Math.min(row-1,iy+b);my++){
        const dy=y-(my-15.5)*cell;
        for(let mx=Math.max(0,ix-b);mx<=Math.min(row-1,ix+b);mx++){
          const j=my*row+mx,dx=x-(mx-15.5)*cell;
          const a=(1-(dx*dx+dy*dy)*inv)*Math.min(1,v*.73);
          if(a>amp[j]){amp[j]=a;loudest[j]=i}
        }
      }
    }
  }
  // The only position this returns is a local group of moving walkers.
  // Navigation still has to go around obstacles en route to the source.
  find(x:number,y:number){
    const j=addr(x,y),i=this.loudest[j];
    if(i<0)return 0;
    this.x=this.sourceX[i];this.y=this.sourceY[i];
    const dx=x-this.x,dy=y-this.y;
    // The bin selects a potential source. Enforce the 24 m limit from
    // this listener's actual position, even at the corner of a cell.
    const d2=dx*dx+dy*dy;
    return d2>24*24?0:this.amp[j]*Math.min(1,d2*.11);
  }
  x=0;
  y=0;
}
