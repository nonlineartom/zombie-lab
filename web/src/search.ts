import {groundZ,HX,HY} from './arena.ts';
import {SearchMap,offsets,searchInputs,searchCells} from './searchMap.ts';
import type {SwarmFlock} from './swarmFlock.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Rect} from './crowdFlow.ts';

const first=64,last=48,outputs=2+searchCells;
export const searchSize=(searchInputs+1)*first+(first+1)*last+(last+1)*outputs;

// One shared scratch space per world. Decode a continuous offset and the
// expected location under a distribution over exits, in observer coordinates.
export class SearchNet {
  private readonly w:Float32Array;
  private readonly a=new Float32Array(first);
  private readonly b=new Float32Array(last);
  private readonly y=new Float32Array(outputs);
  along=0;
  side=0;
  cell=0;
  peak=0;
  constructor(weights:readonly number[]){
    this.w=Float32Array.from(weights);
    if(this.w.length!==searchSize||!this.w.every(Number.isFinite))throw Error('Invalid search model');
  }
  private layer(x:Float32Array,y:Float32Array,k:number,linear=false){
    const bias=k+x.length*y.length;
    for(let i=0;i<y.length;i++){
      let s=this.w[bias+i];
      for(let j=0;j<x.length;j++)s+=this.w[k++]*x[j];
      y[i]=linear?s:Math.tanh(s);
    }
    return bias+y.length;
  }
  predict(x:Float32Array){
    if(x.length!==searchInputs)throw Error('Invalid search observation');
    let k=this.layer(x,this.a,0);
    k=this.layer(this.a,this.b,k);
    const y=this.y;
    this.layer(this.b,y,k,true);
    let best=2;
    for(let j=3;j<y.length;j++)if(y[j]>y[best])best=j;
    this.cell=best-2;
    let a=0,b=0,n=0;
    k=2;
    for(const f of offsets)for(const s of offsets){
      const v=Math.exp(y[k++]-y[best]);
      a+=v*f;b+=v*s;n+=v;
    }
    this.along=.55*y[0]+.45*a/n;
    this.side=.55*y[1]+.45*b/n;
    this.peak=1/n;
  }
}

export interface Estimate extends Motion {ground:number;age:number;kind:number}
const bound=(x:number,edge:number)=>Math.min(edge-.38,Math.max(.38-edge,x));

// 0 visible, 1 following a report, 2 no report left. Never write a guess
// back into the flock. A hallucination should not propagate down the line.
export class Search {
  private readonly net?:SearchNet;
  private readonly map:SearchMap;
  private readonly district:boolean;
  private readonly reports:Estimate[];
  constructor(count:number,blocks:readonly Rect[],half:number,weights?:readonly number[]){
    this.map=new SearchMap(blocks,half||HX,half||HY);
    this.district=!!half;
    if(weights)this.net=new SearchNet(weights);
    this.reports=Array.from({length:count},()=>({x:0,y:0,ground:0,vx:0,vy:0,age:99,kind:2}));
  }
  clear(i:number,a?:Actor,yaw=0){
    const t=this.reports[i];
    t.kind=2;t.age=99;t.vx=t.vy=0;
    this.position(t,a?a.x+3*Math.cos(yaw):0,a?a.y+3*Math.sin(yaw):0);
  }
  private position(t:Estimate,x:number,y:number){
    t.x=bound(x,this.map.width);t.y=bound(y,this.map.height);
    t.ground=this.district?0:groundZ(t.x,t.y);
  }
  private remember(t:Estimate,i:number,f:SwarmFlock,age:number){
    t.age=age;t.kind=1;
    const fading=Math.max(0,1-age/2);
    t.vx=f.trackX[i]*fading;t.vy=f.trackY[i]*fading;
    this.position(t,f.goalX[i],f.goalY[i]);
  }
  // Full update at 5 Hz, with no access to the hidden player.
  sample(i:number,a:Actor,yaw:number,f:SwarmFlock){
    const t=this.reports[i];
    if(f.seen[i]||a.touching){t.kind=0;return}
    if(f.confidence[i]===0){
      if(!f.searchX[i]&&!f.searchY[i])this.clear(i,a,yaw);
      else{
        t.kind=2;t.age=99;t.vx=t.vy=0;
        this.position(t,f.goalX[i],f.goalY[i]);
      }
      return;
    }
    this.remember(t,i,f,f.age[i]);
    if(!this.net)return;
    this.net.predict(this.map.read(i,a,yaw,f));
    const {u,v}=this.map,{along,side}=this.net;
    this.position(t,f.goalX[i]+u*along-v*side,f.goalY[i]+v*along+u*side);
  }
  // At motor frequency only a visibility test is allowed to use the
  // player's position. Losing sight immediately shuts off direct pursuit.
  guard(i:number,a:Actor,yaw:number,f:SwarmFlock,p:Motion,elapsed:number){
    const t=this.reports[i];
    if(a.touching){t.kind=0;return}
    if(t.kind||f.canSee(i,a.x,a.y,yaw,p.x,p.y))return;
    if(f.confidence[i])this.remember(t,i,f,f.age[i]+elapsed);
    else this.clear(i,a,yaw);
  }
  target(i:number){
    const t=this.reports[i];
    return t.kind?t:undefined;
  }
  snapshot(){
    const out=new Float32Array(5*this.reports.length);
    for(let i=0;i<this.reports.length;i++){
      const t=this.reports[i],k=i*5;
      if(!t.kind)continue;
      out[k]=t.x;out[k+1]=t.y;out[k+2]=t.ground;out[k+3]=t.kind;out[k+4]=t.age;
    }
    return out;
  }
}
