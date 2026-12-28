import {resources,makeTrial} from './evaluate.mjs';
import {readFile} from 'node:fs/promises';
const [mj,assets]=await resources();
const w=await makeTrial(mj,assets,-1);
const file=process.argv[2],weights=file?JSON.parse(await readFile(file,'utf8')).weights:[];
for(let seed=1;seed<=10;seed++){
  w.reset(seed,false,weights);
  let counts=[0,0,0,0,0,0,0,0],high=-100,zBest,top,peak=0,near=10;
  for(let k=0;k<600;k++){
    w.tick();
    const tr=w.trial;
    for(let i=0;i<11;i++){
      const a=w.actors[i];
      if(a.crawler)continue;
      const root=w.pack.sims[i].pelvisPos()[2],gain=root-tr.rest[i];
      for(let j=0;j<11;j++){
        const c=tr.core[i*11+j],f=tr.force[i*11+j];
        if(f>0)counts[0]++;if(c>0)counts[1]++;if(c>.1)counts[2]++;
        if(c>.1&&a.up)counts[3]++;if(c>.1&&a.up&&gain>0)counts[4]++;if(a.supported&&c>.1)counts[5]++;
        if(a.supported&&c>.1&&a.up)counts[6]++;if(a.supported&&c>.1&&a.up&&gain>.08)counts[7]++;
        if(c>.1&&gain>high){high=gain;zBest=[i,j,w.time,a.up,a.supported]}
        if(c>.1&&a.up&&tr.heights[i*11+j]>peak){peak=tr.heights[i*11+j];top=[i,j,w.time]}
        if(a.up)near=Math.min(near,Math.hypot(a.x-w.player.x,a.y-w.player.y));
      }
    }
  }
  console.log(seed, counts.join('/'),high.toFixed(2),zBest,peak.toFixed(2),top,near.toFixed(2),w.trial.best.gap.toFixed(2));
}
