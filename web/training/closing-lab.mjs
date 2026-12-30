// Collect and evaluate choices inside the ordinary full-yard simulation.
// This adapter leaves the traffic model's own call to pace unchanged.
import {readFile} from 'node:fs/promises';
import {ClosingStep} from '../src/closingStep.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {laboratory} from './hunt-yard.mjs';

export async function closingLab(moves){
  const asset=key=>readFile(new URL('../public/hunt-'+key+'.json',import.meta.url),'utf8').then(JSON.parse);
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),await asset('dash'),'cast');
  const lab=await laboratory({...config,all:true,clearScatter:true});
  const steps=new WeakMap();
  let choose;
  function attach(h){
    const m=h.hunt;
    if(steps.has(m))return steps.get(m);
    const step=new ClosingStep(m.roles.length,obstacles,HX,HY,moves);
    const base=m.sense.bind(m),pace=m.pace.bind(m);
    steps.set(m,step);
    let sensing=false;
    m.sense=(...args)=>{
      sensing=true;
      try{
        base(...args);
        step.update(m,...args,(i,x)=>choose(i,x,h));
      }finally{sensing=false}
    };
    m.pace=(i,v,top)=>{
      const ref=pace(i,v,top);
      return sensing?ref:step.pace(i,ref,top);
    };
    return step;
  }
  return {
    close:lab.close,
    play({choose:fn,beforeTick,afterTick,...t}){
      choose=fn;
      let step;
      return lab.run({...t,trace:true,beforeTick:h=>{
        step=attach(h);step.reset();
        beforeTick?.(h,step);
      },afterTick:(h,k)=>afterTick?.(h,k,step)});
    }
  };
}
