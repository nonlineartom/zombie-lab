// Bilateral action correction. The same weights act on each side, observing
// joint motion, original actions, contact load and local surface height.
// There is no trajectory, global position, desired limb position or timer.
const unit=x=>Math.max(0,Math.min(1,x)),clip=x=>Math.max(-1,Math.min(1,x));
const axes=['hip_y','knee','ankle_y','hip_x','lumbar_y','lumbar_x','shoulder_y','shoulder_x','elbow','shoulder_z'];
const amplitude=[.72,.72,.55,.26,.78,.26,1.34,.62,1.25,.48];
export const inputs=32,outputs=axes.length,policySize=inputs*outputs;
const make=(s,side)=>{
  const prefix=side?'r_':'l_',names=Array.from({length:s.nAct},(_,j)=>s.mj.mj_id2name(s.model,19,s.firstMotor+j).slice(2).replace(s.suffix,''));
  const map=axes.map(n=>names.indexOf((n.startsWith('lumbar')?'':prefix)+n));
  const foot=s.mj.mj_name2id(s.model,1,prefix+'foot'+s.suffix);
  const hand=s.mj.mj_name2id(s.model,6,prefix+'hand_touch'+s.suffix);
  if(foot<0||map.slice(0,6).some(j=>j<0))throw Error('Unsupported gait');
  return {neck:names.indexOf('neck_y'),foot:foot*3,hand:hand*3,map,f:new Float64Array(inputs),out:new Float64Array(outputs)};
};
export class Palms {
 constructor(s,weights=[]){
   this.s=s;
   this.sides=[make(s,0),make(s,1)];
   this.reset(weights);
 }
 reset(weights=this.weights){
   if(weights.length&&(![policySize,policySize+1].includes(weights.length)||!weights.every(Number.isFinite)))throw Error('Bad palm parameters');
   this.weights=weights;
   for(const side of this.sides)side.out.fill(0);
 }
 modulate(action,probe,load,excitation=1,retained=false){
   const s=this.s,w=this.weights;
   if(w.length===0)return action;
   const d=s.data,q=d.qpos,v=d.qvel,p=d.xpos,site=d.site_xpos,m=s.pelvisR();
   const x=q[s.rootQ],y=q[s.rootQ+1],z=q[s.rootQ+2],g=s.groundZ,h=s.model.qpos0[s.rootQ+2];
   const balance=retained==='balance',head=balance?(site[3*s.headRef+2]-g)/s.restHead:0;
   const vx=v[s.rootV],vy=v[s.rootV+1],forward=vx*m[0]+vy*m[3],lateral=vx*m[1]+vy*m[4];
   const inv=1/Math.max(.42,Math.hypot(m[0],m[3])),fx=m[0]*inv,fy=m[3]*inv;
   let range=0,high=0;
   for(let i=0;i<2;i++){
     const {foot:j,hand:b,f,map}=this.sides[i],other=this.sides[1-i];
     const sign=1-2*i,a=sign*.152;
     f[0]=1;
     for(let k=1;k<=4;k++){
       const t=(k-1)*.284*h,dz=probe(x+fx*t-fy*a,y+fy*t+fx*a)-g;
       f[k]=clip(dz*1.7);range=Math.max(range,dz);
     }
     const footX=p[j],footY=p[j+1];
     const handX=b>=0?site[b]:x,handY=b>=0?site[b+1]:y,handZ=b>=0?site[b+2]:z;
     f[5]=clip((probe(footX+.18*fx,footY+.18*fy)-p[j+2]+.12)*3);
     f[6]=clip((handZ-probe(handX,handY)-.30)*1.9);
     f[7]=clip((handZ-probe(handX+.275*fx,handY+.275*fy)-.24)*1.9);
     f[8]=unit(load.foot[i]);f[9]=unit(load.foot[1-i]);
     f[10]=unit(load.palm[i]*3.6);f[11]=unit(load.palm[1-i]*3.6);
     f[12]=clip((z-g-h)*3.25);f[13]=clip(m[6]*1.85);f[14]=clip(sign*m[7]*2.75);
     f[15]=clip(v[s.rootV+4]*.59);f[16]=clip(v[s.rootV+3]*sign*.55);
     f[17]=clip(forward-.65);f[18]=clip(lateral*sign*1.65);f[19]=clip(v[s.rootV+2]*1.2);
     f[20]=clip(((footX-x)*fx+(footY-y)*fy)*2.7);
     f[21]=clip((p[j+2]-p[other.foot+2])*3.1);
     f[22]=clip((handX-x)*fx+(handY-y)*fy);
     f[23]=clip(((handY-y)*fx-(handX-x)*fy)*sign*2-.45);
     f[24]=clip(action[map[0]]);f[25]=clip(action[map[1]]);
     f[26]=clip(v[s.jv[map[0]]]*.39);
     f[27]=map[6]>=0?clip(action[map[6]]):0;
     f[28]=map[8]>=0?clip(action[map[8]]):0;
     f[29]=clip(f[10]-f[11]);
     f[30]=clip(f[8]-f[9]);
     f[31]=clip((z-handZ)*1.8);
     if(balance){
       const neck=this.sides[i].neck;
       f[27]=clip((head-.62)*4.2);
       f[28]=neck<0?0:clip(q[s.jq[neck]]*1.9);
       f[29]=clip(v[s.jv[map[4]]]*.6);
       f[30]=clip((p[j+2]-g)*3-.32);
     }
   }
   const horizon=w.length===policySize?.045:w[policySize];
   const gate=balance?unit((horizon-head)*7)*(s.out>0?0:1):
      excitation*(retained?1:unit((range-horizon)*4.6))*unit((z-g-.25*h)/(.25*h))*unit((m[8]+.1)*3)*(s.out>0?0:1);
   for(const {out,f} of this.sides)for(let k=0;k<outputs;k++){
     let u=0;
     if(gate>0)for(let j=0;j<inputs;j++)u+=w[k*inputs+j]*f[j];
     out[k]+=.31*(gate*Math.tanh(u)-out[k]);
     high=Math.max(high,Math.abs(out[k]));
   }
   if(high>.0001)for(let i=0;i<2;i++){
     const {map,out}=this.sides[i];
     for(let k=0;k<outputs;k++){
       const neck=balance&&k===9,j=neck?this.sides[i].neck:map[k];if(j<0)continue;
       let change=out[k];
       if(k===4||k===5||neck){
         if(i===1)continue;
         change=.5*(change+(k===5?-1:1)*this.sides[1].out[k]);
       }
       action[j]=clip(action[j])+(neck?1.1:amplitude[k]*(balance?1.5:1))*change;
     }
   }
   return action;
 }
}

// An optional second learner turns on only in response to actual vertical
// palm force. The decaying pressure estimate is a filtered sensor, not a
// timed sequence. With no loaded palm, the approach is exactly unchanged.
export class PalmResponse {
 constructor(s,strong=false){
    this.strong=strong;
    this.reflex=new Palms(s);
    this.trace=0;
 }
 reset(weights){this.trace=0;this.reflex.reset(weights)}
 modulate(action,probe,load,footing=false){
    if(footing==='balance')return this.reflex.modulate(action,probe,load,1,'balance');
    if(footing){
      // Support height is read from the filtered, measured sole forces.
      const above=unit((this.reflex.s.groundZ-this.reflex.weights[policySize])*17);
      if(footing==='pressure'){
        this.trace=Math.max(.965*this.trace,unit((load.palm[0]+load.palm[1]-.025)*5.8));
        return this.reflex.modulate(action,probe,load,above*this.trace,true);
      }
      return this.reflex.modulate(action,probe,load,above,true);
    }
    const threshold=this.strong?this.reflex.weights[policySize]:.032;
    this.trace=Math.max((this.strong?.973:.955)*this.trace,unit((load.palm[0]+load.palm[1]-threshold)*5.8));
    if(this.trace<1e-6)return action;
    return this.reflex.modulate(action,probe,load,this.trace,this.strong);
 }
}
