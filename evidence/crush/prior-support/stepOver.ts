// Aim the next sole plant over the *actual* body surface. Heights are extra
// metres above each sampled pose, not clocked footsteps. Neither camera LOD
// nor the GPU can affect which walkers lose balance or which foot is loaded.
import type { CrowdFlow, NearGround } from './crowdFlow.ts';
import { SkinTread } from '../../../web/src/skinTread.ts';
import { Shoe } from '../../../web/src/shoe.ts';
import { sole, stepLimit } from '../../../web/src/sole.ts';
import { GroundPose, groundedHeight } from '../../../web/src/groundPose.ts';
import { knockTiming, segments } from '../../../web/src/knockPose.ts';
import { canStep, canStepNear, canStepHeight } from './crowdContacts.ts';

const ROW=46, cell=(x:number,y:number)=>(23+Math.floor(y*.4))*ROW+23+Math.floor(x*.4);
const near=[0,1,-1,ROW,ROW-1,ROW+1,-ROW,1-ROW,-1-ROW];
// Candidate footholds cover the ankle's local reach. They are queried
// only when the current step would exceed the leg's flexion limit.
const footholds=[.062,.111,.149].flatMap(r=>Array.from({length:12},(_,i)=>{
  const a=i*Math.PI/6;return {x:r*Math.cos(a),y:r*Math.sin(a)};
}));
function approach(current:number,goal:number,rise:number,fall:number){
  const next=current+Math.max(-fall,Math.min(rise,goal-current));
  return next>.0001?next:0;
}
class PhysicalTread {
  x=0;y=0;g!:NearGround;
  set(g:NearGround){this.g=g;this.x=(g.ax+g.bx)*.5;this.y=(g.ay+g.by)*.5}
  height(x:number,y:number,c:number,s:number,span:number,width:number,margin:number) {
    const g=this.g;
    if(g.height)return g.height(x,y,c,s,span,width,margin);
    const u=g.bx-g.ax,v=g.by-g.ay;
    const t=Math.max(0,Math.min(1,((x-g.ax)*u+(y-g.ay)*v)/Math.max(.000001,u*u+v*v)));
    const dx=g.ax+u*t-x,dy=g.ay+v*t-y;
    const d=Math.hypot(Math.max(0,Math.abs(dx*c+dy*s)-span),Math.max(0,Math.abs(dy*c-dx*s)-width));
    const a=Math.min(1,Math.max(0,1+(g.r-d)/margin));
    return g.top*a*a*(3-2*a);
  }
}
// A supported sole stays near the same world point while the hip advances.
// Release as the measured gait rolls off the toe or reaches the edge of
// support. Both the next contact query and the skin use this same offset.
class FootPlant {
  x:Float32Array;
  y:Float32Array;
  private atX:Float32Array;
  private atY:Float32Array;
  private loaded:Uint8Array;
  private side:number;
  private point={x:0,y:0,z:0};
  constructor(count:number,side:number){
    this.x=new Float32Array(count);this.y=new Float32Array(count);
    this.atX=new Float32Array(count);this.atY=new Float32Array(count);
    this.loaded=new Uint8Array(count);this.side=side;
  }
  planted(i:number){return this.loaded[i]===1}
  clear(i:number){this.x[i]=this.y[i]=this.loaded[i]=0}
  reset(){this.x.fill(0);this.y.fill(0);this.loaded.fill(0)}
  move(f:CrowdFlow,i:number,c:number,s:number,dt:number){
    const p=this.point;
    sole(p,f.rig[i],f.phase[i],this.side);
    let x=0,y=0;
    if(this.loaded[i]===1){
      const dx=this.atX[i]-f.x[i],dy=this.atY[i]-f.y[i];
      x=c*dx+s*dy-p.x;y=c*dy-s*dx-p.y;
      // No crossing the body's centre line or pulling the ankle out
      // beyond the reach of the leg.
      y=this.side?Math.min(.062,y):Math.max(-.062,y);
      const fade=Math.min(1,Math.max(0,(.048-p.z)/.029));
      // A shoe at full reach rolls off its contact. Replant after
      // the measured swing catches up, avoiding a permanently stuck foot.
      const reach=Math.hypot(x,y);
      if(reach>.148||fade<.4){this.loaded[i]=2;x=y=0}
      else{x*=fade;y*=fade}
    }
    const dx=x-this.x[i],dy=y-this.y[i],d=Math.hypot(dx,dy);
    const reach=dt*(this.loaded[i]===1?1.85:.82);
    const u=d>reach?reach/d:1;
    x=this.x[i]+dx*u;y=this.y[i]+dy*u;
    if(this.loaded[i]===2){
      // Ease off in world space as well as the actor frame. In a shove
      // the root may already be moving in the direction of the replant.
      const ax=this.atX[i]-f.x[i],ay=this.atY[i]-f.y[i];
      const ex=c*ax+s*ay-p.x-x,ey=c*ay-s*ax-p.y-y;
      const limit=dt*(.89+Math.min(.83,Math.max(0,p.z)*17));
      const drag=Math.max(0,1-limit/Math.max(.00001,Math.hypot(ex,ey)));
      x+=drag*ex;y+=drag*ey;
      y=this.side?Math.min(.062,y):Math.max(-.062,y);
      const scale=.152/Math.max(.152,Math.hypot(x,y));
      x*=scale;y*=scale;
    }
    this.x[i]=x;this.y[i]=y;
  }
  commit(f:CrowdFlow,i:number,c:number,s:number,support:number,lift:number){
    if(!lift){this.clear(i);return}
    const p=this.point;
    sole(p,f.rig[i],f.phase[i],this.side);
    const gap=lift+p.z-support;
    const x=p.x+this.x[i],y=p.y+this.y[i];
    this.atX[i]=f.x[i]+c*x-s*y;this.atY[i]=f.y[i]+s*x+c*y;
    if(this.loaded[i]===2&&Math.hypot(this.x[i],this.y[i])>.013)return;
    if(support>.025&&p.z<.031&&gap>-.045&&gap<.047){
      this.loaded[i]=1;
    }else this.loaded[i]=0;
  }
}
export class StepOver {
  stepLeft:Float32Array;
  stepRight:Float32Array;
  stepHip:Float32Array;
  stepLX:Float32Array;
  stepLY:Float32Array;
  stepRX:Float32Array;
  stepRY:Float32Array;
  private leftPlant:FootPlant;
  private rightPlant:FootPlant;
  active=0;
  private current={x:0,y:0,z:0};
  private ahead={x:0,y:0,z:0};
  private pose:SkinTread[]=[];
  private landing:GroundPose[]=[];
  private swept:Float32Array;
  private physical:PhysicalTread[]=[];
  private arriving:Float32Array;
  private head=new Int32Array(ROW*ROW);
  private index:Int32Array;
  private next:Int32Array;
  private candidates:Int32Array;
  private support=0;
  private shoe=new Shoe();

  constructor(count:number){
    this.stepLeft=new Float32Array(count);this.stepRight=new Float32Array(count);this.stepHip=new Float32Array(count);
    this.leftPlant=new FootPlant(count,0);this.rightPlant=new FootPlant(count,1);
    this.stepLX=this.leftPlant.x;this.stepLY=this.leftPlant.y;
    this.stepRX=this.rightPlant.x;this.stepRY=this.rightPlant.y;
    this.candidates=new Int32Array(count);
    this.arriving=new Float32Array(count);this.swept=new Float32Array(count);
    this.index=new Int32Array(count);this.next=new Int32Array(count);
  }
  reset(){
    this.stepLeft.fill(0);this.stepRight.fill(0);this.stepHip.fill(0);this.active=0;
    this.leftPlant.reset();this.rightPlant.reset();
  }
  clear(i:number){
    if(this.stepLeft[i]||this.stepRight[i]||this.stepHip[i])this.active--;
    this.stepLeft[i]=this.stepRight[i]=this.stepHip[i]=0;
    this.leftPlant.clear(i);this.rightPlant.clear(i);
  }

  private surface(n:number,x:number,y:number,margin:number){
    let touch=0,top=0;
    for(let k=0;k<n;k++){
      const h=this.candidates[k],j=this.index[h],b=j<0?this.physical[~j]:this.pose[h];
      const now=this.shoe.height(b,x,y,margin);
      const sweep=j>=0&&this.swept[j]?
        this.shoe.height(this.landing[h],x,y,margin)*this.swept[j]:0;
      const arrival=j<0?0:this.arriving[j];
      if(!arrival)touch=Math.max(touch,now);
      top=Math.max(top,Math.max(now,sweep)*(arrival||1));
    }
    this.support=touch;
    return top;
  }

  update(f:CrowdFlow,dt:number){
    const capacity=f.count+f.nearBodies.length;
    if(this.index.length<capacity){
      this.index=new Int32Array(capacity);this.next=new Int32Array(capacity);
      this.candidates=new Int32Array(capacity);
    }
    const {head,next,index,pose,current:p,ahead:q,stepLeft:L,stepRight:R,stepHip:H}=this;
    head.fill(-1);
    let n=0;
    for(let j=0;j<f.count;j++){
      const height=f.floorHeight[j],age=f.knockdown[j];
      if(height>.48||(!height&&age<0))continue;
      // Anticipate a low landing only when the measured fall is nearly
      // complete. This can start toe clearance but cannot grant passage
      // or pin a foot before the contact solver classifies the support.
      let lead=0;
      if(!height){
        const remaining=knockTiming(f.rig[j]).fall-age;
        if(remaining<=0||remaining>=.133||groundedHeight(f.rig[j],f.knockSide[j])>.48)continue;
        lead=1-remaining/.133;
      }
      this.arriving[j]=lead;
      const x=f.x[j],y=f.y[j],h=cell(x,y);
      (pose[n]??=new SkinTread()).set(f.rig[j],age,f.knockSide[j],f.knockYaw[j],x,y);
      // At impact a fast limb may sweep through pixels unoccupied in both
      // adjacent height maps. The moving capsule endpoints cover that gap.
      const {fall,rest}=knockTiming(f.rig[j]);
      const guard=this.swept[j]=Math.max(0,Math.min(1,2-segments[1]*(age-fall)/rest));
      if(guard)(this.landing[n]??=new GroundPose()).set(f.rig[j],age,f.knockSide[j],f.knockYaw[j],x,y);
      index[n]=j;next[n]=head[h];head[h]=n++;
    }
    for(let j=0;j<f.nearBodies.length;j++){
      const g=f.nearBodies[j].ground;
      if(!g||g.top<=0||g.top>.48)continue;
      const t=this.physical[j]??=new PhysicalTread();
      t.set(g);
      const h=cell(t.x,t.y);
      index[n]=~j;next[n]=head[h];head[h]=n++;
    }
    if(!n&&!this.active)return;
    let active=0;
    for(let i=0;i<f.count;i++){
      const x=f.x[i],y=f.y[i],rig=f.rig[i],phase=f.phase[i],k=cell(x,y);
      let left=0,right=0,leftNow=0,rightNow=0,c=0,s=0,ready=false;
      if(L[i]||R[i]){
        c=Math.cos(f.yaw[i]);s=Math.sin(f.yaw[i]);ready=true;
        if(L[i])this.leftPlant.move(f,i,c,s,dt);
        if(R[i])this.rightPlant.move(f,i,c,s,dt);
      }
      if(n&&f.knockdown[i]<0&&rig!==4){
        let around=0;
        for(let a=0;a<near.length;a++)for(let h=head[k+near[a]];h>=0;h=next[h]){
          const j=index[h],b=j<0?this.physical[~j]:pose[h],dx=b.x-x,dy=b.y-y;
          if(dx*dx+dy*dy>4.7)continue;
          const approach=j<0?0:this.arriving[j];
          if(!(j<0?canStepNear(f,i,this.physical[~j].g):
            approach?canStepHeight(f,i,groundedHeight(f.rig[j],f.knockSide[j])):canStep(f,i,j)))continue;
          this.candidates[around++]=h;
        }
        if(around){
          if(!ready){c=Math.cos(f.yaw[i]);s=Math.sin(f.yaw[i])}
          const v=Math.min(1.5,f.speed[i]),stride=Math.max(.12,f.stride[rig]);
          const lead=.143*Math.min(1,v*6),sx=x+lead*f.vx[i],sy=y+lead*f.vy[i];
          for(let leg=0;leg<2;leg++){
            sole(p,rig,phase,leg);sole(q,rig,phase+v*lead/stride,leg);
            // Sample the projected heel, midfoot and toe at their actual
            // pitch. A raised toe can clear an edge while the heel lands.
            const plant=leg?this.rightPlant:this.leftPlant;
            const ox=plant.x[i],oy=plant.y[i];
            this.shoe.set(rig,phase+v*lead/stride,leg,c,s,q.z);
            const soon=this.surface(around,sx,sy,.038);
            this.shoe.set(rig,phase,leg,c,s,p.z);
            let now=this.surface(around,x+c*ox-s*oy,y+s*ox+c*oy,.024);
            // The trunk may be low even while a foot or elbow is high.
            // Look nearby for a reachable ledge, retaining today's foothold
            // if the gain in clearance would not justify the displacement.
            const bound=stepLimit(rig)+.126+p.z;
            if(now>bound){
              let best=now-bound+.12*Math.hypot(ox,oy),bx=ox,by=oy;
              for(const candidate of footholds){
                const u=candidate.x,w=candidate.y;
                if((leg?-w:w)<-.062)continue;
                const cost=.12*Math.hypot(u,w)+.23*Math.hypot(ox-u,oy-w);
                if(cost>=best)continue;
                const height=this.surface(around,x+c*u-s*w,y+s*u+c*w,.024);
                const score=cost+Math.max(0,height-bound);
                if(score<best){best=score;bx=u;by=w}
              }
              const reach=dt*1.6,l=Math.min(1,reach/Math.max(.00001,Math.hypot(bx-ox,by-oy)));
              const u=plant.x[i]=ox+l*(bx-ox),w=plant.y[i]=oy+l*(by-oy);
              now=this.surface(around,x+c*u-s*w,y+s*u+c*w,.024);
            }
            if(leg)rightNow=this.support;
            else leftNow=this.support;
            const stance=plant.planted(i)&&p.z<.021&&q.z<.024;
            const forecast=stance?.24:p.z>.008||q.z>.018?.80:.52;
            const top=Math.max(now,forecast*soon);
            if(top<=.001)continue;
            // Toe clearance during swing. At stance the sole can actually
            // land on the body, and may remain planted if the crowd stalls.
            const toe=stance?0:Math.min(.037,Math.max(0,q.z-p.z)+Math.max(0,p.z)*.57);
            const z=Math.max(0,top-p.z+.003+toe);
            if(!leg)left=Math.max(left,z);
            else right=Math.max(right,z);
          }
        }
      }
      if(!left&&!right&&!L[i]&&!R[i]&&!H[i]){
        this.leftPlant.clear(i);this.rightPlant.clear(i);continue;
      }
      const limit=stepLimit(rig);
      L[i]=approach(L[i],Math.min(limit+.15,left),dt*3.45,dt*2.51);
      R[i]=approach(R[i],Math.min(limit+.15,right),dt*3.45,dt*2.51);
      this.leftPlant.commit(f,i,c,s,leftNow,L[i]);
      this.rightPlant.commit(f,i,c,s,rightNow,R[i]);
      const low=Math.min(L[i],R[i]),high=Math.max(L[i],R[i]);
      const hip=Math.min(Math.max(.85*low,high-limit),.29,.091+low);
      H[i]=approach(H[i],hip,dt*1.69,dt*1.91);
      if(L[i]||R[i]||H[i])active++;
    }
    this.active=active;
  }
}
