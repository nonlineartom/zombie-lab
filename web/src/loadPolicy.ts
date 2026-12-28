// Second experiment. A shared bilateral layer learns residuals from the local
// leg and its partner. The teacher still supplies the main muscle requests.
import type { Pack } from './pack.ts';
import type { Actor, Motion } from './hordeWorld.ts';
export const IN=17,OUT=10,EXTRA=IN*OUT;
const parts=['hip_y','knee','ankle_y','hip_x','hip_z','lumbar_y','shoulder_y','elbow','shoulder_x','lumbar_x'];
const gain=[.74,.79,.66,.38,.36,.57,1.1,.95,.68,.32];
const bound=(x:number)=>Math.min(1,Math.max(-1,x));
const pos=(x:number)=>Math.min(1,Math.max(0,x));
export class LoadPolicy{
  private sims;
  private rest:number[];
  private limb;
  private outputs:Float64Array[][];
  private layout;
  private basis=new Float64Array(IN);
  constructor(pack:Pack){
    this.sims=pack.sims;
    const {model,mj,sims}=pack;
    this.rest=sims.map(s=>Number(model.qpos0[s.rootQ+2]));
    this.outputs=sims.map(()=>[new Float64Array(OUT),new Float64Array(OUT)]);
    this.layout=sims.map(s=>Array.from({length:s.nAct},(_,k)=>{
      const n=mj.mj_id2name(model,19,s.firstMotor+k)!.replace(s.suffix,'').slice(2);
      return {k:parts.indexOf(n.replace(/^[lr]_/,'') ),side:n[1]==='_'?(n[0]==='l'?0:1):-1};
    }));
    this.limb=sims.map(s=>['l','r'].map(a=>({
      foot:mj.mj_name2id(model,1,a+'_foot'+s.suffix),
      knee:mj.mj_name2id(model,3,a+'_knee'+s.suffix),
      contact:s.touchNames.indexOf('s_'+a+'_heel'),toe:s.touchNames.indexOf('s_'+a+'_toe')
    })));
  }
  reset(){for(const row of this.outputs)for(const v of row)v.fill(0)}
  evaluate(i:number,a:Actor,p:Motion,target:Actor[],support:number,w:number[],offset:number){
    const s=this.sims[i],h=this.rest[i],q=s.data.qpos as Float64Array,v=s.data.qvel as Float64Array;
    const D=s.data.xpos as Float64Array,dx=p.x-a.x,dy=p.y-a.y,d=Math.max(.01,Math.hypot(dx,dy));
    // A second training curriculum admits the reflex only where the old
    // controller has little data (hips above ordinary standing elevation).
    // This scalar depends on current proprioception, never the rollout time.
    const threshold=w[offset+EXTRA];
    let elevation=q[s.rootQ+2]-h;
    // The optional social layer senses elevation of close neighbours instead
    // of the observing body. Both sides of an interaction can now adapt.
    // The sign only selects the sensor. A zeroed layer applies no correction.
    if(threshold<0){
      elevation=0;
      for(let j=0;j<target.length;j++)if(i!==j){
        const z=q[this.sims[j].rootQ+2]-this.rest[j];
        if(z<=elevation)continue;
        const gap=Math.hypot(target[j].x-a.x,target[j].y-a.y);
        elevation=Math.max(elevation,z*pos((1.75-gap)/.62));
      }
    }
    const gate=w.length===offset+EXTRA?1:pos((elevation-Math.abs(threshold))/.06);
    if(!gate){
      for(const side of this.outputs[i])for(let k=0;k<OUT;k++)side[k]*=.72;
      return;
    }
    let density=0,above=0,side=0;
    for(let j=0;j<target.length;j++)if(i!==j){
      const x=target[j].x-a.x,y=target[j].y-a.y;
      const weight=pos(1.85-Math.hypot(x,y))*pos((dx*x+dy*y)/d*3);
      density+=weight;side+=weight*(dx*y-dy*x)/d;
      above+=weight*bound(q[this.sims[j].rootQ+2]-q[s.rootQ+2]);
    }
    const b=this.basis;
    b[0]=1;b[1]=bound((h-.93)*2.6);b[2]=pos(1.6-d);b[3]=pos(density);
    b[4]=bound(above);b[5]=bound(2.5*(q[s.rootQ+2]-h));
    b[6]=bound(v[s.rootV+2]);b[7]=pos(support);b[8]=bound((v[s.rootV]*dx+v[s.rootV+1]*dy)/d);
    for(let leg=0;leg<2;leg++){
      const a=this.limb[i][leg],other=this.limb[i][1-leg];
      const foot=(l:typeof a)=>l.foot>=0?D[l.foot*3+2]:0;
      const load=(l:typeof a)=>l.contact>=0?pos((Number(s.data.sensordata[s.firstTouch+l.contact])+Number(s.data.sensordata[s.firstTouch+l.toe]))/(s.totalMass*9.81)):0;
      b[9]=load(a);b[10]=load(other);
      b[11]=bound((foot(a)-foot(other))*4);
      b[12]=a.knee>=0?bound(q[Number(s.model.jnt_qposadr[a.knee])]*.88):0;
      b[13]=a.knee>=0?bound(v[Number(s.model.jnt_dofadr[a.knee])]*.19):0;
      b[14]=leg?-1:1;b[15]=bound(side*b[14]);b[16]=pos((1.65-d)*.9)*b[1];
      const out=this.outputs[i][leg];
      for(let k=0;k<OUT;k++){
        let u=0;
        for(let j=0;j<IN;j++)u+=w[offset+k*IN+j]*b[j];
        out[k]+=.28*(gate*Math.tanh(u)-out[k]);
      }
    }
  }
  apply(i:number,action:Float32Array){
    const [left,right]=this.outputs[i];
    for(let j=0;j<action.length;j++){
      const {k,side}=this.layout[i][j];if(k<0)continue;
      const delta=side===-1?.5*(left[k]+right[k]):side===0?left[k]:right[k];
      action[j]+=delta*gain[k];
    }
    return action;
  }
}
