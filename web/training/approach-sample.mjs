// Generate *future labels* in actual powered chases. Every window of a chase
// is assigned to the same partition. Runtime sensors never read these labels.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Worker,workerData,isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {ApproachSensors,approachInputs} from '../src/approach.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {random} from './interaction-rollout.mjs';

const future=8, steps=80, width=approachInputs+5;
const file = path => readFile(new URL('../public/'+path,import.meta.url),'utf8');
async function collect({out,n,first,jobs,start}) {
  const [mj,assets,student]=await Promise.all([loadMujoco(),loadCast(f=>file('lab/'+f)),file('student.json').then(JSON.parse)]);
  const sensors=new ApproachSensors(obstacles,HX,HY);
  const h=new Horde(mj,assets,0,undefined,true,0,true,student,true,true,
    {clearScatter:false,hunt:{steering},scheduledTouch:true,autoDefense:true});
  const mind=h.hunt, sense=mind.sense.bind(mind), pace=mind.pace.bind(mind), guard=h.defense;
  let rows=[],scales;
  mind.pace=(i,usual,limit)=>pace(i,usual,limit)*scales[i];
  mind.sense=(actors,sims,traits,p)=>{
    sense(actors,sims,traits,p);
    const obs=actors.map((z,i)=>{
      if(z.crawler||!z.up||sims[i].out>0)return null;
      const x=sensors.read(i,actors,sims[i],traits[i],p,mind);
      return {x:x.slice(),u:sensors.ux,v:sensors.uy};
    });
    rows.push({px:p.x,py:p.y,obs});
  };
  try{
    for(let j=first;j<n;j+=jobs){
      const seed=start+41*j,rng=random(seed);
      h.defense=j%3===0?undefined:guard;
      scales=h.actors.map(()=>.65+.53*rng());
      h.reset(seed,j%2===1);
      rows=[];
      let a=rng()*Math.PI*2;
      for(let k=0;k<steps*10;k++){
        if(k%52===0)a+=4*(rng()-.5);
        const speed=.28+.55*Math.cos(k*.014)+.56;
        const manual=j%5===0?{vx:Math.cos(a)*speed,vy:Math.sin(a)*speed}:null;
        h.tick(manual);
      }
      assert.equal(rows.length,steps);
      assert.equal(h.pack.sims[0].warningCount(),0);
      const values=[];
      for(let k=0;k<steps-future;k++){
        const t=rows[k];
        t.obs.forEach((obs,i)=>{
          if(!obs)return;
          const {x,u,v}=obs;
          let down=0;
          for(let f=1;f<=5;f++)down=Math.max(down,+!rows[k+f].obs[i]);
          values.push(...x,down);
          for(const f of [3,8]){
            const dx=rows[k+f].px-t.px,dy=rows[k+f].py-t.py;
            values.push(dx*u+dy*v,dy*u-dx*v);
          }
        });
      }
      assert.ok(values.length%width===0&&values.every(Number.isFinite));
      await writeFile(join(out,'chase-'+String(j).padStart(4,'0')+'.f32'),Buffer.from(Float32Array.from(values).buffer));
      console.log(seed,j,values.length/width);
    }
  }finally{h.dispose()}
}
if(isMainThread){
  const [out='results/approach',size='480']=process.argv.slice(2);
  const n=+size,jobs=+(process.env.JOBS||3),start=10001;
  await mkdir(out,{recursive:true});
  await writeFile(join(out,'manifest.json'),JSON.stringify({n,start,steps,width,future})+'\n');
  const codes=await Promise.all(Array.from({length:jobs},(_,first)=>once(new Worker(new URL(import.meta.url),
    {workerData:{out,n,first,jobs,start}}),'exit')));
  for(const [code] of codes)assert.equal(code,0);
}else await collect(workerData);
