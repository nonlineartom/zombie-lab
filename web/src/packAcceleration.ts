// Measurement only. Sample at 5 Hz from completed travel steps and
// invalidate an outgoing walker before its replacement can inherit speed.
export class PackAcceleration{
  readonly rising:Uint8Array;
  private readonly valid:Uint8Array;
  private readonly x:Float32Array;
  private readonly y:Float32Array;
  private readonly speed:Float32Array;
  private cursor=0;
  constructor(n:number){
    this.rising=new Uint8Array(n);this.valid=new Uint8Array(n);
    this.x=new Float32Array(n);this.y=new Float32Array(n);this.speed=new Float32Array(n*4);
  }
  reset(){
    this.valid.fill(0);this.rising.fill(0);this.cursor=0;
  }
  forget(i:number){this.valid[i]=this.rising[i]=0}
  sample(x:ArrayLike<number>,y:ArrayLike<number>,px:number,py:number,down?:ArrayLike<number>){
    const n=this.valid.length,k=this.cursor*n;
    for(let i=0;i<n;i++){
      if(down&&down[i]>=0){this.forget(i);continue}
      const old=this.valid[i];
      if(old){
        const ax=this.x[i],ay=this.y[i],vx=5*(x[i]-ax),vy=5*(y[i]-ay);
        const dx=px-ax,dy=py-ay,r=Math.max(.01,Math.hypot(dx,dy));
        const speed=Math.hypot(vx,vy);
        this.rising[i]=+(old>=5&&speed>.48&&speed-this.speed[k+i]>.2&&(vx*dx+vy*dy)/r>.27);
        this.speed[k+i]=speed;
      }
      this.x[i]=x[i];this.y[i]=y[i];
      this.valid[i]=Math.min(5,old+1);
    }
    this.cursor=(this.cursor+1)%4;
    return this.rising;
  }
}
