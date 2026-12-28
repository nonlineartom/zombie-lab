// A height field of the final weighted skin, in the local frame of each
// measured fall. Decode once, then transform the two sole queries into
// that frame. No texture fetch, model loading or per-step allocations.
import {knockTiming,segments,knockSides} from './knockPose.ts';
import {grid,cell,skinSamples} from './skinSamples.ts';

const count=segments[1]+1, area=grid*grid, center=(grid-1)*.5;
function decode(){
  const map=new Uint8Array(10*knockSides.length*count*area);
  let j=0;
  for(let base=0;base<map.length;base+=area){
    for(;;){
      const start=skinSamples.charCodeAt(j++)*256+skinSamples.charCodeAt(j++);
      if(start===65535)break;
      const length=skinSamples.charCodeAt(j++);
      if(!length||start+length>area)throw Error('Invalid skin support samples');
      for(let k=0;k<length;k++)map[base+start+k]=skinSamples.charCodeAt(j++);
    }
  }
  if(j!==skinSamples.length)throw Error('Mismatched support sample count');
  return map;
}
const heights=decode();

export class SkinTread {
  x=0;y=0;angle=0;
  private start=-1;
  private u=0;
  private c=1;
  private s=0;

  set(rig:number,age:number,side:number,yaw:number,x:number,y:number){
    this.x=x;this.y=y;this.angle=yaw;
    if(rig===4){this.start=-1;return this}
    const {fall,rest}=knockTiming(rig),frame=Math.max(0,Math.min(1,(age-fall)/rest))*(count-1);
    const j=Math.min(count-2,Math.floor(frame)),direction=side===-1?1:side===1?2:side===2?3:0;
    this.start=(((rig>4?rig-1:rig)*knockSides.length+direction)*count+j)*area;
    this.u=frame-j;
    this.c=Math.cos(yaw);this.s=Math.sin(yaw);
    return this;
  }

  height(x:number,y:number,c:number,s:number,span:number,width:number,margin:number){
    if(this.start<0)return 0;
    const dx=x-this.x,dy=y-this.y;
    const px=(dx*this.c+dy*this.s)/cell+center,py=(dy*this.c-dx*this.s)/cell+center;
    const ux=c*this.c+s*this.s,uy=s*this.c-c*this.s;
    const ex=(Math.abs(ux)*span+Math.abs(uy)*width+margin)/cell;
    const ey=(Math.abs(uy)*span+Math.abs(ux)*width+margin)/cell;
    const lo=Math.max(0,Math.ceil(px-ex)),hi=Math.min(grid-1,Math.floor(px+ex));
    const bot=Math.max(0,Math.ceil(py-ey)),top=Math.min(grid-1,Math.floor(py+ey));
    if(lo>hi||bot>top)return 0;
    const u=this.u,v=1-u,rr=margin*margin;
    let highest=0;
    for(let row=bot;row<=top;row++){
      const iy=(row-py)*cell;
      let k=this.start+row*grid+lo;
      for(let col=lo;col<=hi;col++,k++){
        let z=heights[k]*v+heights[k+area]*u;
        if(z<=highest)continue;
        const ix=(col-px)*cell;
        const a=Math.max(0,Math.abs(ix*ux+iy*uy)-span);
        const b=Math.max(0,Math.abs(iy*ux-ix*uy)-width);
        const d=a*a+b*b;
        if(d>0){
          if(d>=rr)continue;
          const t=1-Math.sqrt(d)/margin;
          z*=t*t*(3-2*t);
        }
        if(z>highest)highest=z;
      }
    }
    return highest*.005;
  }
}
