import type {Motion} from './hordeWorld.ts';

// A short record per observer. Re-express every past sample along the
// *current* line of sight. Turning the observer cannot masquerade as a
// player changing direction. Lose the track at a wall or on replacement.
const memory=12;
export const trailInputs=24+5*memory;
const bound=(x:number)=>Math.min(1,Math.max(-1,x));

export class Trail {
  private readonly records:Float32Array;
  private readonly length:Uint8Array;
  private readonly offset:Uint8Array;
  readonly x=new Float32Array(trailInputs);
  constructor(count:number){
    this.records=new Float32Array(count*memory*4);
    this.length=new Uint8Array(count);
    this.offset=new Uint8Array(count);
  }
  clear(i:number){this.length[i]=this.offset[i]=0}
  read(i:number,p:Motion,u:number,v:number,o:Float32Array){
    if(!o[0]){this.clear(i);return}
    const x=this.x,b=this.records,base=i*memory*4;
    for(let j=0;j<5;j++)x[j]=o[j+1];
    for(let j=0;j<3;j++)x[5+j]=o[21+j];
    for(let j=0;j<16;j++)x[8+j]=o[32+j];
    let z=24;
    for(let j=1;j<=this.length[i];j++){
      const k=base+4*((this.offset[i]+memory-j)%memory);
      const dx=p.x-b[k],dy=p.y-b[k+1];
      x[z++]=bound(.45*(b[k+2]*u+b[k+3]*v));
      x[z++]=bound(.45*(b[k+3]*u-b[k+2]*v));
      x[z++]=bound(2.25*(dx*u+dy*v)/j);
      x[z++]=bound(2.25*(dy*u-dx*v)/j);
      x[z++]=1;
    }
    x.fill(0,z);
    const k=base+4*this.offset[i];
    b[k]=p.x;b[k+1]=p.y;b[k+2]=p.vx;b[k+3]=p.vy;
    this.offset[i]=(this.offset[i]+1)%memory;
    this.length[i]=Math.min(memory,this.length[i]+1);
    return x;
  }
}
