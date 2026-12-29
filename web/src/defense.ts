// Shared linear heads for Q / E, with idle as the reference logit. Trained
// offline against the unmodified interaction solver by defense-search.mjs.
import type { Interaction } from './interaction.ts';
import type { Manual } from './hordeWorld.ts';

const INPUTS=10;
export const defenseSize=2*INPUTS;
export const defenseWeights:readonly number[] = [
  1.021392025101051,1.1435037393000258,0.059413184133604635,0.42029402966825324,-0.7795496078174377,1.2227274484786517,-2.0483859273883915,1.5693231575607607,0.8516586402388099,0.423019795243824,
  0.7904337623489905,1.8984515091158483,-0.062371771054552196,0.5299204821598078,-0.675063655878584,1.2324593729352444,-2.148540434573476,1.369886800404787,0.6121669778810782,0.34428408803717314,
];
const unit=(x:number)=>Math.max(-1,Math.min(1,x));

export class DefensePolicy {
  private fight:Interaction;
  private weights:readonly number[];
  private channels:{g:number;body:number;r:number;half:number;head:boolean}[][];
  private x=new Float64Array(INPUTS);

  constructor(fight:Interaction,weights:readonly number[]=defenseWeights){
    if(weights.length!==defenseSize||!weights.every(Number.isFinite))throw Error('Invalid defense policy');
    this.fight=fight;
    this.weights=weights;
    const {mj,model,sims}=fight.pack;
    this.channels=sims.map(s=>['l_hand','r_hand','head','head2'].flatMap(name=>{
      const g=mj.mj_name2id(model,5,name+s.suffix);
      if(g<0)return [];
      const head=name.startsWith('head'),body=s.geomBody[g],r=Number(model.geom_size[3*g]);
      return [{g,body,r,half:head?0:Number(model.geom_size[3*g+1]),head}];
    }));
  }

  /** Read only the current pose, relative motion and player contact. The
   * cooldown masks unavailable controls. The policy cannot pick a target,
   * apply force, issue movement, or change which collision wins. */
  choose(actors:readonly {touching:boolean}[]):Manual {
    const stats=this.fight.stats();
    if(stats.ready>0)return null;
    const {data:d,sims}=this.fight.pack,p=sims[0].playerBody;
    const pos=d.xpos as Float64Array,gpos=d.geom_xpos as Float64Array,
      rot=d.geom_xmat as Float64Array,v=d.cvel as Float64Array,com=d.subtree_com as Float64Array;
    const px=pos[3*p],py=pos[3*p+1],pz=pos[3*p+2],w=this.weights,x=this.x;
    let best=1,action=0;
    for(let i=0;i<sims.length;i++){
      const root=sims[i].pelvis,ox=pos[3*root]-px,oy=pos[3*root+1]-py;
      if(ox*ox+oy*oy>6.25)continue;
      const reach=unit(1.4-Math.hypot(ox,oy));
      for(const {g,body,r,half,head} of this.channels[i]){
        // Closest point along the hand capsule's projected axis. Keep
        // vertical clearance so a hand below the cylinder is less urgent.
        const u=3*g,m=9*g,a=rot[m+2],b=rot[m+5],cx=gpos[u]-px,cy=gpos[u+1]-py;
        const t=half?Math.min(half,Math.max(-half,-(cx*a+cy*b)/Math.max(.00001,a*a+b*b))):0;
        const dx=cx+t*a,dy=cy+t*b,z=gpos[u+2]+t*rot[m+8]-pz;
        const dist=Math.max(.001,Math.hypot(dx,dy));
        // The solver player is a 22 cm radius cylinder spanning 15–170 cm.
        const gap=Math.max(0,Math.hypot(Math.max(0,dist-.22),Math.max(0,.15-z,z-1.7))-r);
        // MuJoCo cvel is world-space, about the root's subtree centre of mass.
        const o=6*body,h=3*root,rx=px+dx-com[h],ry=py+dy-com[h+1],rz=pz+z-com[h+2];
        const vx=v[o+3]+v[o+1]*rz-v[o+2]*ry-v[6*p+3];
        const vy=v[o+4]+v[o+2]*rx-v[o]*rz-v[6*p+4];
        const nx=dx/dist,ny=dy/dist,near=1/(1+12*gap);
        x[0]=near;
        x[1]=unit(-(vx*nx+vy*ny)*.45);
        x[2]=Math.abs(unit((vx*ny-vy*nx)*.4));
        x[3]=unit(z-1);
        x[4]=reach;
        x[5]=Number(head);
        x[6]=head?-(rot[m]*nx+rot[m+3]*ny):0;
        x[7]=Number(actors[i].touching);
        x[8]=Number(stats.grips>0);
        x[9]=unit(-((v[root*6+3]-v[p*6+3])*nx+(v[root*6+4]-v[p*6+4])*ny)*.6);
        let q=0,e=0;
        for(let j=0;j<INPUTS;j++){q+=w[j]*x[j];e+=w[j+INPUTS]*x[j]}
        // Pool over effectors and actors. A common proximity factor
        // attenuates evidence from distant limbs and sets an idle margin.
        if(q*near>best){action=1;best=q*near}
        if(e*near>best){action=2;best=e*near}
      }
    }
    return action?{vx:0,vy:0,assist:true,parry:action===1,shove:action===2}:null;
  }
}
