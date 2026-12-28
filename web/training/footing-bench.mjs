// Estimate the controller's incremental cost at states from a real chase.
// Repetitively sample a separate controller against each frozen observation
// for timer precision. Only the normal Horde instance drives physical motion.
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Footing,footingWeights} from '../src/footing.ts';
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const seed=Number(process.argv[2]||1019),ticks=500,samplesPerTick=32;
const h=new Horde(mj,assets,seed,undefined,false,0,false,undefined,true);
const {pack}=h,agents=[new Footing(pack,[]),new Footing(pack,footingWeights)],measure=[[],[]],cost=[];
const actions=pack.sims.map(s=>new Float32Array(s.nAct)),actors=actions.length;
try{
  h.reset(seed);
  for(let k=0;k<ticks+50;k++){
    const start=performance.now();h.tick();
    if(k<50)continue;
    cost.push(performance.now()-start);
    for(const i of k%2?[0,1]:[1,0]){
      const a=agents[i],at=performance.now();
      for(let j=0;j<samplesPerTick;j++)for(let z=0;z<actors;z++){
        actions[z].set(pack.sims[z].prevAction);
        a.modulate(z,actions[z]);
      }
      measure[i].push((performance.now()-at)/samplesPerTick);
    }
  }
}finally{h.dispose()}
const report=x=>{
  x.sort((a,b)=>a-b);
  return {avgMs:x.reduce((a,b)=>a+b)/x.length,medianMs:x[Math.floor(x.length*.5)],p95Ms:x[Math.floor(x.length*.95)]};
};
console.log(JSON.stringify({machine:process.platform+' '+process.arch,node:process.version,seed,ticks,samplesPerTick,actors,
  disabled:report(measure[0]),live:report(measure[1]),fullTick:report(cost)},null,2));
