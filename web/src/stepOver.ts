// Aim the next sole plant over the *actual* body surface. Heights are extra
// metres above each sampled pose, not clocked footsteps. Neither camera LOD
// nor the GPU can affect which walkers lose balance or which foot is loaded.
import type { CrowdFlow, NearGround } from './crowdFlow.ts';
import { SkinTread } from './skinTread.ts';
import { Shoe } from './shoe.ts';
import { sole, stepLimit } from './sole.ts';
import { GroundPose, groundedHeight } from './groundPose.ts';
import { knockTiming, knockSides, segments } from './knockPose.ts';
import { grid, cell as skinCell, skinSamples } from './skinSamples.ts';
import { shoeSamples } from './shoeSamples.ts';
import { soleSamples } from './soleSamples.ts';
import { canStep, canStepNear, canStepHeight, NEAR_TOP } from './crowdContacts.ts';

// The grid is stored as runs of occupied pixels. Bound the union of the
// two frames contributing to each height query. A run crossing a row
// boundary conservatively includes the full width. SkinTread still makes
// every decision about actual height, coverage, contact and load.
function supportBounds(){
  const x0:number[]=[],x1:number[]=[],y0:number[]=[],y1:number[]=[];
  let n=0;
  while(n<skinSamples.length){
    let l=grid,r=0,b=grid,t=0;
    for(;;){
      const i=skinSamples.charCodeAt(n++)*256+skinSamples.charCodeAt(n++);
      if(i===65535)break;
      const size=skinSamples.charCodeAt(n++),j=i+size-1;
      n+=size;
      const u=Math.floor(i/grid),v=Math.floor(j/grid);
      l=Math.min(l,u===v?i%grid:0);r=Math.max(r,u===v?j%grid:grid-1);
      b=Math.min(b,u);t=Math.max(t,v);
    }
    const o=(grid-1)*.5;
    x0.push((l-o)*skinCell);x1.push((r-o)*skinCell);
    y0.push((b-o)*skinCell);y1.push((t-o)*skinCell);
  }
  return x0.map((_,i)=>{
    const j=(i+1)%(segments[1]+1)?i+1:i;
    const l=Math.min(x0[i],x0[j]),r=Math.max(x1[i],x1[j]);
    const b=Math.min(y0[i],y0[j]),t=Math.max(y1[i],y1[j]);
    return {x:(l+r)*.5,y:(b+t)*.5,w:(r-l)*.5,h:(t-b)*.5};
  });
}
const bounds=supportBounds();
// Both sampling tables interpolate linearly between matching phases. By
// convexity, the greatest centre offset plus patch radius occurs at a knot.
// Include every heel, midfoot and toe, plus 2 mm for float conversion.
const shoeBounds=shoeSamples.map((row,rig)=>{
  const n=row.length/34,p={x:0,y:0,z:0};
  let foot=0,hip=0;
  if(!n||soleSamples[rig].length!==n*8)return {foot:Infinity,hip:Infinity};
  for(let k=0;k<n;k++)for(let leg=0;leg<2;leg++){
    sole(p,rig,k/n,leg);
    for(let j=0;j<3;j++){
      const a=(k*2+leg)*17+2+5*j;
      const x=row[a]*.001,y=row[a+1]*.001,r=Math.hypot(row[a+3],row[a+4])*.001;
      hip=Math.max(hip,Math.hypot(x,y)+r);
      foot=Math.max(foot,Math.hypot(x-p.x,y-p.y)+r);
    }
  }
  return {foot:foot+.002,hip:hip+.002};
});
class BoundedTread extends SkinTread{
  private cosine=1;private sine=0;
  private bx=0;private by=0;private w=0;private h=0;
  override set(rig:number,age:number,side:number,yaw:number,x:number,y:number){
    super.set(rig,age,side,yaw,x,y);
    if(rig===4){this.w=this.h=Infinity;return this}
    const {fall,rest}=knockTiming(rig),N=segments[1];
    const frame=Math.min(N-1,Math.floor(Math.max(0,Math.min(1,(age-fall)/rest))*N));
    const i=side===-1?1:side===1?2:side===2?3:0;
    const box=bounds[((rig>4?rig-1:rig)*knockSides.length+i)*(N+1)+frame];
    this.cosine=Math.cos(yaw);this.sine=Math.sin(yaw);
    this.bx=x+this.cosine*box.x-this.sine*box.y;
    this.by=y+this.sine*box.x+this.cosine*box.y;
    this.w=box.w;this.h=box.h;
    return this;
  }
  covers(x:number,y:number,r:number){
    const dx=x-this.bx,dy=y-this.by;
    return Math.abs(dx*this.cosine+dy*this.sine)<=this.w+r&&Math.abs(dy*this.cosine-dx*this.sine)<=this.h+r;
  }
}

const ROW=66, cell=(x:number,y:number)=>(ROW/2+Math.floor(y*.4))*ROW+ROW/2+Math.floor(x*.4);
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
  // Keep the contact solve separate from clearance while rolling off a
  // slipping foot. A display correction must never move a recovery test.
  base:Float32Array;
  extra:Float32Array;
  private slip:Float32Array;
  gap=0;
  transfer=0;
  private atX:Float32Array;
  private atY:Float32Array;
  private loaded:Uint8Array;
  private side:number;
  private point={x:0,y:0,z:0};
  constructor(count:number,side:number){
    this.x=new Float32Array(count);this.y=new Float32Array(count);
    this.base=new Float32Array(count);this.extra=new Float32Array(count);
    this.slip=new Float32Array(count);
    this.atX=new Float32Array(count);this.atY=new Float32Array(count);
    this.loaded=new Uint8Array(count);this.side=side;
  }
  planted(i:number){return this.loaded[i]===1}
  clear(i:number){this.x[i]=this.y[i]=this.loaded[i]=this.base[i]=this.extra[i]=this.slip[i]=0}
  reset(){
    this.x.fill(0);this.y.fill(0);this.loaded.fill(0);
    this.base.fill(0);this.extra.fill(0);this.slip.fill(0);
  }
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
  commit(f:CrowdFlow,i:number,c:number,s:number,support:number,lift:number,dt:number){
    const p=this.point;
    sole(p,f.rig[i],f.phase[i],this.side);
    // Even without extra lift the ordinary walking pose can have the
    // other foot in the air. Measure it before allowing weight transfer.
    const gap=lift+p.z-support;
    this.gap=Math.fround(gap);
    this.transfer=0;
    if(!lift){this.clear(i);return}
    const x=p.x+this.x[i],y=p.y+this.y[i];
    const px=this.atX[i],py=this.atY[i];
    this.atX[i]=f.x[i]+c*x-s*y;this.atY[i]=f.y[i]+s*x+c*y;
    // A shove or turn can move a shoe farther than the ankle can hold.
    // Use measured world slip to unload it, even if stride phase stalled.
    const speed=this.base[i]?Math.fround(Math.hypot(this.atX[i]-px,this.atY[i]-py))/dt:0;
    const slip=this.slip[i]=Math.max(this.slip[i]-dt*7,Math.min(1,Math.max(0,(speed-.12)/.45)));
    if(support>.035)this.transfer=slip;
    if(this.loaded[i]===2&&Math.hypot(this.x[i],this.y[i])>.013)return;
    if(support>.025&&p.z<.031&&gap>-.045&&gap<.047){
      this.loaded[i]=1;
    }else this.loaded[i]=0;
  }
  roll(i:number,lift:number,limit:number,weight:number,dt:number){
    if(!lift)return 0;
    const prev=this.extra[i],old=this.base[i]+prev;
    this.base[i]=lift;
    if(!weight&&!prev)return lift;
    const goal=Math.max(0,weight*.055-Math.max(0,this.gap));
    let toe=prev+Math.max(-dt*.56,Math.min(dt*.66,goal-prev));
    // A rapid rise of the support already clears an edge. Don't add
    // a second vertical impulse or continue lifting on reaching ground.
    toe=Math.min(toe,Math.max(0,old+2.36*dt-lift));
    toe=Math.max(toe,Math.min(prev,old-2.4*dt-lift));
    this.extra[i]=Math.max(0,Math.min(limit-lift,.55*lift,toe));
    return lift+this.extra[i];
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
  private pose:BoundedTread[]=[];
  private shoeX=0;private shoeY=0;private shoeRadius=0;
  private landing:GroundPose[]=[];
  private swept:Float32Array;
  private physical:PhysicalTread[]=[];
  private arriving:Float32Array;
  private head=new Int32Array(ROW*ROW);
  private occupied=new Uint8Array(ROW*ROW);
  private index:Int32Array;
  private next:Int32Array;
  private candidates:Int32Array;
  private support=0;
  private lift?:Float32Array;
  private shoe=new Shoe();
  private supportProbe=new SkinTread();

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
      if(j>=0&&!this.swept[j]&&!this.pose[h].covers(x+this.shoeX,y+this.shoeY,this.shoeRadius+margin))continue;
      let now=this.shoe.height(b,x,y,margin);
      let sweep=j>=0&&this.swept[j]?
        this.shoe.height(this.landing[h],x,y,margin)*this.swept[j]:0;
      if(j>=0&&this.lift?.[j]){
        if(now>0)now+=this.lift[j];
        if(sweep>0)sweep+=this.lift[j];
      }
      const arrival=j<0?0:this.arriving[j];
      if(!arrival)touch=Math.max(touch,now);
      top=Math.max(top,Math.max(now,sweep)*(arrival||1));
    }
    this.support=touch;
    return top;
  }

  // The outermost corner of a shoe can clear an obstacle without the
  // middle of the sole carrying weight. Check the smaller contact patch
  // before unloading its partner. Probe only a foot that is actually slipping.
  private supported(f:CrowdFlow,i:number,leg:number,c:number,s:number){
    const p=this.current,j=f.stepOver[i],plant=leg?this.rightPlant:this.leftPlant;
    sole(p,f.rig[i],f.phase[i],leg);
    const bottom=p.z+(leg?this.stepRight[i]:this.stepLeft[i]);
    if(bottom<.048)return true;
    const g=j>=0?this.supportProbe.set(f.rig[j],f.knockdown[j],f.knockSide[j],f.knockYaw[j],f.x[j],f.y[j]):
      f.nearBodies[f.stepNear[i]]?.ground;
    if(!g?.height)return false;
    const x=p.x+plant.x[i],y=p.y+plant.y[i]+(leg?-.019:.019);
    const high=g.height(f.x[i]+x*c-y*s,f.y[i]+x*s+y*c,c,s,.094,.038,.020);
    return high>0&&bottom-high-(j<0?0:f.z[j])<.044;
  }

  // A rising physical torso can drive a shoe against the end of the
  // leg's reach, even in mid-swing. Treat only actual excess height
  // under that sole as compression. It disappears as soon as it clears.
  private compressed(f:CrowdFlow,i:number,leg:number,c:number,s:number,g:NearGround){
    const p=this.current,plant=leg?this.rightPlant:this.leftPlant;
    const lift=leg?this.stepRight[i]:this.stepLeft[i];
    if(!g.height||lift<stepLimit(f.rig[i])+.12)return 0;
    sole(p,f.rig[i],f.phase[i],leg);
    const x=p.x+plant.x[i],y=p.y+plant.y[i]+(leg?-.019:.019);
    const top=g.height(f.x[i]+x*c-y*s,f.y[i]+x*s+y*c,c,s,.094,.038,.005);
    return Math.max(0,top-p.z-lift);
  }

  // At full hip lift a crowded walker can roll from heel to toe with
  // neither midfoot planted. A torso rising into the visible toe or heel
  // still carries load. Unlike the swing sweep this tests only the current
  // shoe against the actual articulated capsules, with 15 mm compliance.
  private rollingLoad(f:CrowdFlow,i:number,leg:number,c:number,s:number,tread:PhysicalTread){
    const plant=leg?this.rightPlant:this.leftPlant;
    const height=this.shoe.set(f.rig[i],f.phase[i],leg,c,s,0).height(tread,
      f.x[i]+c*plant.x[i]-s*plant.y[i],f.y[i]+s*plant.x[i]+c*plant.y[i],.006);
    if(!height)return 0;
    const gap=(leg?this.stepRight[i]:this.stepLeft[i])-height;
    return Math.max(0,Math.min(.83,(.015-gap)*44));
  }

  // A proxy can step on a real prone torso. Sample the inner patch of
  // each planted sole against that specific body, excluding mere overlap
  // with its clearance disk and shoes still in the air.
  bodyWeight(f:CrowdFlow,i:number) {
    const j=f.stepNear[i];
    if(j<0||f.stepOver[i]>=0||f.knockdown[i]>=0)return 0;
    const c=Math.cos(f.yaw[i]),s=Math.sin(f.yaw[i]);
    const l=this.leftPlant.planted(i)&&this.stepLeft[i]>.045&&this.supported(f,i,0,c,s);
    const r=this.rightPlant.planted(i)&&this.stepRight[i]>.045&&this.supported(f,i,1,c,s);
    const standing=!l&&!r?0:l&&r?1:((l?this.stepRight[i]:this.stepLeft[i])>.045?.77:.56);
    const g=f.nearBodies[j]?.ground;
    if(!g||canStepHeight(f,i,g.top))return standing;
    const crushed=this.compressed(f,i,0,c,s,g)+this.compressed(f,i,1,c,s,g);
    let load=Math.max(standing,Math.min(1,crushed*14));
    const tread=this.physical[j];
    if(load<1&&g.height&&tread?.g===g&&this.stepHip[i]>.22&&Math.min(this.stepLeft[i],this.stepRight[i])>.15){
      const roll=this.rollingLoad(f,i,0,c,s,tread)+this.rollingLoad(f,i,1,c,s,tread);
      load=Math.max(load,Math.min(1,roll));
    }
    return load;
  }

  update(f:CrowdFlow,dt:number){
    this.lift=f.z;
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
      if(!height&&age<0)continue;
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
      (pose[n]??=new BoundedTread()).set(f.rig[j],age,f.knockSide[j],f.knockYaw[j],x,y);
      // At impact a fast limb may sweep through pixels unoccupied in both
      // adjacent height maps. The moving capsule endpoints cover that gap.
      const {fall,rest}=knockTiming(f.rig[j]);
      const guard=this.swept[j]=Math.max(0,Math.min(1,2-segments[1]*(age-fall)/rest));
      if(guard)(this.landing[n]??=new GroundPose()).set(f.rig[j],age,f.knockSide[j],f.knockYaw[j],x,y);
      index[n]=j;next[n]=head[h];head[h]=n++;
    }
    for(let j=0;j<f.nearBodies.length;j++){
      const g=f.nearBodies[j].ground;
      if(!g||g.top<=0||g.top>NEAR_TOP)continue;
      const t=this.physical[j]??=new PhysicalTread();
      t.set(g);
      const h=cell(t.x,t.y);
      index[n]=~j;next[n]=head[h];head[h]=n++;
    }
    if(!n&&!this.active)return;
    // 2.5 m cells are wider than the existing sqrt(4.7) search. Bodies
    // outside the marked neighbourhood still finish any pending releases.
    const occupied=this.occupied;occupied.fill(0);
    for(let h=0;h<head.length;h++){
      if(head[h]<0)continue;
      for(let k=0;k<near.length;k++)occupied[h+near[k]]=1;
    }
    let active=0;
    for(let i=0;i<f.count;i++){
      const x=f.x[i],y=f.y[i],rig=f.rig[i],phase=f.phase[i],k=cell(x,y);
      if(!occupied[k]&&!L[i]&&!R[i]&&!H[i])continue;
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
            approach?canStepHeight(f,i,groundedHeight(f.rig[j],f.knockSide[j])):
              f.edgeStep[i]===j||canStep(f,i,j)))continue;
          if(j>=0&&!this.swept[j]){
            // Cover both projected footsteps, current plant offsets and
            // all fallback footholds (up to .149 m). Sweeps and physical
            // bodies always use the unfiltered geometric query.
            const reach=Math.max(.15,.143*(Math.abs(f.vx[i])+Math.abs(f.vy[i])),
              Math.abs(this.stepLX[i])+Math.abs(this.stepLY[i]),Math.abs(this.stepRX[i])+Math.abs(this.stepRY[i]));
            if(!pose[h].covers(x,y,shoeBounds[rig].hip+reach+.038))continue;
          }
          this.candidates[around++]=h;
        }
        if(!around&&!L[i]&&!R[i]&&!H[i])continue;
        if(around){
          if(!ready){c=Math.cos(f.yaw[i]);s=Math.sin(f.yaw[i])}
          const v=Math.min(1.5,f.speed[i]),stride=Math.max(.12,f.stride[rig]);
          const lead=.143*Math.min(1,v*6),sx=x+lead*f.vx[i],sy=y+lead*f.vy[i];
          this.shoeRadius=shoeBounds[rig].foot;
          for(let leg=0;leg<2;leg++){
            sole(p,rig,phase,leg);sole(q,rig,phase+v*lead/stride,leg);
            // Sample the projected heel, midfoot and toe at their actual
            // pitch. A raised toe can clear an edge while the heel lands.
            const plant=leg?this.rightPlant:this.leftPlant;
            const ox=plant.x[i],oy=plant.y[i];
            this.shoe.set(rig,phase+v*lead/stride,leg,c,s,q.z);
            this.shoeX=c*q.x-s*q.y;this.shoeY=s*q.x+c*q.y;
            const soon=this.surface(around,sx,sy,.038);
            this.shoe.set(rig,phase,leg,c,s,p.z);
            this.shoeX=c*p.x-s*p.y;this.shoeY=s*p.x+c*p.y;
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
      const l=this.leftPlant,r=this.rightPlant;
      L[i]=approach(l.base[i],Math.min(limit+.15,left),dt*3.45,dt*2.51);
      R[i]=approach(r.base[i],Math.min(limit+.15,right),dt*3.45,dt*2.51);
      l.commit(f,i,c,s,leftNow,L[i],dt);
      r.commit(f,i,c,s,rightNow,R[i],dt);
      const low=Math.min(L[i],R[i]),high=Math.max(L[i],R[i]);
      const hip=Math.min(Math.max(.85*low,high-limit),.29,.091+low);
      H[i]=approach(H[i],hip,dt*1.69,dt*1.91);
      // Keep the pelvis on its original path and reserve one shoe for
      // support. Carry the current release through small pressure changes.
      let a=r.gap>.045?0:l.transfer,b=l.gap>.045?0:r.transfer;
      if(a+l.extra[i]*6>b+r.extra[i]*6)b=0;
      else a=0;
      if(a&&!this.supported(f,i,1,c,s))a*=.64;
      L[i]=l.roll(i,L[i],limit+.15,a,dt);
      if(b&&!this.supported(f,i,0,c,s))b*=.64;
      R[i]=r.roll(i,R[i],limit+.15,b,dt);
      if(L[i]||R[i]||H[i])active++;
    }
    this.active=active;
  }
}
