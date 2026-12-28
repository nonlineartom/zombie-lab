// Only nearby settled bodies need real collision surfaces for the neural
// walkers. These static support capsules never steer an actor. They are
// registered in vacant space at a sampled torso and leg height. A blocked
// registration is rejected, never corrected with an impulse.
import type { Pack } from './pack.ts';
import type { CrowdFlow, NearBody } from './crowdFlow.ts';
import { fillKnockShape } from './knockPose.ts';
import { GroundPose } from './groundPose.ts';

export const slots=24;
const parked=-10;
export const treadXml=Array.from({length:slots},(_,i)=>
  '<body name="tread_'+i+'" mocap="true" pos="'+i+' 0 '+parked+'">'+
  '<geom name="support_'+i+'" type="capsule" fromto="-.285 0 0 .115 0 0" size=".127" contype="0" conaffinity="2" friction=".93 .01 .0001" solref=".026 1"/>'+
  '<geom name="shank_'+i+'" type="capsule" fromto=".20 0 -.048 .55 0 -.105" size=".086" contype="0" conaffinity="2" friction=".93 .01 .0001" solref=".026 1"/>'+
  '</body>').join('');

export class TreadSlots {
  private body=new Int32Array(slots);
  private root=new Int32Array(slots);
  private geom=new Int32Array(slots);
  private owner:Int16Array;
  private retry:Int8Array;
  private layered:Uint8Array;
  private shape={ax:0,ay:0,bx:0,by:0,r:0};
  private surface=new GroundPose();
  private pack:Pack;
  private scratch:Pack;
  readonly places:{x:number;y:number;z:number}[]=[];
  accepted=0;rejected=0;peak=0;skipped=0;
  constructor(pack:Pack,scratch:Pack,count:number){
    this.pack=pack;this.scratch=scratch;
    this.owner=new Int16Array(count);
    this.retry=new Int8Array(count);
    this.layered=new Uint8Array(count);
    if(pack.model.nmocap!==slots||scratch.model.nmocap!==slots)throw Error('Incompatible crowd supports');
    for(let i=0;i<slots;i++){
      const root=this.root[i]=pack.mj.mj_name2id(pack.model,1,'tread_'+i);
      this.geom[i]=pack.mj.mj_name2id(pack.model,5,'support_'+i);
      if(pack.model.body_mocapid[root]!==i||this.geom[i]<0)throw Error('Invalid crowd support index');
      this.places.push({x:0,y:0,z:parked});
    }
    this.reset();
  }
  reset(){
    this.accepted=this.rejected=this.skipped=this.peak=0;
    this.body.fill(-1);this.owner.fill(-1);this.retry.fill(0);
    const p=this.pack.data.mocap_pos as Float64Array;
    for(let i=0;i<slots;i++)p[3*i+2]=this.places[i].z=parked;
  }
  private clear(i:number){
    this.owner[this.body[i]]=-1;this.body[i]=-1;this.places[i].z=parked;
    (this.pack.data.mocap_pos as Float64Array)[3*i+2]=parked;
  }
  private register(f:CrowdFlow,j:number,i:number){
    const {shape:s,surface}=this;
    const rig=f.rig[j],age=f.knockdown[j],side=f.knockSide[j],yaw=f.knockYaw[j];
    if(!fillKnockShape(s,rig,age,side,yaw))return false;
    const u=s.bx-s.ax,v=s.by-s.ay,len=Math.hypot(u,v);
    if(len<.50)return false;
    const a=Math.atan2(v,u),c=u/len,d=v/len;
    // Local origin is ~40 cm behind the skull, facing along the spine.
    const x=f.x[j]+s.ax+.403*c,y=f.y[j]+s.ay+.403*d;
    surface.set(rig,age,side,yaw,f.x[j],f.y[j]);
    const crown=surface.height(x,y,c,d,.116,.056,.055);
    if(crown<.145)return false;
    const z=Math.min(.345,f.floorHeight[j],crown)-.132;
    const {pack:{data},scratch:{mj,model,data:test}}=this,pi=3*i,qi=4*i;
    (test.qpos as Float64Array).set(data.qpos as Float64Array);
    (test.mocap_pos as Float64Array).set(data.mocap_pos as Float64Array);
    (test.mocap_quat as Float64Array).set(data.mocap_quat as Float64Array);
    (test.mocap_pos as Float64Array).set([x,y,z],pi);
    (test.mocap_quat as Float64Array).set([Math.cos(a/2),0,0,Math.sin(a/2)],qi);
    mj.mj_fwdPosition(model,test);
    const contacts=test.contact,g=this.geom[i];let free=true;
    for(let k=0;free&&k<test.ncon;k++){
      const con=contacts.get(k)!;
      if((con.geom1===g||con.geom2===g||con.geom1===g+1||con.geom2===g+1)&&con.dist<.0001)free=false;
      con.delete();
    }
    contacts.delete();
    if(!free||this.scratch.sims[0].warningCount())return false;
    (data.mocap_pos as Float64Array).set((test.mocap_pos as Float64Array).subarray(pi,pi+3),pi);
    (data.mocap_quat as Float64Array).set((test.mocap_quat as Float64Array).subarray(qi,qi+4),qi);
    this.places[i].x=x;this.places[i].y=y;this.places[i].z=z;
    this.owner[j]=i;this.body[i]=j;
    return true;
  }
  step(f:CrowdFlow,near:NearBody[]){
    // A supported body has a moving base. A stationary capsule cannot
    // represent the pair until they separate. Retire both surfaces so
    // a raised torso can never receive a stale ground-level collider.
    const blocked=this.layered;
    blocked.fill(0);
    for(let j=0;j<f.count;j++){
      const base=f.supportBase[j];
      if(base>=0)blocked[j]=blocked[base]=1;
      if(f.z[j]>0)blocked[j]=1;
    }
    let count=0;
    for(let i=0;i<slots;i++){
      const j=this.body[i];
      if(j<0)continue;
      if(blocked[j]||f.floorHeight[j]<=0||f.recovering[j]===2||!near.some(b=>(f.x[j]-b.x)**2+(f.y[j]-b.y)**2<3.3**2)){
        this.clear(i);continue;
      }
      count++;
    }
    for(let j=0;j<f.count;j++){
      if(!f.floorHeight[j]){this.retry[j]=0;continue}
      if(blocked[j]||this.owner[j]>=0||f.recovering[j]===2)continue;
      if(this.retry[j]>0){this.retry[j]--;continue}
      if(!near.some(b=>(f.x[j]-b.x)**2+(f.y[j]-b.y)**2<2.32**2))continue;
      const i=this.body.indexOf(-1);
      if(i<0){this.skipped++;continue}
      if(this.register(f,j,i)){count++;this.accepted++}
      else{this.retry[j]=5;this.rejected++}
    }
    this.peak=Math.max(this.peak,count);
  }
}
