// Bound the time we can repay after a cluster of expensive contact solves.
// We never skip a 20 ms physics tick. At most a sixth of one display interval
// is added, and only while two or more future poses are already available.
// No saved time crosses a restart, pause, slow-motion change or manual input.
export class FlowClock {
  private late=0;
  reset(){this.late=0}
  advance(dt:number,queued:number,enabled:boolean){
    if(!enabled){this.reset();return dt}
    const repay=queued>=2?Math.min(this.late,dt/6):0;
    this.late-=repay;
    return dt+repay;
  }
  bound(left:number,enabled:boolean){
    if(enabled&&left>.02)this.late=Math.min(.18,this.late+left-.02);
    return Math.min(.02,left);
  }
}

