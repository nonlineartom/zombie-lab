import type { Traits } from './traits.ts';

// A run has stable individuals. Drawing here must not shift the horde's
// random stream for placement, pursuit, stops, or recovery.
function unit(seed:number, slot:number, channel:number){
  let v=seed ^ Math.imul(slot+1,0x9e3779b1) ^ Math.imul(channel+1,0x7f4a7c15);
  v=Math.imul(v^(v>>>16),0x7feb352d);
  v=Math.imul(v^(v>>>15),0x846ca68b);
  return ((v^(v>>>16))>>>0)/4294967296;
}

/** At yard reset, before Traits.apply(). Reduce available torque by a
 * fraction of each limb's trained margin. An absent or already exhausted
 * limb stays that way. A stronger side stays stronger. The character still
 * sets the ceiling on muscle torque and gets its original recovery law. */
export function varyIndividual(traits:Traits,seed:number,slot:number){
  traits.preset('Its own');
  const {values:v,ranges}=traits;
  const fatigue=Math.max(0,1-1.15*unit(seed,slot,0));
  // A character already relying on one side has much less reserve for
  // getting up. Protect the working arm and knee together in those cases.
  const reserve=Math.min(1,.28+Math.min(v.l_arm,v.r_arm),
    ranges.l_leg&&ranges.r_leg ? .16+Math.min(v.l_leg,v.r_leg) : 1);
  const arm=.40*fatigue*reserve,leg=.21*fatigue*reserve;
  const limb=(key:'l_arm'|'r_arm'|'l_leg'|'r_leg',loss:number)=>{
    const r=ranges[key];
    return r?v[key]-loss*(v[key]-r[0]):0;
  };
  // Pace and strength are related but distinct. A weak walker can still
  // hurry. Traits.set applies the trained, body-scaled speed and leg limits.
  const pace=.73+.62*unit(seed,slot,1)-.08*fatigue;
  traits.set({
    speed:v.speed*pace,
    l_arm:limb('l_arm',arm),r_arm:limb('r_arm',arm),
    l_leg:limb('l_leg',leg),r_leg:limb('r_leg',leg)
  });
}
