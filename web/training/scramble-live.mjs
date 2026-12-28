// Optional post-policy correction on a *live*, freely moving articulated pile.
// No new contact geometry. A vertical range query reads the current capsular
// collision surfaces of the unpowered bodies. Probe results are observations.
import {pileLab} from './pile.mjs';
import {Scramble,scrambleProbe} from './scramble.mjs';
export async function liveLab(o={}){
 const base=await pileLab(o),h=base.h,s=h.pack.sims[0],stir=s.stir.bind(s);
 const probe=scrambleProbe(h,o.height??.52);
 let brain;
 // This is the ordinary action boundary, after Footing, before feedback
 // recovery, motor filtering, torque and actuator range limits.
 s.stir=(action,rng)=>stir(brain?brain.modulate(s,action,probe):action,rng);
 const reset=cfg=>{brain=cfg.scramble;brain?.reset();return base.reset(cfg)};
 const run=(cfg,seconds)=>{brain=cfg.scramble;brain?.reset();return base.run(cfg,seconds)};
 return {...base,reset,run,probe};
}
export async function liveScene(cfg){
 const {binding,reset}=await liveLab(cfg);
 return {binding,world:reset({...cfg,scramble:new Scramble(cfg.weights)})};
}
