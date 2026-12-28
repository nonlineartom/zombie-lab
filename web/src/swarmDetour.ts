// Read-only observer for a fixed camera with promotions disabled. Every
// member is a reduced index chosen from the initial positions, once.
// Positive means +Y around a container or +X around a horizontal barrier.
// The actor's centre must pass a real end and then the player-facing plane.
import type { Rect } from './crowdFlow.ts';
type Positions=ArrayLike<number>;
export class SwarmDetour {
  readonly block:Rect;
  readonly horizontal:boolean;
  readonly member:number[]=[];
  side=new Int8Array(0);
  through=new Uint8Array(0);
  positive=0;
  negative=0;
  private direction=0;
  private prevX=new Float64Array(0);
  private prevY=new Float64Array(0);

  constructor(block:Rect){this.block=block;this.horizontal=block.w>block.d}

  reset(x:Positions,y:Positions,playerX:number,playerY:number){
    const b=this.block,h=this.horizontal;
    const w=.5*(h?b.d:b.w),d=.5*(h?b.w:b.d);
    const normal=h?b.y:b.x,along=h?b.x:b.y;
    if(h){[x,y]=[y,x];[playerX,playerY]=[playerY,playerX]}
    this.member.length=this.positive=this.negative=0;
    if(x.length!==y.length)throw Error('Mismatched position counts');
    if(this.side.length!==x.length){
      this.side=new Int8Array(x.length);this.through=new Uint8Array(x.length);
    }else{this.side.fill(0);this.through.fill(0)}
    this.direction=Math.sign(playerX-normal);
    if(Math.abs(playerX-normal)<=w)return;
    const dir=this.direction;
    for(let i=0;i<x.length;i++){
      const depth=dir*(normal-x[i])-w;
      // Eight metres outside the far face, between its two ends.
      if(depth<0||depth>8||Math.abs(y[i]-along)>d)continue;
      // Both the starting point and the projected far-face intersection
      // must lie between the ends. Tangent rays do not count as blocked.
      const blend=depth/(dir*(playerX-x[i]));
      if(Math.abs(y[i]+blend*(playerY-y[i])-along)>=d)continue;
      this.member.push(i);
    }
    this.prevX=new Float64Array(this.member.length);
    this.prevY=new Float64Array(this.member.length);
    for(let j=0;j<this.member.length;j++){
      const i=this.member[j];
      this.prevX[j]=dir*(x[i]-normal);
      this.prevY[j]=y[i]-along;
    }
  }

  sample(x:Positions,y:Positions){
    const {block:b,horizontal:h,member,side,through,prevX,prevY}=this;
    const w=.5*(h?b.d:b.w),d=.5*(h?b.w:b.d);
    const normal=h?b.y:b.x,along=h?b.x:b.y;
    if(h){const tmp=x;x=y;y=tmp}
    for(let j=0;j<member.length;j++){
      const i=member[j];
      if(through[i])continue;
      const u=this.direction*(x[i]-normal),v=y[i]-along;
      if(u<0)side[i]=0;
      else if(prevX[j]<0){
        // Use the observed crossing, not a later position beside the wall.
        const intersect=prevY[j]-prevX[j]*(v-prevY[j])/(u-prevX[j]);
        if(Math.abs(intersect)>d)side[i]=Math.sign(intersect);
      }
      if(side[i]&&u>w){
        through[i]=1;
        if(side[i]>0)this.positive++;else this.negative++;
      }
      prevX[j]=u;prevY[j]=v;
    }
  }
}
