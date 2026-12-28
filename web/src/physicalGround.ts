// A grounded near actor still belongs to the articulated solver. Expose its
// current real capsule shapes to the lightweight foot-placement solver.
// No body is frozen or repositioned by this query.
import type { Pack } from './pack.ts';
import type { NearBody, NearGround } from './crowdFlow.ts';

export class PhysicalGround implements NearGround {
  private readonly pack:Pack;
  private readonly pelvis:number;
  private readonly head:number;
  private readonly end:number[];
  private readonly geoms:{offset:number;half:number;r:number;core:boolean}[]=[];
  private readonly points:Float64Array;
  ax=0;ay=0;bx=0;by=0;r=.2;top=0;forecast=0;
  constructor(pack:Pack,i:number){
    this.pack=pack;
    const {sims,mj,model:m}=pack,s=sims[i];
    const bone=(key:string)=>mj.mj_name2id(m,1,key+s.suffix);
    this.pelvis=s.pelvis;this.head=bone('head');
    this.end=[bone('l_foot'),bone('r_foot')].filter(x=>x>=0);
    for(let k=0;k<m.ngeom;k++){
      const b=s.geomBody[k];if(s.bodyRoot[b]!==s.pelvis)continue;
      if(m.geom_type[k]!==2&&m.geom_type[k]!==3)continue;
      const chest=b===bone('chest'),core=b===s.pelvis||chest;
      const r=Number(m.geom_size[3*k]);
      if(core)this.r=Math.max(this.r,Math.min(.43,1.48*r));
      this.geoms.push({offset:3*k,half:m.geom_type[k]===3?Number(m.geom_size[3*k+1]):0,r,core});
    }
    this.points=new Float64Array(this.geoms.length*8);
  }
  get capsules(){return this.points}
  sample(owner:NearBody){
    const {data}=this.pack,p=data.xpos as Float64Array;
    const root=this.pelvis*3,head=this.head*3;
    const previous=owner.ground===this?this.top:0;
    owner.ground=undefined;
    // Walking, kneeling and actively crawling actors keep ordinary clearance.
    if(!this.end.length||p[root+2]>(previous?.50:.44)||p[head+2]>.68)return;
    const centers=data.geom_xpos as Float64Array,mat=data.geom_xmat as Float64Array;
    let k=0,top=0;
    for(const {offset:i,half,r,core} of this.geoms){
      const start=this.points;
      for(let j=0;j<3;j++){
        const d=half*mat[3*i+j*3+2],a=centers[i+j];
        start[k+j]=a-d;start[k+3+j]=2*d;
      }
      const high=centers[i+2]+Math.abs(half*mat[3*i+8])+r;
      if(core)top=Math.max(top,high);
      start[k+6]=r; start[k+7]=1/Math.max(.000001,start[k+3]**2+start[k+4]**2);
      k+=8;
    }
    // Keep the real tread query available while an existing rider steps
    // off. The reach check still refuses new steps above 40 or 48 cm.
    if(top>.585||top<.08)return;
    // The gait responds about a fifth of a second later. Start shifting
    // weight when an existing tread is moving up toward the step limit.
    // Never use an extrapolation for contact, load or shoe height.
    this.forecast=previous?top+Math.min(.10,6*Math.max(0,top-previous-.002)):top;
    this.top=top;
    this.ax=p[head];this.ay=p[head+1];
    let x=0,y=0;
    for(const b of this.end){x+=p[3*b];y+=p[3*b+1]}
    this.bx=.87*x/this.end.length+.13*p[root];
    this.by=.87*y/this.end.length+.13*p[root+1];
    owner.ground=this;
  }
  height(x:number,y:number,c:number,s:number,span:number,width:number,margin:number){
    let high=0;
    const a=this.points;
    for(let k=0;k<a.length;k+=8){
      const r=a[k+6],px=x-a[k],py=y-a[k+1],u=a[k+3],v=a[k+4];
      const t=Math.max(0,Math.min(1,(px*u+py*v)*a[k+7]));
      const dx=px-t*u,dy=py-t*v;
      const d=Math.max(0,Math.abs(dx*c+dy*s)-span)**2+Math.max(0,Math.abs(dy*c-dx*s)-width)**2;
      if(d>=(r+margin)**2)continue;
      const ease=d<r*r?1:1-(Math.sqrt(d)-r)/margin;
      const z=a[k+2]+(u*u+v*v<.001?Math.max(0,a[k+5]):t*a[k+5])+r;
      high=Math.max(high,z*ease*ease*(3-2*ease));
    }
    return high;
  }
}
