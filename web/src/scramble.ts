import type { Sim } from './sim.ts';
import type { Horde } from './hordeWorld.ts';

export type ScrambleProbe = (x:number,y:number)=>number;

// Bilateral local terrain correction for an existing walking policy. The output
// is still an ordinary action passed to Sim.stir and Sim.setAction. Reads only
// the current sensors, the current network action and local terrain height.
const unit=(x:number)=>Math.min(1,Math.max(0,x)),signed=(x:number)=>Math.min(1,Math.max(-1,x));
const output=['hip_y','knee','ankle_y','hip_x','lumbar_y'],scale=[.59,.60,.49,.22,.31];
export const features=24, scrambleSize=output.length*features;
function bind(s:Sim){
  const id=(k:number,name:string)=>s.mj.mj_name2id(s.model,k,name+s.suffix);
  const actions=Array.from({length:s.nAct},(_,j)=>{
    const n=s.mj.mj_id2name(s.model,19,s.firstMotor+j)!.slice(2).replace(s.suffix,'');
    return {j,side:n.startsWith('l_')?0:n.startsWith('r_')?1:-1,k:output.indexOf(n.replace(/^[lr]_/,''))};
  }).filter(x=>x.k>=0);
  const legs=['l_','r_'].map((name,side)=>{
    const hip=actions.find(e=>e.side===side&&e.k===0)!.j;
    const knee=actions.find(e=>e.side===side&&e.k===1)!.j;
    const foot=id(1,name+'foot');
    const heel=s.touchNames.indexOf('s_'+name+'heel'),toe=s.touchNames.indexOf('s_'+name+'toe');
    if(foot<0||heel<0||toe<0)throw Error('Missing walking sensors');
    return {hip,knee,foot:foot*3,heel:s.firstTouch+heel,toe:s.firstTouch+toe,out:new Float64Array(output.length),e:new Float64Array(6)};
  });
  return {s,actions,legs};
}
export class Scramble {
  private input=new Float64Array(features);
  private weights:readonly number[]=[];
  private binding?:ReturnType<typeof bind>;
  constructor(weights:readonly number[]){this.reset(weights)}
  reset(weights=this.weights){
    if(![scrambleSize,scrambleSize+1].includes(weights.length)||!weights.every(Number.isFinite))throw Error('Expected 120 motor coefficients and an optional support threshold');
    this.weights=weights;
    for(const leg of this.binding?.legs??[])leg.out.fill(0);
  }
  modulate(s:Sim,action:Float32Array,probe?:ScrambleProbe){
    if(s.crawler||!probe)return action;
    if(this.binding?.s!==s)this.binding=bind(s);
    const {actions,legs}=this.binding;
    const q=s.data.qpos as Float64Array,v=s.data.qvel as Float64Array;
    const p=s.data.xpos as Float64Array,t=s.data.sensordata as Float64Array;
    const x=q[s.rootQ],y=q[s.rootQ+1],g=s.groundZ,h=Number(s.model.qpos0[s.rootQ+2]),z=q[s.rootQ+2]-g;
    const m=s.pelvisR(),vx=v[s.rootV],vy=v[s.rootV+1],vz=v[s.rootV+2];
    const fore=vx*m[0]+vy*m[3],lateral=vx*m[1]+vy*m[4],bw=9.81*s.totalMass;
    const ready=s.out>0?0:unit((z/h-.49)*4)*unit((m[8]-.30)*3);
    // Optional extra learned support-height threshold. Ties a specialist
    // to measured foot loading above the base floor, never to time or a waypoint.
    const elevated=this.weights.length===scrambleSize?1:unit((g-this.weights[scrambleSize])*20);
    let range=0,high=0;
    if(ready&&elevated)for(let i=0;i<2;i++){
      const a=legs[i],e=a.e,side=(1-2*i)*.135*h;
      const cx=x+m[1]*side,cy=y+m[4]*side;
      for(let j=0;j<6;j++){
        const f=(j-1)*.181*h;
        const dz=(j===0?probe(p[a.foot]+m[0]*.13,p[a.foot+1]+m[3]*.13):probe(cx+m[0]*f,cy+m[3]*f))-g;
        e[j]=signed(dz*3.6);
        range=Math.max(range,Math.abs(dz));
      }
    }
    const gate=ready*unit((range-.022)*8)*elevated;
    for(let i=0;i<2;i++){
      const a=legs[i],b=legs[1-i],j=a.foot,sign=1-i*2;
      if(!gate){for(let k=0;k<output.length;k++){a.out[k]*=.68;high=Math.max(high,Math.abs(a.out[k]))}continue}
      // The same terrain, load, balance and motor features are mirrored for each leg.
      const f=this.input,dx=p[j]-x,dy=p[j+1]-y;
      f[0]=1;
      for(let u=0;u<6;u++)f[1+u]=a.e[u];
      f[7]=signed(a.e[3]-b.e[3]);
      f[8]=signed((p[j+2]-g-.15)*5);
      f[9]=signed((p[j+2]-p[b.foot+2])*4);
      f[10]=signed((dx*m[0]+dy*m[3])*2.7);
      f[11]=signed((z-h)*4);
      f[12]=unit((t[a.heel]+t[a.toe])/bw);
      f[13]=unit((t[b.heel]+t[b.toe])/bw);
      f[14]=signed((t[a.toe]-t[a.heel])/bw);
      f[15]=signed(fore-.9);
      f[16]=signed(vz*1.65);
      f[17]=signed(v[s.rootV+4]*.44);
      f[18]=signed(m[6]*3.1);
      f[19]=signed(m[7]*3.1*sign);
      f[20]=signed(lateral*2*sign);
      f[21]=signed(v[s.jv[a.hip]]*.41);
      f[22]=signed(action[a.hip]);
      f[23]=signed(action[a.knee]);
      for(let k=0;k<output.length;k++){
        let u=0;
        for(let l=0;l<features;l++)u+=this.weights[k*features+l]*f[l];
        a.out[k]+=.32*(gate*Math.tanh(u)-a.out[k]);
        high=Math.max(high,Math.abs(a.out[k]));
      }
    }
    if(high>.0001)for(const {j,side,k} of actions){
      const delta=side<0?.5*(legs[0].out[k]+legs[1].out[k]):legs[side].out[k];
      action[j]=signed(action[j])+scale[k]*delta;
    }
    return action;
  }
}

// Vertical range queries read the actual, unpowered collision capsules.
// Each result is the highest vertical ray intersection with a swept sphere.
// The first actor is the only walker. The rest can still move under load.
export function scrambleProbe(h:Pick<Horde,'pack'>,height:number):ScrambleProbe{
  const {sims,model:m,data}=h.pack,s=sims[0],sz=m.geom_size as Float64Array;
  const shapes:{i:number;j:number;rr:number;l:number;r:number}[]=[];
  for(let k=0;k<m.ngeom;k++){
    const root=s.bodyRoot[s.geomBody[k]];
    if(sims.findIndex(body=>body.pelvis===root)<=0)continue;
    const r=sz[3*k],l=sz[3*k+1];
    shapes.push({i:3*k,j:9*k,rr:r*r,l,r:r+l});
  }
  return (x,y)=>{
    const pos=data.geom_xpos as Float64Array,mat=data.geom_xmat as Float64Array;
    let high=x>=0&&x<=3.6&&Math.abs(y)<2.3?height:0;
    for(let k=0;k<shapes.length;k++){
      const {i,j,rr,r,l}=shapes[k],a=x-pos[i],b=y-pos[i+1];
      if(a*a+b*b>r*r||pos[i+2]+r<high)continue;
      const u=mat[j+2],v=mat[j+5],w=mat[j+8],d=u*u+v*v;
      const t=d>1e-14?(u*a+v*b)/d:0;
      const gap=rr-(a-t*u)**2-(b-t*v)**2;
      if(gap<0)continue;
      const along=d>1e-14?Math.max(-l,Math.min(l,t+w*Math.sqrt(gap/(d*(d+w*w))))):Math.sign(w)*l;
      const q=rr-(a-along*u)**2-(b-along*v)**2;
      if(q>=0)high=Math.max(high,pos[i+2]+w*along+Math.sqrt(q));
    }
    return high;
  };
}
