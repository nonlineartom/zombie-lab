// Amortize the timer over repeated read-only queries at each natural solver
// state. Includes the normal cooldown path. This is not a total frame rate.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {cpus} from 'node:os';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';

const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const h=new Horde(mj,assets,0,undefined,true,0,false,undefined,false,false,{autoDefense:true});
const samples=[],ready=[],near=[];
const repeats=128;
let keys=0;
try{
  for(const seed of [7,8,27]){
    h.reset(seed);
    for(let tick=0;tick<800;tick++){
      const stats=h.fight.stats(),p=h.player;
      const close=h.actors.some(a=>(a.x-p.x)**2+(a.y-p.y)**2<2.5**2);
      const t=performance.now();
      let count=0;
      for(let i=0;i<repeats;i++)count+=Number(!!h.defense.choose(h.actors));
      const us=(performance.now()-t)*1000/repeats;
      assert.ok(count===0||count===repeats);
      keys+=count/repeats;
      if(seed!==7||tick>=50){
        samples.push(us);
        if(!stats.ready)ready.push(us);
        if(close&&!stats.ready)near.push(us);
      }
      h.tick();
    }
  }
}finally{h.dispose()}
function dist(v){
  v.sort((a,b)=>a-b);
  return {ticks:v.length,mean:v.reduce((a,b)=>a+b,0)/v.length,p50:v[Math.floor(v.length*.5)],p95:v[Math.floor(v.length*.95)]};
}
const result={device:cpus()[0].model,node:process.version,repeats,keys,unit:'microseconds per choose call',
  all:dist(samples),ready:dist(ready),nearReady:dist(near)};
console.log(result);
const out=new URL('../../evidence/defense/eval/',import.meta.url);
await mkdir(out,{recursive:true});
await writeFile(new URL('cpu.json',out),JSON.stringify(result,null,2)+'\n');
