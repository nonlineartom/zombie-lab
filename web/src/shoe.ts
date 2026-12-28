// Three visible support patches per foot. Their centres, toe angles and
// heights come from the weighted GLB at the same phases as the step IK.
import {shoeSamples} from './shoeSamples.ts';

const floats=17;
const tables=shoeSamples.map(row=>{
  const t=new Float32Array(row.length+2*floats);
  for(let i=0;i<row.length;i++)t[i]=row[i]*.001;
  t.copyWithin(row.length,0,2*floats);
  return t;
});

type Surface={height(x:number,y:number,c:number,s:number,span:number,width:number,margin:number):number};
export class Shoe {
  private values=new Float32Array(floats);
  private c=0;
  private s=0;
  set(rig:number,phase:number,leg:number,c:number,s:number,base:number){
    const table=tables[rig],n=table.length/(2*floats)-1,t=n*(phase-Math.floor(phase));
    const k=Math.floor(t),a=(2*k+leg)*floats,b=a+2*floats,u=t-k,v=this.values;
    for(let i=0;i<floats;i++)v[i]=table[a+i]+u*(table[b+i]-table[a+i]);
    const scale=1/Math.max(.01,Math.hypot(v[0],v[1]));
    this.c=(c*v[0]-s*v[1])*scale;this.s=(s*v[0]+c*v[1])*scale;
    for(let i=2;i<floats;i+=5){
      const x=v[i],y=v[i+1];
      v[i]=c*x-s*y;v[i+1]=s*x+c*y;
      v[i+2]-=base;
    }
    return this;
  }
  height(surface:Surface,x:number,y:number,margin:number){
    const v=this.values;
    let top=0;
    for(let i=2;i<floats;i+=5){
      const z=surface.height(x+v[i],y+v[i+1],this.c,this.s,v[i+3],v[i+4],margin);
      if(z>0)top=Math.max(top,z-v[i+2]);
    }
    return top;
  }
}
