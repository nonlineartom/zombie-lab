// Rare contacts where several immovable surfaces close around a walker.
// Recover the nearest usable space without moving the player, a MuJoCo
// actor, or a body already resting on the floor.
import type {CrowdFlow,Rect} from './crowdFlow.ts';
import {canStep,canStepHeight,canStepNear} from './crowdContacts.ts';
import {knockTiming,knockFrame} from '../../../web/src/knockPose.ts';
import {coreRadii,coreStarts,coreEndpoints} from '../../../web/src/contactCoreSamples.ts';
import {Shoe} from '../../../web/src/shoe.ts';
import {sole} from '../../../web/src/sole.ts';
import {SkinTread} from '../../../web/src/skinTread.ts';
import {groundedHeight} from '../../../web/src/groundPose.ts';

// These are lower bounds on compressed stance radii. The normal radii
// include arm sweep. Never shrink below the largest core capsule.
const stance=[.20,.21,.193,.195,.26,.20,.20,.22,.18,.220,.453];
const core=coreRadii.map(r=>Math.ceil(1000*Math.max(...r))/1000);
const reach=.355, trigger=.40;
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
type Load={base:number;x:number;y:number};
type Rows={a:Int32Array;b:Int32Array;count:number};

export class CrowdRelief {
  private blocks:readonly Rect[];
  constructor(blocks:readonly Rect[]){this.blocks=blocks}
  private squeezed=new Set<number>();
  private stack=new Map<number,Load>();
  private affected=new Set<number>();
  private top=new Float64Array(100);
  private bottom=new Float64Array(100);
  private surface=new SkinTread();
  private shoes=[new Shoe(),new Shoe()];
  private foot={x:0,y:0,z:0};

  reset(){this.squeezed.clear();this.stack.clear();this.affected.clear()}
  begin(f:CrowdFlow){
    for(const i of this.squeezed)f.radius[i]=f.restRadius[i];
    this.squeezed.clear();
    f.edgeStep.fill(-1);
    for(const [i,t] of this.stack){
      // Keep the relation for the entire tick that used its clearance.
      // On release, run a full ground-level pass before displaying it.
      const clear=!f.floorHeight[i]&&f.knockdown[i]>knockTiming(f.rig[i]).fall&&f.z[i]<.001;
      if(clear||f.supportBase[i]!==t.base||!f.floorHeight[t.base])this.release(f,i);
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

  finish(f:CrowdFlow,dt:number,lastX:Float32Array,lastY:Float32Array,wasLow:Uint8Array,
         owner:Float64Array,hardRadius:Float64Array,buffer:number,
         resting:Rows,pairs:Rows,fixed:Rows){
    const {x,y,radius:r,floorHeight:low}=f,{affected,stack}=this;
    affected.clear();
    for(let i=0;i<f.count;i++){
      if(!wasLow[i]&&(x[i]-lastX[i])**2+(y[i]-lastY[i])**2>trigger*trigger)affected.add(i);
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
      if(d<(r[i]+r[j]-.02)**2){
        if(!low[i])affected.add(i);
        if(!low[j])affected.add(j);
      }
    }
    for(const i of affected)this.resolve(f,i,lastX[i],lastY[i],wasLow,owner,hardRadius,buffer);
    if(affected.size)this.absorb(f,pairs);
    for(const [i,t] of stack){
      const j=t.base,age=f.knockdown[i];
      if(!low[j]||age<0){this.release(f,i);continue}
      const h=this.clearance(f,i,j);
      if(!h&&Math.hypot(x[i]-x[j],y[i]-y[j])>r[i]+r[j]+.02){this.release(f,i);continue}
      f.z[i]=Math.max(f.z[i]-dt*2.25,h);
      if(low[i])low[i]=groundedHeight(f.rig[i],f.knockSide[i])+f.z[i];
    }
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
                  owner:Float64Array,hardRadius:Float64Array,buffer:number){
    const {x,y,radius:r,count:n,floorHeight:low}=f;
    const dx=x[i]-ox,dy=y[i]-oy,size=f.restRadius[i],rig=f.rig[i],age=f.knockdown[i];
    const drop=age>=0&&age<knockTiming(rig).fall+.05;
    let support=-1,bestOverlap=.07;
    // Only a falling body can load a lower layer. Never stack a third
    // body or acquire a support in the middle of its get-up motion.
    if(drop)for(let j=0;j<n;j++)if(i!==j&&low[j]&&f.recovering[j]!==2&&wasLow[j]&&f.supportBase[j]<0){
      const overlap=r[i]+r[j]-Math.hypot(ox-x[j],oy-y[j]);
      if(overlap>bestOverlap){support=j;bestOverlap=overlap}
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
      if(g&&canStepNear(f,i,g))continue;
      const a=owner[j]-ox,b=owner[j+1]-oy,rad=hardRadius[j/5]-buffer;
      if(a*a+b*b<(size+rad+reach+.01)**2)items.push({a,b,r:rad,id:-1,extra:0});
    }
    const min=low[i]?size:drop?Math.max(.172,core[rig]):stance[rig];
    let best=-Infinity,bestX=0,bestY=0,bestR=0,raw=0;
    // Maximize remaining shoulder space while preferring the ordinary
    // solver's exit direction. Only a verified low patch under BOTH shoes
    // can be used on the fringe of an otherwise unwalkable trunk.
    const test=(a:number,b:number)=>{
      if(a*a+b*b>reach*reach)return;
      const px=ox+a,py=oy+b;
      if(Math.max(Math.abs(px),Math.abs(py))+size>49.999)return;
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
      const score=Math.min(0,margin-min-.001)*15+full-.04*penalty-.018*Math.sqrt(a*a+b*b);
      if(score>best){best=score;bestR=margin;bestX=a;bestY=b;raw=full}
    };
    test(0,0);test(dx,dy);
    for(let h=1;h<=5;h++)for(const unit of rings)test(h*reach/5*unit[0],h*reach/5*unit[1]);
    for(let d=.035;d>.00015;d*=.5){
      const a=bestX,b=bestY;
      for(const unit of refine)test(a+d*unit[0],b+d*unit[1]);
    }
    const rr=Math.min(size,Math.max(min,raw-.0005));
    if(bestR<rr+.0002)return;
    x[i]=ox+bestX;y[i]=oy+bestY;r[i]=rr;
    if(rr<size)this.squeezed.add(i);
    if(support>=0){this.stack.set(i,{base:support,x:x[i],y:y[i]});f.supportBase[i]=support}
    for(const item of items)if(item.id>=0&&item.extra>0){
      const v=Math.hypot(bestX-item.a,bestY-item.b)-rr;
      if(item.edge){if(v<item.r)f.edgeStep[i]=item.id;continue}
      if(v-.0001<item.r){r[item.id]=v-.0001;this.squeezed.add(item.id)}
    }
  }
}

