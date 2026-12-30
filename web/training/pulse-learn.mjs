// Each parameter vector controls an entire district. The reward never
// sees neural activations. Offset by the independent coincidence rate
// within every frame, so a global marching rhythm gets no local credit.
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {initial,run,routes} from './pulse-arena.mjs';
import {search} from './pack-search.mjs';

export function scenes(validation,step,n){
  const offset=validation?203708601:202103991+step*1103;
  return Array.from({length:n},(_,i)=>({seed:offset+i*29,n:validation?297:156+(step+i)%3*42,
    mix:(step+i)%2?'wild':'mixed',pose:routes[(Math.floor(i/2)+step)%4],seconds:validation?13:10,
    way:(Math.floor(i/4)+step)%2?1:-1}));
}
export function score(a){
  return 19*a.excess+8*a.brakes+7.2*a.coMotion+1.27*a.surge+1.05*a.lull+
    .62*Math.min(1.4,a.cycles)+5.2*a.progress+1.04*a.withinSix+
    1.25*Math.min(.17,a.fastMargin)-2.9*a.pressure-4.5*a.highSpeed-
    5*(1-a.active)-2.6*Math.max(0,a.spread-.05);
}
if(workerData?.type==='pulse'){
  const mode=workerData.options.mode;
  parentPort.on('message',tasks=>{
    if(!tasks){parentPort.close();return}
    const rows=tasks.map(t=>{
      const {stats}=run(t,mode);
      return {reward:score(stats),...stats};
    });
    parentPort.postMessage(rows);
  });
}
if(isMainThread&&import.meta.main){
  await search(import.meta.url,'pulse',{initial,bank:scenes,
    defaults:{mode:process.env.NO_PEERS?'free':'coupled',sigma:1.15,rate:1.2,seed:130091},
    options:async cfg=>({mode:cfg.mode})});
}
