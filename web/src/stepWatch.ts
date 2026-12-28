// A read-only spectator. Each selection comes from a reported support
// pair, even with the crowd hidden. The simulation never sees these IDs.
import type { CrowdPose } from './promotion.ts';

export class StepWatch {
  enabled=false;
  isolate=false;
  walker=-1;
  base=-1;
  x=0;y=0;heading=0;
  private since=0;
  private last=0;
  private prior=-1;
  private priorUntil=0;
  private bx=0;
  private by=0;
  drift=0;
  get active(){return this.enabled&&this.walker>=0}
  reset(){
    this.since=this.last=this.priorUntil=this.drift=0;
    this.walker=this.base=this.prior=-1;
  }
  observe(t:number,f:CrowdPose){
    if(!this.enabled)return false;
    const {knockdown:age,stepOver,steps,x,y}=f;
    const old=this.walker,was=this.base;
    if(old>=0){
      const d2=(x[old]-x[was])**2+(y[old]-y[was])**2;
      if(stepOver[old]===was)this.last=t;
      // Hold a shot across heel-off and the following footfall. A stationary
      // ring of people around the player should not monopolise the camera.
      if(t-this.last>.84||age[was]<0||d2>3.7||t-this.since>4.8){
        this.prior=old;this.priorUntil=t+2;
        this.walker=this.base=-1;
      }
    }
    if(this.walker<0&&steps.active){
      let best=0;
      for(let i=0;i<f.count;i++){
        const j=stepOver[i];
        if(j<0||age[j]<0||age[i]>=0||(i===this.prior&&t<this.priorUntil))continue;
        const lift=Math.max(steps.stepLeft[i],steps.stepRight[i]);
        if(lift<.065)continue;
        const dx=x[j]-x[i],dy=y[j]-y[i];
        const forward=dx*Math.cos(f.yaw[i])+dy*Math.sin(f.yaw[i]);
        const score=lift+.16*forward-.14*(dx*dx+dy*dy);
        if(score<=best)continue;
        best=score;this.walker=i;this.base=j;
      }
      if(this.walker>=0){
        this.since=this.last=t;this.drift=0;
        this.bx=x[this.base];this.by=y[this.base];
        this.heading=f.yaw[this.walker];
      }
    }
    if(this.active){
      this.x=.59*x[this.base]+.41*x[this.walker];
      this.y=.59*y[this.base]+.41*y[this.walker];
      this.drift=Math.hypot(x[this.base]-this.bx,y[this.base]-this.by);
    }
    return old!==this.walker||was!==this.base;
  }
}
