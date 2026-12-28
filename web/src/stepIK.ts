// Two-link inverse kinematics for a walker stepping on actual support.
// The solver owns the requested heights. Keep the measured foot orientation
// and horizontal placement, solving knee flexion in the original bend plane.
import * as T from 'three';

const maxFlex=2.57,flexCos=Math.cos(maxFlex);
const legNames=['LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot'];

export function legBones(root:T.Object3D){
  return legNames.map(name=>{
    const b=root.getObjectByName(name);
    if(!b)throw Error('Missing leg joint '+name);
    return b;
  });
}

export function legPose(chain:T.Object3D[]){
  const pose=new Float32Array(18);
  for(let i=0;i<chain.length;i++){
    const m=chain[i].matrixWorld.elements;
    pose[3*i]=m[12];pose[3*i+1]=m[13];pose[3*i+2]=m[14];
  }
  return pose;
}

function group(b:T.Object3D){
  for(let o:T.Object3D|null=b;o;o=o.parent){
    const k=legNames.indexOf(o.name);
    if(k>=0)return k;
  }
  return -1;
}

export class LegSolve {
  readonly points=legNames.map(()=>new T.Vector3());
  readonly delta=legNames.map(()=>new T.Matrix4());
  private tmp=new T.Vector3();
  private dir=new T.Vector3();
  private pole=new T.Vector3();
  private ankle=new T.Vector3();
  private knee=new T.Vector3();
  private u=new T.Vector3();
  private v=new T.Vector3();
  private q=new T.Quaternion();

  solve(a:Float32Array,b:Float32Array,t:number,left:number,right:number,hip:number,lx=0,ly=0,rx=0,ry=0){
    const p=this.points;
    for(let i=0;i<6;i++)p[i].fromArray(a,i*3).lerp(this.tmp.fromArray(b,i*3),t);
    // If the trail leg is nearly straight, limit how high the hips can
    // travel until that foot also starts to lift.
    let lo=-.053,hi=.29;
    for(let k=0;k<6;k+=3){
      const h=p[k],knee=p[k+1],foot=p[k+2];
      const a=h.distanceTo(knee),b=knee.distanceTo(foot);
      const dx=foot.x-h.x+(k===0?lx:rx),dz=foot.z-h.z-(k===0?ly:ry);
      const dz2=dx*dx+dz*dz,y=foot.y-h.y+(k===0?left:right);
      hi=Math.min(hi,y+Math.sqrt(Math.max(0,(a+b)**2-dz2)));
      lo=Math.max(lo,y+Math.sqrt(Math.max(0,a*a+b*b+2*a*b*flexCos-dz2)));
    }
    // Preserve a contact at the horizontal reach limit with a slight
    // crouch. If both bounds conflict, keep the stance leg grounded.
    hip=Math.max(-.053,Math.min(hi,Math.max(lo,hip)));
    this.flex(0,left-hip,lx,ly);
    this.flex(3,right-hip,rx,ry);
    return hip;
  }

  private rotate(out:T.Matrix4,from:T.Vector3,to:T.Vector3,origin:T.Vector3,target:T.Vector3){
    this.q.setFromUnitVectors(from.normalize(),to.normalize());
    out.makeRotationFromQuaternion(this.q);
    this.tmp.copy(origin).applyQuaternion(this.q);
    out.setPosition(this.tmp.subVectors(target,this.tmp));
  }

  private flex(k:number,lift:number,dx:number,dy:number){
    const d=this.delta,p=this.points;
    if(Math.abs(lift)+Math.abs(dx)+Math.abs(dy)<1e-6){
      d[k].identity();d[k+1].identity();d[k+2].identity();
      return;
    }
    const hip=p[k],knee=p[k+1],ankle=p[k+2];
    const l=hip.distanceTo(knee),r=knee.distanceTo(ankle);
    const {dir,pole,u,v}=this;
    dir.subVectors(ankle,hip).normalize();
    pole.subVectors(knee,hip);
    pole.addScaledVector(dir,-pole.dot(dir));
    // Near full extension the bend plane is ill-conditioned. Bias the
    // knee toward the toes, with a small outward component on either leg.
    const bias=Math.max(0,.036-pole.x);
    pole.x+=bias;
    pole.z+=(k===0?-.12:.12)*bias;
    const foot=this.ankle.copy(ankle);
    foot.x+=dx;foot.y+=lift;foot.z-=dy;
    // Give the planted height priority over horizontal locking at full extension.
    const reach2=(l+r-1e-7)**2-(foot.y-hip.y)**2;
    const plane2=(foot.x-hip.x)**2+(foot.z-hip.z)**2;
    if(reach2>0&&plane2>reach2){
      const f=Math.sqrt(reach2/plane2);
      foot.x=hip.x+f*(foot.x-hip.x);foot.z=hip.z+f*(foot.z-hip.z);
    }
    dir.subVectors(foot,hip);
    const length=dir.length();
    const span=T.MathUtils.clamp(length,Math.sqrt(l*l+r*r+2*l*r*flexCos),l+r-1e-7);
    if(length<1e-7)dir.set(0,-1,0);else dir.multiplyScalar(1/length);
    foot.copy(hip).addScaledVector(dir,span);
    pole.addScaledVector(dir,-pole.dot(dir));
    if(pole.x<.002){
      u.set(1,0,0).addScaledVector(dir,-dir.x);
      pole.addScaledVector(u,(.002-pole.x)/Math.max(.001,u.lengthSq()));
    }
    pole.normalize();
    const along=(l*l+span*span-r*r)/(2*span);
    const joint=this.knee.copy(hip).addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(Math.max(0,l*l-along*along)));
    this.rotate(d[k],u.subVectors(knee,hip),v.subVectors(joint,hip),hip,hip);
    this.rotate(d[k+1],u.subVectors(ankle,knee),v.subVectors(foot,joint),knee,joint);
    d[k+2].makeTranslation(foot.x-ankle.x,foot.y-ankle.y,foot.z-ankle.z);
  }
}

// Each crossing uses one extra row of the same affine texture used for
// knockdowns. All LODs and the shadow pass share that row and instance.
export class StepIK {
  private solve=new LegSolve();
  private mixed=new Float32Array(18);
  private paths:Float32Array[];
  private palettes:{tex:T.DataTexture;data:Float32Array;poses:Float32Array[];chain:Int8Array;ready:boolean}[];
  private first:number;
  private used=0;
  constructor(paths:Float32Array[],bones:T.Bone[][],poses:Float32Array[][],textures:T.DataTexture[],first:number){
    this.paths=paths;this.first=first;
    this.palettes=textures.map((tex,i)=>{
      const palette={tex,data:tex.image.data as Float32Array,poses:poses[i],chain:Int8Array.from(bones[i],group),ready:false};
      tex.onUpdate=()=>{palette.ready=true};
      return palette;
    });
  }
  reset(){this.used=0}
  write(sample:number,left:number,right:number,hip:number,lx:number,ly:number,rx:number,ry:number,run=0,mix=0){
    if(mix===1){sample=run;mix=0}
    const index=Math.floor(sample),t=sample-index,row=this.first+this.used++;
    const next=Math.floor(run),u=run-next;
    if(mix){
      const a=this.paths[index],b=this.paths[index+1],c=this.paths[next],d=this.paths[next+1];
      for(let i=0;i<18;i++){
        const q=a[i]+t*(b[i]-a[i]);
        this.mixed[i]=q+mix*(c[i]+u*(d[i]-c[i])-q);
      }
      hip=this.solve.solve(this.mixed,this.mixed,0,left,right,hip,lx,ly,rx,ry);
    }else hip=this.solve.solve(this.paths[index],this.paths[index+1],t,left,right,hip,lx,ly,rx,ry);
    for(const {data,poses,chain} of this.palettes){
      const a=poses[index],b=poses[index+1],p=poses[next],q=poses[next+1];
      for(let i=0;i<chain.length;i++){
        const d=this.solve.delta[chain[i]]?.elements;
        for(let c=0;c<4;c++){
          const j=16*i+4*c,k=(row*chain.length+i)*12+c;
          let x=a[j]+t*(b[j]-a[j]),y=a[j+1]+t*(b[j+1]-a[j+1]),z=a[j+2]+t*(b[j+2]-a[j+2]);
          if(mix){
            x+=mix*(p[j]+u*(q[j]-p[j])-x);
            y+=mix*(p[j+1]+u*(q[j+1]-p[j+1])-y);
            z+=mix*(p[j+2]+u*(q[j+2]-p[j+2])-z);
          }
          data[k]=d?d[0]*x+d[4]*y+d[8]*z+(c===3?d[12]:0):x;
          data[k+4]=(d?d[1]*x+d[5]*y+d[9]*z+(c===3?d[13]:0):y)+(c===3?hip:0);
          data[k+8]=d?d[2]*x+d[6]*y+d[10]*z+(c===3?d[14]:0):z;
        }
      }
    }
    return row;
  }
  flush(){
    if(!this.used)return;
    for(const {tex,ready,chain} of this.palettes){
      tex.clearUpdateRanges();
      if(ready){
        const width=chain.length*12;
        for(let i=0;i<this.used;i++)tex.addUpdateRange((this.first+i)*width,width);
      }
      tex.needsUpdate=true;
    }
  }
}
