// Local feedback for a runner entering a group. The same network is
// evaluated on both sides. Its only outputs are muscle targets and how much
// of the existing arm tone to engage. Nothing here moves a body.
import type {Actor} from './hordeWorld.ts';
import type {Sim} from './sim.ts';

export const width=19;
const strength=[1.38,1.13,.94,1.14,.56,.34,.32,.24,.39,.40,.34];
export const size=(strength.length+1)*width;
export const controls=3, regulation=controls*width;
export const steering=width*4;
const clamp=(x:number)=>Math.min(1,Math.max(-1,x));
const unit=(x:number)=>Math.min(1,Math.max(0,x));
const joints=[6,7,8,9,1,0,2,14,16,17,18];
export class TrafficReflex{
  weights:number[];
  private readonly obs=new Float64Array(width);
  private readonly state=[new Float64Array(strength.length+1),new Float64Array(strength.length+1)];
  private memory=0;
  // Learned responses to closing speed and crowding on each side.
  // The turn is a change in walking direction perceived by the runner.
  private caution=0;
  turn=0;
  private readonly forecast=new Float64Array(width);
  // Optional learned effort, shoulder reflex and recovery. These are
  // requests to the original motor policies, never forces on a neighbour.
  private modulation=new Float64Array(controls);
  effort=1;
  recover=0;
  private rest=1;
  constructor(w:number[]){
    if((w.length!==size&&w.length!==size+regulation&&w.length!==size+regulation+steering)||!w.every(Number.isFinite))throw Error('Invalid traffic response');
    this.weights=w;
  }
  reset(s:Sim){
    this.rest=s.slack;this.memory=this.caution=this.turn=0;
    this.effort=1;this.recover=0;this.modulation.fill(0);
    this.state[0].fill(0);this.state[1].fill(0);
  }
  sense(s:Sim,i:number,actors:Actor[],active:boolean){
    const a=actors[i],R=s.pelvisR(),F=R[0],G=R[3];
    const v=s.data.qvel as Float64Array,q=s.data.qpos as Float64Array,S=s.data.sensordata as Float64Array;
    let left=0,right=0,nearest=1.78,side=0,closing=0,high=0;
    if(active)for(let j=0;j<actors.length;j++){
      if(i===j)continue;
      const b=actors[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d>1.78||dx*F+dy*G<-.20)continue;
      const offset=dy*F-dx*G,amount=unit((1.78-d)*.88);
      if(offset>=0)left+=amount;else right+=amount;
      if(d<nearest){
        nearest=d;side=offset;high=+b.up;
        closing=((a.vx-b.vx)*dx+(a.vy-b.vy)*dy)/Math.max(.05,d);
      }
    }
    const regulate=this.weights.length>size;
    const strengthNow=unit((1.78-nearest)*1.3);
    this.memory=Math.max(strengthNow,this.memory*(active?.942:.74));
    const scan=this.weights.length>size+regulation;
    if(scan&&active){
      const t=s.firstTouch;
      const f=this.forecast;
      const slip=a.vy*F-a.vx*G;
      const front=a.vx*F+a.vy*G;
      const lean=R[7];
      const touch=(S[t]+S[t+1])/320;
      this.caution=Math.max(unit(touch),this.memory,this.caution*.987);
      f[0]=this.caution;f[1]=this.memory;f[2]=strengthNow;
      f[3]=clamp(closing*.55);f[4]=clamp(front-1.2);
      f[5]=high;f[6]=unit(left+right);f[7]=clamp(left-right);
      f[8]=clamp(side*1.46);f[9]=clamp(1.45*slip);f[10]=clamp(4*lean);
      f[11]=clamp(4*R[6]);f[12]=clamp(v[s.rootV+3]*.55);f[13]=clamp(v[s.rootV+4]*.55);
      f[14]=clamp((S[t]-S[t+1])/280);f[15]=unit(touch);
      f[16]=clamp(6*(q[s.rootQ+2]-s.standingPelvis+.07));
      f[17]=unit((S[t+2]+S[t+3]+S[t+5]+S[t+6])/440);
      f[18]=clamp(v[s.rootV+2]*1.4);
      let yaw=0;
      for(let j=0;j<width;j++)yaw+=this.weights[size+regulation+3*width+j]*f[j];
      this.turn=Math.fround(this.turn+.21*(this.caution*.62*clamp(yaw)-this.turn));
    }else this.caution=this.turn=0;
    if(regulate&&active){
      // In the runner's frame. Body and foot feedback are available
      // even during the run-up, before the first neighbour is visible.
      const b=this.obs;
      b[0]=1;b[1]=strengthNow;b[2]=clamp(closing*.65);b[3]=high;
      b[4]=clamp((a.vx*F+a.vy*G-1.5)*1.4);b[5]=clamp(R[6]*3.7);
      b[6]=clamp(6*(q[s.rootQ+2]-s.standingPelvis+.055));b[7]=clamp(v[s.rootV+2]*1.35);
      b[8]=clamp(v[s.rootV+4]*.56);b[9]=unit(Math.abs(R[7])*4);
      b[10]=unit(Math.abs(side)*1.36);b[11]=unit((left+right)*.42);b[12]=this.memory;
      b[13]=unit(Math.abs(v[s.rootV+3])*.46);b[14]=unit(Math.abs(a.vy*F-a.vx*G)*1.7);
      const t=s.firstTouch;
      b[15]=unit((S[t]+S[t+1])/280);b[16]=unit((S[t+2]+S[t+3]+S[t+5]+S[t+6])/460);
      b[17]=unit((1-R[8])*5);b[18]=unit(Math.abs(v[s.rootV+5])*.44);
      for(let j=0;j<controls;j++){
        let y=0;
        for(let u=0;u<width;u++)y+=this.weights[size+j*width+u]*b[u];
        if(scan&&this.caution>0){
          let extra=0;
          for(let k=0;k<width;k++)extra+=this.weights[size+regulation+j*width+k]*this.forecast[k];
          y+=this.caution*extra;
        }
        this.modulation[j]+=.36*(unit(y)-this.modulation[j]);
      }
      this.effort=Math.fround(1-this.modulation[0]);
      this.recover=Math.fround(this.modulation[2]);
    }else if(regulate){
      this.modulation.fill(0);this.effort=1;this.recover=0;
    }
    if(this.memory<.0001){s.slack=this.rest;this.state[0].fill(0);this.state[1].fill(0);return}
    const b=this.obs;
    b[0]=1;b[1]=2*strengthNow-1;b[2]=clamp(closing*.6);b[3]=high;
    b[4]=clamp(a.vx*F+a.vy*G-1.2);b[5]=clamp(R[6]*2);
    b[6]=clamp(5*(q[s.rootQ+2]-s.standingPelvis+.09));b[7]=clamp(v[s.rootV+2]);
    b[8]=clamp(v[s.rootV+4]*.34);
    for(let k=0;k<2;k++){
      const sign=k?-1:1,start=s.firstTouch,step=start+2+k*3,other=start+5-k*3;
      b[9]=sign;b[10]=clamp(sign*side*1.36);b[11]=unit(k?right:left);b[12]=unit(k?left:right);
      b[13]=clamp(sign*v[s.rootV+3]*.46);b[14]=clamp(sign*R[7]*3);
      b[15]=clamp(sign*(a.vy*F-a.vx*G)*1.4);
      b[16]=unit(S[start+k]/270);b[17]=unit((S[step]+S[step+1])/460);
      b[18]=unit((S[other]+S[other+1])/460);
      const out=this.state[k];
      for(let j=0;j<out.length;j++){
        let y=0;
        for(let u=0;u<width;u++)y+=this.weights[j*width+u]*b[u];
        out[j]+=.34*(this.memory*(1-this.modulation[1])*Math.tanh(y)-out[j]);
      }
    }
    const last=strength.length;
    // Use the same precision as the other motor outputs. Sending raw
    // double-precision tanh results to the solver diverges across JS engines.
    s.slack=Math.fround(this.rest*(1-unit(.5*this.memory+.25*(this.state[0][last]+this.state[1][last]))));
  }
  act(a:Float32Array){
    if(this.memory<.0001)return a;
    for(let k=0;k<strength.length;k++){
      const j=joints[k],l=this.state[0][k],r=this.state[1][k];
      if(j<=2){
        a[j]=clamp(a[j])+.5*(l+(j===1?r:-r))*strength[k];
      }else{
        const j2=j+(j<=9?4:6);
        a[j]=clamp(a[j])+l*strength[k];a[j2]=clamp(a[j2])+r*strength[k];
      }
    }
    return a;
  }
}
