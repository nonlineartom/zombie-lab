// Read the approach speed before contact projection. This sensor has no
// write access to positions, velocities, network state or random numbers.
type Bodies={count:number,rig:ArrayLike<number>,mobility:ArrayLike<number>};
type Report=(target:number,source:number,t:number,depth:number,weight:number,
             nx:number,ny:number,alignment:number)=>void;
const unit=(x:number)=>Math.max(0,Math.min(1,x));

export class ShoveSensor {
  private f:Bodies;
  private report:Report;
  private incoming:Float32Array;
  private outgoing:Float32Array;
  private u:Float32Array;
  private v:Float32Array;
  private from:Int32Array;
  private depth:Uint8Array;
  time=0;
  constructor(f:Bodies,report:Report){
    this.f=f;this.report=report;
    const n=f.count;
    this.incoming=new Float32Array(n);this.outgoing=new Float32Array(n);
    this.u=new Float32Array(n);this.v=new Float32Array(n);
    this.from=new Int32Array(n);this.depth=new Uint8Array(n);this.reset();
  }
  reset(){
    this.incoming.fill(-100);this.outgoing.fill(-100);
    this.from.fill(-1);this.depth.fill(0);
    this.u.fill(0);this.v.fill(0);this.time=0;
  }
  forget(i:number){
    this.incoming[i]=this.outgoing[i]=-100;this.from[i]=-1;
    this.u[i]=this.v[i]=this.depth[i]=0;
    // Changing residents makes a returning contact a different pair.
    for(let j=0;j<this.from.length;j++)if(this.from[j]===i)this.from[j]=-1;
  }
  pair=(i:number,j:number,nx:number,ny:number,speed:number,toward:number)=>{
    const {time:t,f,incoming,outgoing,from,depth,u,v}=this;
    const reverse=speed-toward;
    if(reverse>toward){const k=i;i=j;j=k;nx=-nx;ny=-ny;toward=reverse}
    if(toward<.29||toward-speed<-.18||t-outgoing[j]<.34||t-incoming[i]<.36)return;
    if(f.rig[i]===4||f.rig[j]===4||f.mobility[i]<.8||f.mobility[j]<.8)return;
    const weight=unit((toward-.16)*1.7)*unit((speed-.09)*1.85);
    if(weight<.105)return;
    const dot=u[j]*nx+v[j]*ny,age=t-incoming[j];
    const linked=from[j]!==i&&age>.036&&age<1.45&&dot>.26;
    depth[i]=linked?Math.min(15,depth[j]+1):1;
    this.report(i,j,t,depth[i],weight,nx,ny,dot);
    outgoing[j]=incoming[i]=t;from[i]=j;u[i]=nx;v[i]=ny;
  };
}

type Route={slots:number[],t:number};
export type ShoveReading={links:number,peak:number,route?:Route};

// Publish a short-lived trail only for distinct walkers across two or more
// separate impacts. The line shows sequence, not a claim of causality.
export class LiveShoves {
  readonly sensor:ShoveSensor;
  private prior:(Route|undefined)[]=[];
  private route?:Route;
  private links=0;
  private peak=0;
  constructor(f:Bodies){
    this.sensor=new ShoveSensor(f,(i,j,t,depth)=>{
      const before=this.prior[j];
      const slots=depth>1&&before&&before.slots.length===depth&&
        t-before.t>.036&&t-before.t<1.45&&!before.slots.includes(i)
        ?[...before.slots,i]:[j,i];
      const next=this.prior[i]={slots,t};
      if(slots.length<3)return;
      this.links++;this.peak=Math.max(this.peak,slots.length-1);
      if(!this.route||t-this.route.t>.85||slots.length>=this.route.slots.length)this.route=next;
    });
  }
  forget(i:number){
    this.sensor.forget(i);
    if(this.route?.slots.includes(i))this.route=undefined;
    for(let j=0;j<this.prior.length;j++)if(this.prior[j]?.slots.includes(i))this.prior[j]=undefined;
  }
  reset(){
    this.sensor.reset();this.prior.length=0;this.links=this.peak=0;this.route=undefined;
  }
  read():ShoveReading{
    const show=this.route&&this.sensor.time-this.route.t<=1.65;
    return {links:this.links,peak:this.peak,route:show?this.route:undefined};
  }
}
