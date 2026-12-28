// A read-only graph of simultaneous contact loads. An actor may lie on a
// pile without making progress up it. Keep the deck and player out of this
// graph entirely. Only the solver's separate player-contact test can score.
import type { Actor } from './hordeWorld.ts';
import type { Sim } from './sim.ts';

type Contact={base:number;x:number;y:number;z:number;share:number;right:boolean};
type Link={top:number;base:number;x:number;y:number;z:number;share:number;sole:boolean};
export type StackReading={
  depth:number;peak:number;when:number;peakZ:number;time:number;three:number;
  pairs:number;steps:number;walk:number;support:number;loft:number;high:number;
  teenPeak:number;teenFoot:number;both:number;footTime:number;path:Link[];
  teenBases:number[];plants:Contact[];hands:Contact[];palmBases:number[];handTime:number;
};
const blank=():StackReading=>({depth:0,peak:0,when:0,peakZ:0,time:0,three:0,
  pairs:0,steps:0,walk:0,support:0,loft:0,high:0,teenPeak:0,teenFoot:0,both:0,footTime:0,path:[],teenBases:[],plants:[],hands:[],palmBases:[],handTime:0});
export class BodyStack {
  readonly n:number;
  private age:Uint16Array;
  private z:Float64Array;
  private sole:Float64Array;
  private weight:Float64Array;
  private peak:Float64Array;
  private x:Float64Array;
  private y:Float64Array;
  private visited=new Set<number>();
  private steps=new Set<number>();
  private edges:number[][];
  private order:number[];
  private chain:Uint8Array;
  private solePoint:Float64Array;
  private palm: (Contact&{top:number})[]=[];
  private via:Int32Array;
  private hip:Float64Array;
  private reading=blank();
  constructor(n:number){
    const row=()=>new Float64Array(n*n);
    this.n=n;this.age=new Uint16Array(n*n);
    this.x=row();this.y=row();this.z=row();this.sole=row();this.weight=row();this.peak=row();
    this.edges=Array.from({length:n},()=>[]);
    this.order=Array.from({length:n},(_,i)=>i);
    this.chain=new Uint8Array(n*n);this.via=new Int32Array(n*n);
    this.solePoint=new Float64Array(n*n*5);
    this.hip=new Float64Array(n);
  }
  reset(){
    this.age.fill(0);this.visited.clear();this.steps.clear();this.reading=blank();
    for(let i=0;i<this.n;i++)this.order[i]=i;
    this.begin();
  }
  begin(){
    this.palm.length=0;
    this.weight.fill(0);this.sole.fill(0);this.peak.fill(0);
  }
  add(top:number,base:number,upper:string,lower:string,z:number,load:number,x:number,y:number){
    if(z<.10||load<=0||top===base)return;
    // Hand contacts help explain a recovery. They cannot add a body to
    // the stack graph or count as a loaded step.
    if(upper.includes('hand')&&z>.50){
      const right=upper.startsWith('r_');
      const c=this.palm.find(v=>v.top===top&&v.base===base&&v.right===right);
      if(c){
        const f=load/(c.share+load);
        c.x+=(x-c.x)*f;c.y+=(y-c.y)*f;c.z+=(z-c.z)*f;c.share+=load;
      }else this.palm.push({top,base,x,y,z,share:load,right});
      return;
    }
    if(!/foot|shin|thigh|pelvis|chest/.test(upper)||!/head|pelvis|chest|upper_arm|thigh|shin/.test(lower))return;
    const k=top*this.n+base;
    this.weight[k]+=load;
    if(upper.includes('foot')){
      const p=5*k,m=this.solePoint;
      if(this.sole[k]===0||load>m[p]){
        m[p]=load;m[p+1]=x;m[p+2]=y;m[p+3]=z;m[p+4]=+upper.startsWith('r_');
      }
      this.sole[k]+=load;
    }
    if(load>this.peak[k]){
      this.peak[k]=load;this.z[k]=z;this.x[k]=x;this.y[k]=y;
    }
  }
  sample(t:number,actors:Actor[],sims:Sim[]){
    const n=this.n,a=this.reading,h=this.hip;
    a.teenFoot=0;a.plants=[];
    for(let i=0;i<n;i++){
      const s=sims[i];h[i]=Number(s.data.qpos[s.rootQ+2]);this.edges[i].length=0;
    }
    // Require 3 consecutive 50 Hz samples, 15% of the upper body's
    // weight and an actual height difference. A lateral rub cannot qualify.
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const k=i*n+j;
      if(this.weight[k]<.15||h[i]<h[j]+.08){this.age[k]=0;continue}
      if(this.age[k]<3)this.age[k]++;
      if(this.age[k]<3)continue;
      this.edges[i].push(j);this.visited.add(k);
      const rise=h[i]-Number(sims[i].model.qpos0[sims[i].rootQ+2]);
      if(!sims[i].crawler&&actors[i].up){
        a.support=Math.max(a.support,this.z[k]);
        if(this.sole[k]>=.15){
          this.steps.add(k);a.walk+=.02;a.high=Math.max(a.high,this.solePoint[5*k+3]);
          a.loft=Math.max(a.loft,rise);
          if(actors[i].id==='hoodie_teen'){
            a.teenPeak=Math.max(a.teenPeak,rise);a.teenFoot+=this.sole[k];
            if(!a.teenBases.includes(j)){
              a.teenBases=[...a.teenBases,j];
              if(a.palmBases.includes(j))a.palmBases=a.palmBases.filter(p=>p!==j);
            }
            const p=5*k,m=this.solePoint;
            a.plants.push({base:j,share:this.sole[k],x:m[p+1],y:m[p+2],z:m[p+3],right:!!m[p+4]});
          }
        }
      }
    }
    if(a.plants.length){
      a.footTime+=.02;
      // Require different base bodies and different feet. The reported
      // duration is a sum over samples, not necessarily uninterrupted.
      if(a.plants.some(v=>v.right)&&a.plants.some(v=>!v.right))a.both+=.02;
    }
    a.hands=[];
    for(const {top,...contact} of this.palm){
      if(contact.share<.15||actors[top].id!=='hoodie_teen'||!actors[top].up)continue;
      a.hands.push(contact);
      if(a.teenBases.length&&!a.teenBases.includes(contact.base)&&!a.palmBases.includes(contact.base)){
        a.palmBases=[...a.palmBases,contact.base];
      }
    }
    if(a.hands.length)a.handTime+=.02;
    this.order.sort((i,j)=>h[i]-h[j]||i-j);
    // A high contact may exclude the longest path under a neighbour but
    // still admit a lower one. Preserve the best suffix for each edge.
    // Hip ordering makes this a DAG. Only current edges are read.
    let top=-1,depth=0;
    for(const i of this.order)for(const j of this.edges[i]){
      const k=i*n+j;
      let next=-1,d=2;
      for(const child of this.edges[j]){
        const e=j*n+child;
        if(this.z[k]<=this.z[e]+.045)continue;
        const length=this.chain[e]+1;
        if(length>d||length===d&&this.z[e]>this.z[next]){d=length;next=e}
      }
      this.chain[k]=d;this.via[k]=next;
      if(d>depth||d===depth&&this.z[k]>this.z[top]){depth=d;top=k}
    }
    a.pairs=this.visited.size;a.steps=this.steps.size;a.depth=depth;
    if(depth>1)a.time+=.02;
    if(depth>=3)a.three+=.02;
    if(top<0){a.path=[];return}
    const height=this.z[top];
    if(depth>a.peak||(depth===a.peak&&height>a.peakZ)){
      a.peak=depth;a.peakZ=height;a.when=t;
    }
    a.path=[];
    for(let k=top;k>=0;k=this.via[k]){
      const base=k%n,i=(k-base)/n;
      a.path.push({top:i,base,x:this.x[k],y:this.y[k],z:this.z[k],share:this.weight[k],sole:this.sole[k]>=.15});
    }
  }
  stats(){return {...this.reading}}
}
