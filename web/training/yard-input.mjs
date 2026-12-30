// Pre-recorded-style *commands*, specified before any of the candidate
// models run. Same buttons on the same ticks, even if a shove or a grip
// changes which body the player reaches. All clips start on the fixed yard.
import {random} from './interaction-rollout.mjs';
export const patterns=['ramp','sidestep','charge','turn','hold'];
export function controls(pattern,seed,player){
  if(!patterns.includes(pattern))throw Error('Unknown movement test '+pattern);
  const rng=random(seed^0x5735418),mirror=rng()<.5?-1:1;
  const tempo=.86+.24*rng(),wait=.14+.55*rng();
  const spec={
    // Sprint up the inspection lane, check the exit, reverse.
    ramp:[[.92,1,0,1],[.63,1,0],[.35,0,1],[3.15,-1,0],[1.08,0,-1],[1.2,0,1]],
    // Duck behind the end of a barrier and double back.
    sidestep:[[.88,-1,0],[1.6,0,1],[.54,-1,1],[1.45,0,-1],[.88,1,-1],[1.4,1,0]],
    // Rush the pack, break sideways and come around.
    charge:[[.78,-1,0,1],[.32,0,0],[1.47,0,-1],[1.4,0,1],[.75,1,0,1],[.72,-1,0]],
    // Short changes in direction followed by a backward sprint.
    turn:[[.72,0,-1],[1.37,0,1],[1.2,0,-1],[.48,1,0],[.86,-1,0,1],[1.88,1,0]],
    // Hold ground. Tap the guard or shove at clocked intervals below.
    hold:[[2.8,0,0],[.55,-1,0],[.53,1,0],[1.84,0,0]],
  }[pattern];
  const duration=spec.reduce((s,[seconds])=>s+seconds,0);
  const phase=Math.floor(37*rng());
  return (tick,guard)=>{
    let t=(tick/50-wait)/tempo;
    let vx=0,vy=0;
    if(t>=0){
      t%=duration;
      for(const [span,x,y,sprint] of spec){
        if(t>=span){t-=span;continue}
        const scale=(sprint?player.run_speed:player.walk_speed)/Math.max(1,Math.hypot(x,y));
        vx=x*scale;vy=mirror*y*scale;
        break;
      }
    }
    // The defender does not see future strikes. A fixed schedule is
    // purposely distinct from the head-to-head learned guard.
    const key=(tick+phase)%117;
    return {vx,vy,parry:!!guard&&(key===19||key===55),shove:!!guard&&key===98};
  };
}
