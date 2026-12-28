import type {Pack} from './pack.ts';
import type {DoubleBuffer} from '@mujoco/mujoco';

// Alternate height observation, using only the external load under the feet.
// No geometry, motor strength, ground contact friction or posture test changes.
// Includes the floor in the denominator when only one foot is on a body.
export class PerceivedFloor {
  readonly pack:Pack;
  readonly level:Float64Array;
  private support:Float64Array;
  private moment:Float64Array;
  private foot:Int16Array;
  private rig:Int16Array;
  constructor(pack:Pack) {
    this.pack=pack;
    const {mj,model:m,sims}=pack,s=sims[0];
    const owners=new Map(sims.map((z,i)=>[z.pelvis,i]));
    this.rig=Int16Array.from(s.geomBody,g=>owners.get(s.bodyRoot[g])??-1);
    this.foot=Int16Array.from(s.geomBody,(g,k)=>/_foot_p\d+$/.test(mj.mj_id2name(m,1,g)??'')?this.rig[k]:-1);
    this.level=new Float64Array(sims.length);
    this.support=this.level.slice();this.moment=this.level.slice();
  }
  reset(){this.level.fill(0)}
  sample(f6:DoubleBuffer){
    const {data:d,mj,model:m,sims}=this.pack,{support,moment,level,foot,rig}=this;
    support.fill(0);moment.fill(0);
    const c=d.contact;
    for(let k=0;k<d.ncon;k++){
      const t=c.get(k)!;
      try{
        if(t.dist>0||rig[t.geom1]===rig[t.geom2])continue;
        const R=t.frame as Float64Array;
        if(Math.abs(R[2])<.35)continue;
        const i=foot[R[2]>0?t.geom2:t.geom1];
        if(i<0)continue;
        mj.mj_contactForce(m,d,k,f6);const v=f6.GetView();
        const load=(R[2]>0?1:-1)*(v[0]*R[2]+v[1]*R[5]+v[2]*R[8])/(sims[i].totalMass*9.81);
        if(load<=.04)continue;
        support[i]+=load;moment[i]+=load*Math.max(0,Number(t.pos[2]));
      }finally{t.delete()}
    }
    c.delete();
    for(let i=0;i<sims.length;i++){
      if(support[i]>.10)level[i]+=.55*(moment[i]/support[i]-level[i]);
      else if(!sims[i].posture().up)level[i]*=.7;
    }
  }
}
