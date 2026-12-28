// Numeric laboratory. The caller supplies bindings for native file or browser asset loads.
import {Horde} from '../src/hordeWorld.ts';
export function probe(mj,assets,trial,seed=22133,steps=490,trace=false,scheduledTouch=false) {
  const h=new Horde(mj,assets,seed,trial,false,0,false,undefined,false,false,{scheduledTouch});
  const bind=h.binding();
  const {model,data,sims}=h.pack;
  const hooks={},calls={};
  const fields=['qpos','qvel','ctrl','qacc','sensordata'];
  const size=fields.reduce((a,f)=>a+data[f].length,0);
  const all=new Float64Array((steps+1)*size);
  const methods=['sin','cos','log','atan2','tanh','exp','expm1','hypot','sqrt'];
  const sampled=Object.fromEntries(methods.map(n=>[n,Array.from({length:70},(_,i)=>{
    const x=(i+.4)*.019-(n==='log'||n==='sqrt'?0:.68);
    return Math[n](...(['hypot','atan2'].includes(n)?[x,.33]:[x]));
  })]));
  function start(){
    for(const name of methods){
      const base=Math[name],v=[];
      hooks[name]=base;calls[name]=v;
      Math[name]=(...xs)=>{const y=base(...xs);if(v.length<(name==='expm1'||name==='tanh'?1000:260))v.push([...xs,y]);return y};
    }
  }
  if(trace)start();
  h.reset(seed,false);
  for(let i=0;i<=steps;i++){
    if(i)h.tick();
    let n=i*size;
    for(const f of fields){all.set(data[f],n);n+=data[f].length}
    if(trace&&i===5)Object.assign(Math,hooks);
  }
  Object.assign(Math,hooks);
  const result={seed,steps,stats:h.trial.stats(),nq:model.nq,fields:Object.fromEntries(fields.map(f=>[f,data[f].length])),size,sampled,calls,all,rigs:bind.rigs.map(({id},i)=>({id,q:sims[i].rootQ}))};
  h.dispose();
  return result;
}
