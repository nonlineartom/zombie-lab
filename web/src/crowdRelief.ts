// Rare contacts where several immovable surfaces close around a walker.
// Recover the nearest usable space without moving the player, a MuJoCo
// actor, or a body already resting on the floor.
import type {CrowdFlow,Rect} from './crowdFlow.ts';
import {canStep,canStepHeight,canStepNear,withinReach} from './crowdContacts.ts';
import {knockTiming,knockFrame} from './knockPose.ts';
import {coreRadii,coreStarts,coreEndpoints} from './contactCoreSamples.ts';
import {Shoe} from './shoe.ts';
import {sole} from './sole.ts';
import {SkinTread} from './skinTread.ts';
import {groundedHeight} from './groundPose.ts';

// These are lower bounds on compressed stance radii. The normal radii
// include arm sweep. Never shrink below the largest core capsule.
const stance=[.20,.21,.193,.195,.26,.20,.20,.22,.18,.220,.453];
const core=coreRadii.map(r=>Math.ceil(1000*Math.max(...r))/1000);
const reach=.34, trigger=.091;
const rings=Array.from({length:48},(_,j)=>[Math.cos(j*Math.PI/24),Math.sin(j*Math.PI/24)]);
const refine=Array.from({length:12},(_,j)=>[Math.cos(j*Math.PI/6),Math.sin(j*Math.PI/6)]);

// Five points per capsule on each of pelvis, abdomen, chest, neck, head.
// Interpolate the actual projected MuJoCo pose at the current fall phase.
function sample(out:Float64Array,f:CrowdFlow,i:number){
  const rig=f.rig[i],yaw=f.knockYaw[i],c=Math.cos(yaw),s=Math.sin(yaw);
  const frame=knockFrame(rig,f.knockSide[i],f.knockdown[i]),a=Math.floor(frame),u=frame-a;
  const base=coreStarts[rig]+30*a,radii=coreRadii[rig],p=coreEndpoints;
  for(let m=0,t=0;m<5;m++){
    const b=base+6*m;
    const x=p[b]*(1-u)+p[b+30]*u,y=p[b+1]*(1-u)+p[b+31]*u,z=p[b+2]*(1-u)+p[b+32]*u;
    const dx=p[b+3]*(1-u)+p[b+33]*u-x,dy=p[b+4]*(1-u)+p[b+34]*u-y,dz=p[b+5]*(1-u)+p[b+35]*u-z;
    for(let v=0;v<=1;v+=.25){
      const px=(x+v*dx)*.0001,py=(y+v*dy)*.0001;
      out[t++]=f.x[i]+c*px-s*py;out[t++]=f.y[i]+s*px+c*py;
      out[t++]=(z+v*dz)*.0001;out[t++]=radii[m];
    }
  }
}

type Obstacle={a:number;b:number;r:number;id:number;extra:number;edge?:SkinTread};
type Load={base:number;x:number;y:number;upper:number;lower:number};
type Rows={a:Int32Array;b:Int32Array;count:number};

export class CrowdRelief {
  private blocks:readonly Rect[];
  private readonly edge:number;
  constructor(blocks:readonly Rect[],edge=49.999){this.blocks=blocks;this.edge=edge}
  private squeezed=new Set<number>();
  private stack=new Map<number,Load>();
  private affected=new Set<number>();
  private top=new Float64Array(100);
  private bottom=new Float64Array(100);
  private surface=new SkinTread();
  private shoes=[new Shoe(),new Shoe()];
  private foot={x:0,y:0,z:0};

  reset(){this.squeezed.clear();this.stack.clear();this.affected.clear()}
  begin(f:CrowdFlow,dt:number){
    // Restore shoulder room over several weight transfers. Re-inflating
    // the full arm envelope in one tick pumps the entire row sideways.
    for(const i of this.squeezed){
      f.radius[i]=Math.min(f.restRadius[i],f.radius[i]+dt*.31);
      if(f.radius[i]>=f.restRadius[i])this.squeezed.delete(i);
    }
    f.edgeStep.fill(-1);
    for(const [i,t] of this.stack){
      // A pelvis can clear its support several seconds before the
      // soles do. Keep that support through the get-up. Reinstating
      // both disks mid-rise would kick the upper body off the pile.
      const j=t.base,age=f.knockdown[i],rig=f.rig[i];
      if(f.supportBase[i]!==j||!f.floorHeight[j]){this.release(f,i);continue}
      if(f.floorHeight[i]||withinReach(rig,f.floorHeight[j]))continue;
      const {fall,rest,rise}=knockTiming(rig);
      if(age<fall+rest)continue;
      // A recovering torso is mobile only after it has left the floor.
      // Work toward the near edge of a base too high to stand across.
      // Use the ordinary movement and projection path, never a jump.
      const dx=f.x[i]-f.x[j],dy=f.y[i]-f.y[j],d=Math.hypot(dx,dy);
      const gap=f.radius[i]+f.radius[j]+.009-d;
      // Float32 coordinates can leave a few microns of the 9 mm
      // safety margin after the final step, especially near the yard edge.
      if(gap<=.00002)continue;
      const remaining=fall+rest+rise-.32-age,speed=Math.min(.76,gap/Math.max(dt,remaining));
      f.pushX[i]=speed*(d>1e-6?dx/d:Math.cos(f.knockYaw[i]));
      f.pushY[i]=speed*(d>1e-6?dy/d:Math.sin(f.knockYaw[i]));
      if(remaining<dt)f.knockdown[i]=age-dt;
    }
  }

  // A loaded base cannot rise into its passenger. The upper body still
  // obeys the hard disk contacts. A flat silhouette projection alone would
  // push it off the support before checking the vertical gap.
  hold(f:CrowdFlow){for(const t of this.stack.values())f.occupied[t.base]=1}
  remember(f:CrowdFlow){for(const [i,t] of this.stack){t.x=f.x[i];t.y=f.y[i]}}
  restore(f:CrowdFlow){for(const [i,t] of this.stack){f.x[i]=t.x;f.y[i]=t.y}}

  private clearance(f:CrowdFlow,i:number,j:number){
    const {bottom,top,surface}=this;
    sample(bottom,f,j);sample(top,f,i);
    surface.set(f.rig[j],f.knockdown[j],f.knockSide[j],f.knockYaw[j],f.x[j],f.y[j]);
    let height=0;
    for(let a=0;a<top.length;a+=4){
      const x=top[a],y=top[a+1],z=top[a+2],r=top[a+3];
      const h=surface.height(x,y,1,0,r*.52,r*.52,.02);
      if(h>0)height=Math.max(height,f.z[j]+h-z+r+.005);
      for(let b=0;b<bottom.length;b+=4){
        const gap=(bottom[b+3]+r+.005)**2-(x-bottom[b])**2-(y-bottom[b+1])**2;
        if(gap>0)height=Math.max(height,f.z[j]+bottom[b+2]-z+Math.sqrt(gap));
      }
    }
    return height;
  }

  // The first settled frame always causes the contact set to rebuild.
  // Include the landing support in its clearance before projecting walkers.
  landing(f:CrowdFlow,wasLow:Uint8Array){
    for(const [i,t] of this.stack){
      if(wasLow[i]||!f.floorHeight[i]||!f.floorHeight[t.base])continue;
      const h=this.clearance(f,i,t.base);
      if(h>f.z[i])f.floorHeight[i]=groundedHeight(f.rig[i],f.knockSide[i])+h;
    }
  }

  finish(f:CrowdFlow,dt:number,lastX:Float32Array,lastY:Float32Array,wasLow:Uint8Array,
         owner:Float64Array,hardRadius:Float64Array,buffer:number,
         resting:Rows,pairs:Rows,fixed:Rows){
    const {x,y,radius:r,floorHeight:low}=f,{affected,stack}=this;
    affected.clear();
    for(let i=0;i<f.count;i++){
      if(wasLow[i])continue;
      const d2=(x[i]-lastX[i])**2+(y[i]-lastY[i])**2;
      if(d2<=trigger*trigger)continue;
      // Keep a successful sidestep around the player within the ordinary
      // 3.3 m/s budget. Shortening that step next to a wall can fold the
      // arms back into a gap that was already clear. Any actual unresolved
      // contact still enters the searches below.
      if(owner.length&&d2<=(3.3*dt+.00001)**2){
        const gap=(x[i]-owner[0])**2+(y[i]-owner[1])**2;
        if(gap>=(r[i]+.22)**2&&gap<(r[i]+.35)**2)continue;
      }
      affected.add(i);
    }
    for(let a=0;a<resting.count;a++){
      const i=resting.a[a],j=resting.b[a];
      if(!low[i]&&(x[i]-x[j])**2+(y[i]-y[j])**2<(r[i]+r[j]-.0008)**2)affected.add(i);
    }
    // Closing physical roots can squeeze an actor against another even
    // when neither moved far. Check actual clearances after projection.
    if(f.nearBodies.length)for(let k=0;k<fixed.count;k++){
      const i=fixed.a[k],p=fixed.b[k];
      if(!low[i]&&(x[i]-owner[p])**2+(y[i]-owner[p+1])**2<(r[i]+hardRadius[p/5]-buffer-.0008)**2)affected.add(i);
    }
    for(let k=0;k<pairs.count;k++){
      const i=pairs.a[k],j=pairs.b[k];
      const d=(x[i]-x[j])**2+(y[i]-y[j])**2;
      if(d<(r[i]+r[j]-.00075)**2){
        // Among two low bodies only a fresh landing may still settle.
        // Preserve older anchors and let upright contacts move as usual.
        if(!low[i]||(!wasLow[i]&&low[j]))affected.add(i);
        if(!low[j]||(!wasLow[j]&&low[i]))affected.add(j);
      }
    }
    for(const i of affected)this.resolve(f,i,lastX[i],lastY[i],wasLow,owner,hardRadius,buffer);
    // A displaced body may initially block another's return, then regain
    // its own footing later in this pass. Recheck only unresolved long
    // moves against the new positions, with the same full clearance tests.
    if(affected.size>1)for(const i of affected){
      if((x[i]-lastX[i])**2+(y[i]-lastY[i])**2>(reach+.0001)**2)
        this.resolve(f,i,lastX[i],lastY[i],wasLow,owner,hardRadius,buffer);
    }
    if(affected.size)this.absorb(f,pairs);
    for(const [i,t] of stack){
      const j=t.base,age=f.knockdown[i];
      if(!low[j]||age<0){this.release(f,i);continue}
      const h=this.clearance(f,i,j);
      if(!h&&Math.hypot(x[i]-x[j],y[i]-y[j])>r[i]+r[j]+.02){this.release(f,i);continue}
      const z=Math.max(f.z[i]-dt*2.25,h);
      // The resting loops can flex by several centimetres. If a shoe is
      // already crossing, don't advance the two loaded poses through a
      // step-height limit after the horizontal contacts were solved.
      if(wasLow[i]&&low[i]&&z>f.z[i]&&f.recovering[i]!==2&&
         this.loaded(f,i,Math.fround(groundedHeight(f.rig[i],f.knockSide[i])+z))){
        f.knockdown[i]=t.upper;f.knockdown[j]=t.lower;
        continue;
      }
      t.upper=age;t.lower=f.knockdown[j];
      f.z[i]=z;
      if(low[i]){
        const original=low[i];
        low[i]=groundedHeight(f.rig[i],f.knockSide[i])+f.z[i];
        // A fresh landing may find its first support in the relief pass,
        // *after* projection. Revisit only walkers whose sole clearance
        // was invalidated by that increase. Do not move either anchor.
        if(!wasLow[i]&&low[i]>original)
          this.clearRaised(f,i,original,lastX,lastY,wasLow,owner,hardRadius,buffer);
      }
    }
  }
  clearRaised(f:CrowdFlow,i:number,original:number,lastX:Float32Array,lastY:Float32Array,
              wasLow:Uint8Array,owner:Float64Array,hardRadius:Float64Array,buffer:number){
    const {x,y,radius:r}=f;
    for(let k=0;k<f.count;k++){
      if(!canStepHeight(f,k,original)||canStep(f,k,i))continue;
      if((x[k]-x[i])**2+(y[k]-y[i])**2<(r[k]+r[i])**2)
        this.resolve(f,k,lastX[k],lastY[k],wasLow,owner,hardRadius,buffer);
    }
  }
  private loaded(f:CrowdFlow,i:number,height:number){
    const {x,y,radius}=f;
    for(let k=0;k<f.count;k++){
      if(k===i||!canStep(f,k,i)||canStepHeight(f,k,height))continue;
      if((x[k]-x[i])**2+(y[k]-y[i])**2<(radius[k]+radius[i])**2)return true;
    }
    return false;
  }
  private release(f:CrowdFlow,i:number){
    f.z[i]=0;f.supportBase[i]=-1;this.stack.delete(i);
  }

  // A long pressure chain can leave a few millimetres of compression
  // between other upright neighbours after the local iteration limit.
  // Share at most 8 mm of arm clearance per actor for this substep.
  private absorb(f:CrowdFlow,pairs:Rows){
    const {x,y,radius:r,restRadius,rig,knockdown}=f;
    for(let k=0;k<pairs.count;k++){
      const i=pairs.a[k],j=pairs.b[k],rr=r[i]+r[j];
      const d=(x[i]-x[j])**2+(y[i]-y[j])**2;
      if(d>=rr*rr||knockdown[i]>=0||knockdown[j]>=0)continue;
      const part=(rr-Math.sqrt(d))*.5+.00001;
      if(r[i]-part<Math.max(restRadius[i]-.008,stance[rig[i]])||
         r[j]-part<Math.max(restRadius[j]-.008,stance[rig[j]]))continue;
      r[i]-=part;r[j]-=part;
      this.squeezed.add(i);this.squeezed.add(j);
    }
  }

  private resolve(f:CrowdFlow,i:number,ox:number,oy:number,wasLow:Uint8Array,
                  owner:Float64Array,hardRadius:Float64Array,buffer:number,fold=false){
    const {x,y,radius:r,count:n,floorHeight:low}=f;
    const dx=x[i]-ox,dy=y[i]-oy,size=r[i],rig=f.rig[i],age=f.knockdown[i];
    const drop=age>=0&&age<knockTiming(rig).fall+.05;
    // At touchdown the folded arm allowance returns to the base radius.
    // Even a shallow overlap can then leave a pocket with no lateral exit.
    // Give a landing a measured edge support when the torso actually
    // bears on it. Earlier in the fall, require a deeper overlap.
    const landing=low[i]&&!wasLow[i];
    let support=-1,bestOverlap=landing?.0008:.07;
    // Only a falling body can load a lower layer. Never stack a third
    // body or acquire a support in the middle of its get-up motion.
    if(drop)for(let j=0;j<n;j++)if(i!==j&&low[j]&&f.recovering[j]!==2&&wasLow[j]&&f.supportBase[j]<0){
      const overlap=r[i]+r[j]-Math.hypot(ox-x[j],oy-y[j]);
      // A glancing impact with an outstretched arm must clear the
      // grounded body laterally. Reserve layering for a centre already
      // over a torso, where that correction would become a large jump.
      // On the landing frame, the arm envelope can reopen in a
      // pocket. A new arrival may use the existing low surface then.
      if(overlap>bestOverlap&&(low[i]||f.supportBase[i]===j||overlap>Math.min(.225,.32*(r[i]+r[j])))){
        if(landing&&overlap<.07&&!this.clearance(f,i,j))continue;
        support=j;bestOverlap=overlap;
      }
    }
    const items:Obstacle[]=[];
    const yaw=f.yaw[i],c=Math.cos(yaw),s=Math.sin(yaw),{shoes,foot}=this;
    let prepared=false;
    for(let j=0;j<n;j++){
      if(i===j||j===(support>=0?support:f.supportBase[i]))continue;
      const a=x[j]-ox,b=y[j]-oy,rad=r[j];
      if(a*a+b*b>=(size+rad+reach+.01)**2)continue;
      if((low[j]&&canStep(f,i,j))||(low[i]&&canStep(f,j,i)))continue;
      const extra=low[j]?0:Math.min(.085,Math.max(0,rad-stance[f.rig[j]]));
      const item:Obstacle={a,b,r:rad,id:j,extra};
      if(low[j]&&!drop&&!low[i]&&age<0&&rig!==4&&f.recovering[j]!==2&&f.supportBase[j]<0){
        if(!prepared){
          for(let leg=0;leg<2;leg++){
            sole(foot,rig,f.phase[i],leg);shoes[leg].set(rig,f.phase[i],leg,c,s,foot.z);
          }
          prepared=true;
        }
        item.extra=.17;
        item.edge=new SkinTread().set(f.rig[j],f.knockdown[j],f.knockSide[j],f.knockYaw[j],x[j],y[j]);
      }
      items.push(item);
    }
    if(!low[i])for(let j=0;j<owner.length;j+=5){
      const g=f.nearBodies[j/5-1]?.ground;
      if(g&&(canStepNear(f,i,g)||f.nearFalls.on(i,g)))continue;
      const a=owner[j]-ox,b=owner[j+1]-oy,rad=hardRadius[j/5]-buffer;
      if(a*a+b*b<(size+rad+reach+.01)**2){
        // In a closing pocket, give up arm sweep on both sides before
        // moving a torso. Leave the player and synthetic shapes rigid.
        const p=j/5-1,near=f.nearBodies[p],limit=fold?near?.trunk:undefined;
        const extra=limit?Math.max(0,rad-limit):0;
        items.push({a,b,r:rad,id:-p-2,extra});
      }
    }
    const min=low[i]?size:drop?Math.max(.172,core[rig]):stance[rig];
    let best=-Infinity,bestX=0,bestY=0,bestR=0,raw=0;
    // Maximize remaining shoulder space while preferring the ordinary
    // solver's exit direction. Only a verified low patch under BOTH shoes
    // can be used on the fringe of an otherwise unwalkable trunk.
    const test=(a:number,b:number)=>{
      if(a*a+b*b>reach*reach)return;
      const px=ox+a,py=oy+b;
      if(Math.max(Math.abs(px),Math.abs(py))+size>this.edge)return;
      let margin=size+.001,full=margin;
      for(const w of this.blocks)if(Math.abs(px-w.x)<w.w*.5+size&&Math.abs(py-w.y)<w.d*.5+size)return;
      for(const item of items){
        const q=Math.sqrt((item.a-a)**2+(item.b-b)**2)-item.r;
        full=Math.min(full,q);
        let available=q+item.extra;
        if(q<min+.001&&item.edge){
          const h=Math.max(shoes[0].height(item.edge,px,py,.012),shoes[1].height(item.edge,px,py,.012));
          if(h>0&&!canStepHeight(f,i,h))available=q;
        }
        margin=Math.min(margin,available);
      }
      const penalty=Math.sqrt((a-dx)**2+(b-dy)**2);
      // In the rare blocked case prefer compressing the arm allowance
      // over jumping sideways into a neighbouring free shoulder lane.
      const move=Math.sqrt(a*a+b*b);
      const score=Math.min(0,margin-min-.001)*25+full-.14*penalty-.13*move-1.9*Math.max(0,move-.067);
      if(score>best){best=score;bestR=margin;bestX=a;bestY=b;raw=full}
    };
    test(0,0);test(dx,dy);
    for(let h=1;h<=5;h++)for(const unit of rings)test(h*reach/5*unit[0],h*reach/5*unit[1]);
    for(let d=.035;d>.00015;d*=.5){
      const a=bestX,b=bestY;
      for(const unit of refine)test(a+d*unit[0],b+d*unit[1]);
    }
    // During a fall between live bodies the forearms can finish folding
    // against the ribs. Keep at least 2 cm around the measured core, with
    // a hard 15 cm floor. Use this last bit of clearance only after both
    // ordinary exit searches fail. An anchored body cannot take this path.
    const squeeze=drop&&fold&&!low[i]&&bestR<min+.0002&&
      items.some(item=>item.id< -1&&item.extra>0);
    const limit=squeeze?Math.min(min,Math.max(.15,core[rig]+.02,bestR-.0005)):min;
    const rr=Math.min(size,Math.max(limit,raw-.0005));
    if(!fold&&f.nearBodies.length&&bestR<rr+.0002){
      // Try tucking arms only when the first search proved that the
      // normal arm margin would require a jump. A held body stays put.
      this.resolve(f,i,ox,oy,wasLow,owner,hardRadius,buffer,true);
      return;
    }
    if(bestR<rr+.0002)return;
    x[i]=ox+bestX;y[i]=oy+bestY;r[i]=rr;
    if(rr<size)this.squeezed.add(i);
    if(support>=0){this.stack.set(i,{base:support,x:x[i],y:y[i],upper:age,lower:f.knockdown[support]});f.supportBase[i]=support}
    for(const item of items)if(item.extra>0){
      const v=Math.hypot(bestX-item.a,bestY-item.b)-rr;
      if(item.id<0){
        const q=f.nearBodies[-item.id-2];
        if(q?.radius&&q.trunk&&v<q.radius)q.radius=Math.max(q.trunk,v-.0001);
        continue;
      }
      if(item.edge){if(v<item.r)f.edgeStep[i]=item.id;continue}
      if(v-.0001<item.r){r[item.id]=v-.0001;this.squeezed.add(item.id)}
    }
  }
}

