// One trained teenager in the original eleven-actor experiment. No initial
// pose or preferred supporter lives in this asset. The spawn is chosen by
// the existing group sampler and every actor continues to run its policy.
import type { MainModule } from '@mujoco/mujoco';
import { Horde, type Binding, type Frame, type loadCast } from './hordeWorld.ts';
import { RaisedReach, type ReachLayer } from './raisedReach.ts';
export { RaisedReach, type ReachLayer } from './raisedReach.ts';
import type { Sim } from './sim.ts';

export interface GroupFixture {
  base:'pressure'|'brace';height:number;dense:boolean;seed:number;seconds:number;
  layers:ReachLayer[];
}
const blank=():NonNullable<Frame['ascent']>=>({supportMask:0,lift:0,best:0,peak:0,span:0,load:0,on:-1,supports:[]});

export class ActiveClimb extends Horde {
  private readonly layers:RaisedReach[];
  private readonly climber:number;
  private readonly feet:Int8Array;
  private readonly owners:Int16Array;
  private reading=blank();
  constructor(mj:MainModule,assets:Awaited<ReturnType<typeof loadCast>>,f:GroupFixture,baseline:boolean,weights:number[],pressure:number[]){
    super(mj,assets,0,{h:f.height,dense:f.dense,weights},false,0,false,undefined,false,false,
      {pressure,scheduledTouch:true});
    const i=this.climber=this.cast.findIndex(m=>m.id==='hoodie_teen');
    if(i!==5||this.cast.length!==11)throw Error('Active climb requires the original eleven rigs');
    const s=this.pack.sims[i];
    this.layers=baseline?[]:f.layers.map(w=>new RaisedReach(s,w,()=>this.trial!.sensedLoad(i)));
    this.owners=Int16Array.from({length:this.pack.model.ngeom},(_,g)=>this.rootIndex[s.bodyRoot[s.geomBody[g]]]);
    this.feet=Int8Array.from(this.owners,(owner,g)=>+(owner===i&&this.joints[s.geomBody[g]].endsWith('_foot'+s.suffix)));
    this.extraMotors={i,act:a=>{
      for(const layer of this.layers)a=layer.act(s,a);
      return a;
    },afterStep:()=>this.measure(s)};
  }
  override binding():Binding{return {...super.binding(),climber:this.climber}}
  override reset(seed:number,disperse=false){
    super.reset(seed,disperse);
    for(const layer of this.layers)layer.reset();
    this.reading=blank();
  }
  // This does not feed the network. Only positive forces under actual feet
  // count. Keep live and longest loaded intervals distinct from hip elevation.
  private measure(s:Sim){
    const {data:d,model:m,mj}=this.pack,a=this.reading;
    const r=s.rootQ;
    a.lift=Number(d.qpos[r+2])-Number(m.qpos0[r+2]);
    a.on=-1;a.point=undefined;a.load=0;a.supports=[];
    const maxima:number[]=[];
    if(!s.out&&a.lift>=-.45&&s.pelvisR()[8]>=.28){
      const ct=d.contact;
      let strongest=0;
      for(let k=0;k<d.ncon;k++){
        const c=ct.get(k)!;
        try{
          if(c.dist>0||c.pos[2]<.07)continue;
          const sign=this.feet[c.geom1]?-1:this.feet[c.geom2]?1:0;
          if(!sign)continue;
          const actor=this.owners[sign>0?c.geom1:c.geom2],R=c.frame;
          if(actor<0||actor===this.climber||sign*R[2]<.32)continue;
          mj.mj_contactForce(m,d,k,this.f6);
          const f=this.f6.GetView();
          const force=sign*(R[2]*f[0]+R[5]*f[1]+R[8]*f[2])/(9.81*s.totalMass);
          if(force<=.005)continue;
          // Keep a supporting rig in the cutaway after the foot moves on.
          // Saving the history in the frame makes paused scrubbing repeatable.
          a.supportMask|=1<<actor;
          a.load+=force;
          let support=a.supports.find(p=>p.on===actor);
          if(!support){
            support={on:actor,load:0,x:0,y:0,z:0};
            a.supports.push(support);
          }
          support.load+=force;
          if(force>(maxima[actor]??0)){
            maxima[actor]=force;
            support.x=c.pos[0];support.y=c.pos[1];support.z=c.pos[2];
          }
          if(force>strongest){
            strongest=force;a.on=actor;
            a.point={x:c.pos[0],y:c.pos[1],z:c.pos[2]};
          }
        }finally{c.delete()}
      }
      ct.delete();
    }
    if(a.load>.1){
      a.best=Math.max(a.best,a.lift);
      a.span+=s.dt;a.peak=Math.max(a.peak,a.span);
    }else a.span=0;
  }
  override frame():Frame{return {...super.frame(),ascent:{...this.reading}}}
}
