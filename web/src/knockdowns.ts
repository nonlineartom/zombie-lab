// Reduced balance model for the distant controller. Integrate a damped
// horizontal lean from solved closing velocity and persistent compression.
// A loss of balance needs actual contact. There are no timed or random falls.
// The near tier continues to use its own joints, torques and full contacts.
import type { CrowdFlow } from './crowdFlow.ts';
import { knockTiming } from './knockPose.ts';
import { groundedHeight } from './groundPose.ts';

// Approximate lateral stability relative to a standard walker. The prone
// crawler is already supported by the ground. A giant has a much wider base.
const stability=[1.08,1.02,.89,.94,Infinity,.85,.94,1.18,.83,1.27,2.15];

export class Knockdowns {
  private loadX:Float32Array;
  private loadY:Float32Array;
  private residual:Float32Array;
  private rest:Float32Array;
  private impact:Float32Array;
  private clearTime:Float32Array;
  private sway:Float32Array;
  private flow:CrowdFlow;
  down=0; total=0;
  last=-1;
  constructor(flow:CrowdFlow){
    this.flow=flow;
    const f=()=>new Float32Array(flow.count);
    this.loadX=f();this.loadY=f();this.residual=f();
    this.rest=f();this.impact=f();this.sway=f();this.clearTime=f();
    flow.observer=(f,dt)=>this.step(f,dt);
    this.reset();
  }
  reset(){
    const f=this.flow;
    this.total=this.down=0;this.last=-1;
    this.loadX.fill(0);this.loadY.fill(0);this.residual.fill(0);
    this.rest.fill(0);this.impact.fill(0);this.clearTime.fill(0);
    // Deterministic, independent of camera and distance from the player.
    for(let i=0;i<f.count;i++){
      let v=Math.imul((i+1)*7919,0x9e3779b1);
      v=Math.imul(v^(v>>>16),0x45d9f3b);
      this.sway[i]=.78+.44*((v>>>0)/4294967296);
    }
  }
  clear(i:number){
    this.loadX[i]=this.loadY[i]=this.residual[i]=this.impact[i]=this.rest[i]=this.clearTime[i]=0;
  }
  private step(f:CrowdFlow,dt:number) {
    const {compression,impact,normalX,normalY}=f.contacts;
    const {loadX,loadY,residual,rest,sway}=this;
    const decay=Math.exp(-dt*4.1);
    let count=0;
    for(let i=0;i<f.count;i++){
      const k=f.rig[i],base=f.restRadius[i];
      if(k===4)continue;
      const age=f.knockdown[i],squeeze=compression[i],closing=impact[i];
      if(age>=0){
        const timing=knockTiming(k),a=timing.fall,b=a+timing.rest,end=b+timing.rise;
        // Ground friction takes over at impact. Remain down while somebody
        // is stepping across, and check the swept area before standing up.
        let next=age+dt;
        if(f.floorHeight[i]&&f.recovering[i]!==2&&next>=b){
          f.recovering[i]=1;
          this.clearTime[i]=f.occupied[i]?0:this.clearTime[i]+dt;
          if(this.clearTime[i]<.14)next=b-.00001;
          else f.recovering[i]=2;
        }
        if(f.recovering[i]===2&&next>=b+.36*timing.rise&&f.occupiedNear[i])
          next=b+.36*timing.rise-.00001;
        if(next>=a&&next<b+.36*timing.rise){
          // Preserve the height of a loaded second layer while projecting
          // contacts. CrowdRelief refreshes it after solving this update.
          f.floorHeight[i]=groundedHeight(k,f.knockSide[i])+f.z[i];
          f.radius[i]=base;
          f.knockdown[i]=next;f.mobility[i]=0;
          f.pushX[i]=f.pushY[i]=0;
          count++;continue;
        }
        f.floorHeight[i]=f.recovering[i]=0;
        if(next>=end){
          f.knockdown[i]=-1;f.mobility[i]=1;f.radius[i]=base;
          f.pushX[i]=f.pushY[i]=0;this.clear(i);
          // Damped stance after getting up. This cannot trigger a new fall.
          rest[i]=1.25; continue;
        }
        f.knockdown[i]=next;
        // Pressure can fold the outer arm sweep during a fall. Restore
        // it at the normal rate in CrowdRelief, not in a single tick.
        f.mobility[i]=0;
        // Velocity from the original impact decays through the fall. The
        // normal collision pass still owns the resulting displacement.
        const drag=next>=a?0:Math.exp(-dt*5.8);
        f.pushX[i]*=drag;f.pushY[i]*=drag;
        count++;continue;
      }
      if(rest[i]>0){rest[i]=Math.max(0,rest[i]-dt);continue}
      if(!squeeze&&!closing&&!residual[i])continue;
      const strength=stability[k]*sway[i];
      // A sustained shove sums over time. Only the rise of a high-speed
      // impact delivers a short impulse, independent of contact duration.
      const shock=Math.max(0,closing-Math.max(.32,this.impact[i]));
      this.impact[i]=Math.max(closing,this.impact[i]*decay);
      const press=Math.max(0,squeeze-.005);
      const load=(shock*.58+dt*Math.min(3.4,press*73))/strength;
      const x=loadX[i]=loadX[i]*decay+normalX[i]*load;
      const y=loadY[i]=loadY[i]*decay+normalY[i]*load;
      const held=residual[i]=residual[i]*decay+load;
      if(held<.0005){this.clear(i);continue}
      if(held<.56||!load)continue;
      const yaw=f.yaw[i],c=Math.cos(yaw),s=Math.sin(yaw);
      const along=x*c+y*s,across=y*c-x*s;
      // Squeezed on both sides, little space to sidestep. Across the
      // feet the support polygon is narrower than along the stride.
      const lean=Math.hypot(along,across*1.24);
      const risk=.76*lean+.24*held;
      if(risk<.83)continue;
      const norm=Math.hypot(x,y)||1;
      const push=Math.min(1.07,.26+norm*.31);
      f.knockdown[i]=0;f.knockYaw[i]=yaw;f.mobility[i]=0;
      f.knockSide[i]=Math.abs(across)>.70*Math.abs(along)?(across>0?-1:1):along<0?2:0;
      f.pushX[i]=push*x/norm;f.pushY[i]=push*y/norm;
      if(f.nearBodies.length)f.nearFalls.start(f,i);
      this.total++;this.last=i;count++;
    }
    this.down=count;
  }
}
