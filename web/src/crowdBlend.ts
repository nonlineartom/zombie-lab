// The solver owns all contacts at 30 Hz. At display time only, sample its
// two bracketing states. Adding a view must never advance the simulation.
import { applyPromotionFrame, type CrowdPose, type PromotionFrame } from './promotion.ts';
import { StepOver } from './stepOver.ts';

export interface CrowdSnapshot { handoff?:PromotionFrame }
const tau=Math.PI*2;
function compatible(a:PromotionFrame,b:PromotionFrame){
  if(b.steps!==a.steps+1||a.count!==b.count||a.ids.length!==b.ids.length)return false;
  for(let i=0;i<a.ids.length;i++)if(a.ids[i]!==b.ids[i])return false;
  return true;
}

export class CrowdBlend {
  private ahead:CrowdPose;
  private saved?:PromotionFrame;
  constructor(f:CrowdPose){
    const n=f.count,vec=()=>new Float32Array(n);
    this.ahead={count:n,rig:f.rig,waves:f.waves?{run:vec()}:undefined,x:vec(),y:vec(),yaw:vec(),phase:vec(),z:vec(),
      knockdown:vec(),knockYaw:vec(),knockSide:new Int8Array(n),supportBase:new Int32Array(n),stepOver:new Int32Array(n),steps:new StepOver(n)};
  }
  reset(){this.saved=undefined}
  sample(f:CrowdPose,t:number,a:PromotionFrame,b?:PromotionFrame,queued?:readonly CrowdSnapshot[]){
    // Policy frames arrive at 50 Hz. There can be two occurrences of a
    // 30 Hz state, or a boundary between the last full tick and 't'.
    const clock=t*30;
    let from=a,to=b;
    for(let k=0;;k++){
      if(to&&to!==from){
        if(to.steps===from.steps+1){
          if(!compatible(from,to))break;
          if(clock<to.steps)break;
          from=to;
        }else if(to.steps!==from.steps||to.count!==from.count){to=undefined;break}
      }
      if(!queued||k>=queued.length||k>=3){to=undefined;break}
      to=queued[k].handoff;
    }
    // Re-read the immutable snapshot even if an earlier draw interpolated
    // the same pair. This also handles a pause, a seek or a queue underrun.
    applyPromotionFrame(f,from);
    if(!to||!compatible(from,to)||clock<=from.steps)return from;
    const u=clock-from.steps,g=this.ahead;
    if(this.saved!==to){applyPromotionFrame(g,to);this.saved=to}
    const p=f.steps,q=g.steps,feet=p.active||q.active;
    const run=f.waves?.run,next=g.waves?.run;
    let count=0;
    for(let i=0;i<f.count;i++){
      f.x[i]+=u*(g.x[i]-f.x[i]);f.y[i]+=u*(g.y[i]-f.y[i]);
      const w=g.yaw[i]-f.yaw[i],d=g.phase[i]-f.phase[i];
      f.yaw[i]+=u*(w>Math.PI?w-tau:w< -Math.PI?w+tau:w);
      const phase=f.phase[i]+u*(d>.5?d-1:d<-.5?d+1:d);
      f.phase[i]=phase-Math.floor(phase);
      if(run&&next)run[i]+=u*(next[i]-run[i]);
      if(f.knockdown[i]>=0){
        if(g.knockdown[i]<0)f.knockdown[i]+=u/30;
        else if(f.knockSide[i]===g.knockSide[i])f.knockdown[i]+=u*(g.knockdown[i]-f.knockdown[i]);
        f.z[i]+=u*(g.z[i]-f.z[i]);
      }
      if(feet&&(p.stepLeft[i]||p.stepRight[i]||p.stepHip[i]||q.stepLeft[i]||q.stepRight[i]||q.stepHip[i])){
        p.stepLeft[i]+=u*(q.stepLeft[i]-p.stepLeft[i]);
        p.stepRight[i]+=u*(q.stepRight[i]-p.stepRight[i]);
        p.stepHip[i]+=u*(q.stepHip[i]-p.stepHip[i]);
        p.stepLX[i]+=u*(q.stepLX[i]-p.stepLX[i]);
        p.stepLY[i]+=u*(q.stepLY[i]-p.stepLY[i]);
        p.stepRX[i]+=u*(q.stepRX[i]-p.stepRX[i]);
        p.stepRY[i]+=u*(q.stepRY[i]-p.stepRY[i]);
        count++;
      }
    }
    p.active=count;
    return from;
  }
}
