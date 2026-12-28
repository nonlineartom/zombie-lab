// Training-only branch point. Preserve social observations, all actuator
// filters, and the solver warm start as well as exact articulated state.
import {snapshot} from './resume.mjs';
export function forkPack(h,layers=[]){
  const f=h.footing,state=f?.snapshot(),t=h.trial,base=snapshot(h);
  const records=[],seen=new Set(),{random,urges}=h;
  function visit(o){
    if(!o||seen.has(o)||typeof o!=='object')return;
    seen.add(o);
    if(ArrayBuffer.isView(o)){
      const src=o.slice();records.push(()=>o.set(src));return;
    }
    if(o instanceof Set||o instanceof Map){
      const src=structuredClone(o);
      records.push(()=>{o.clear();for(const x of src)o instanceof Set?o.add(x):o.set(...x)});return;
    }
    if(Object.isFrozen(o))return;
    const nums={};
    for(const k of Object.keys(o)){
      const val=o[k];
      if(!val||typeof val!=='object'){if(typeof val!=='function')nums[k]=val}
      else visit(val);
    }
    if(Object.keys(nums).length)records.push(()=>Object.assign(o,nums));
  }
  for(const s of h.pack.sims)visit(s.ctx);
  // All of PackIntent's inputs are local numbers. It doesn't own a solver.
  visit(h.intents);visit(h.elevation?.level);
  for(const a of [t.core,t.force,t.footForce,t.soleForce,t.palmForce,t.heights,t.cx,t.cy,t.hitForce])visit(a);
  if(f?.walk){
    visit(f.walk.pressure);for(const j of f.walk.legs.flat())visit(j.out);
  }
  if(t.stack){
    const {stack}=t;
    const read=structuredClone(stack.reading);
    for(const a of ['age','weight','sole','peak','x','y','z','visited','steps','hip'])visit(stack[a]);
    records.push(()=>{stack.reading=structuredClone(read)});
  }
  for(const layer of layers){visit(layer.out);const m=layer.memory;records.push(()=>{layer.memory=m})}
  return ()=>{
    h.random=random;h.urges=urges;
    base();
    if(state)f.restore(state);
    for(const fn of records)fn();
  };
}
