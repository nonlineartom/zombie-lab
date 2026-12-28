// Shared local arm and trunk residual. Surface height samples extend beyond
// the foot corridor to either side and measure the current hand's clearance.
// The policy sees no global coordinates, level index, target pose or clock.
const unit=x=>Math.max(0,Math.min(1,x)),clip=x=>Math.max(-1,Math.min(1,x));
export const senses=24,axes=6,size=senses*axes;
const mult=[1.28,.62,1.24,.54,.36,.22];
export class Flank {
 constructor(palm){
   this.s=palm.s;
   this.head=3*this.s.mj.mj_name2id(this.s.model,6,'head_ref'+this.s.suffix);
   this.sides=palm.sides.map(({map:m,hand})=>({
     indices:[m[6],m[7],m[8],m[9],m[4],m[5]],hand,obs:new Float64Array(senses),out:new Float64Array(axes),
     surface:0,demand:0
   }));
   this.reset([]);
 }
 reset(weights){
   if(weights.length&&(!(weights.length===size)||!weights.every(Number.isFinite)))throw Error('Invalid flank weights');
   this.weights=weights;this.quiet=true;
   for(const side of this.sides)side.out.fill(0);
 }
 sense(probe){
   const s=this.s,d=s.data,q=d.qpos,r=s.rootQ,m=s.pelvisR();
   const x=q[r],y=q[r+1],g=s.groundZ,len=1/Math.max(.5,Math.hypot(m[0],m[3])),fx=m[0]*len,fy=m[3]*len;
   let active=false;
   for(let i=0;i<2;i++){
     const side=this.sides[i],f=side.obs,sign=1-2*i;
     let high=0;
     for(let j=0;j<6;j++){
       const along=(j%3)*.31-.075,across=sign*(j<3?.25:.445);
       const delta=probe(x+fx*along-fy*across,y+fy*along+fx*across)-g;
       f[1+j]=clip((delta-.25)*2);
       high=Math.max(high,delta);
     }
     side.surface=g+high;
     side.demand=unit((high-.29)*4);
     active ||= side.demand>0;
   }
   return active;
 }
 modulate(action,probe,load){
   const w=this.weights;
   if(!w.length||!this.sense(probe)&&this.quiet)return action;
   const s=this.s,d=s.data,q=d.qpos,v=d.qvel,p=d.site_xpos,m=s.pelvisR(),r=s.rootQ,l=s.rootV;
   const x=q[r],y=q[r+1],z=q[r+2],g=s.groundZ,vx=v[l],vy=v[l+1];
   const forward=vx*m[0]+vy*m[3],across=vx*m[1]+vy*m[4];
   let high=0;
   for(let i=0;i<2;i++){
     const {indices,hand:j,obs:f,out,surface,demand}=this.sides[i],sign=1-2*i;
     f[0]=1;
     f[7]=clip((p[j+2]-surface-.14)*3.2);
     f[8]=clip((z-surface-.27)*2.8);
     f[9]=clip(((p[j]-x)*m[0]+(p[j+1]-y)*m[3]) * 2.15);
     f[10]=clip((((p[j]-x)*m[1]+(p[j+1]-y)*m[4])*sign-.29)*3.3);
     f[11]=unit(load.palm[i]*4.8);f[12]=unit(load.palm[1-i]*4.8);
     f[13]=clip(load.foot[i]-load.foot[1-i]);f[14]=clip((p[this.head+2]-g-1.36)*2);
     f[15]=clip(m[6]*2.7);f[16]=clip(sign*m[7]*3.25);
     f[17]=clip(forward-.58);f[18]=clip(across*sign*1.5);f[19]=clip(v[l+2]*1.42);
     f[20]=clip(v[l+4]*.53);f[21]=clip(action[indices[0]]);
     f[22]=clip(action[indices[2]]);f[23]=clip((z-g-.85)*3.2);
     const k=demand*(s.out>0?0:1)*unit((z-g-.25)*2.7)*unit((m[8]+.08)*2.1);
     for(let a=0;a<axes;a++){
       let u=0;
       if(k)for(let j=0;j<senses;j++)u+=w[a*senses+j]*f[j];
       out[a]+=.37*(k*Math.tanh(u)-out[a]);
       high=Math.max(high,Math.abs(out[a]));
     }
   }
   this.quiet=high<1e-5;
   if(this.quiet)return action;
   for(let i=0;i<2;i++){
     const {out,indices}=this.sides[i];
     for(let k=0;k<(i?4:axes);k++){
       const j=indices[k];if(j<0)continue;
       const correction=k<4?out[k]:clip(out[k]+(k===4?1:-1)*this.sides[1].out[k]);
       action[j]=clip(action[j])+mult[k]*correction;
     }
   }
   return action;
 }
}
