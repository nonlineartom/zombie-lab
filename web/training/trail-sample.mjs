// A recording belongs to a single split, including every local view of
// the same evasion. The predictor receives no route ID or future control.
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {Worker,workerData,isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {Trail,trailInputs} from '../src/trail.ts';
import {ApproachNet} from '../src/approach.ts';
import {approachWeights as approach} from '../src/approachWeights.ts';
import {attackWeights as attack} from '../src/attackWeights.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {random} from './interaction-rollout.mjs';
import {calibrate} from './stride-select.mjs';

const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const horizons=[4,8,12],steps=78,width=trailInputs+2+horizons.length*2;
const names=['pilot','pilot','pilot','pilot','weave','orbit','feint','roam'];
export function mover(code,seed){
  const rng=random(seed^0x95abd12);
  let a=2*Math.PI*rng(),sign=rng()<.5?-1:1,jump=0,change=0;
  const v=.58+1.25*rng(),period=.72+1.65*rng(),phase=rng(),span=.59+1.22*rng();
  return (p,k)=>{
    if(code==='pilot')return null;
    const t=k*.02,b=t/period+phase;
    let speed=v,angle=a;
    if(code==='weave'){
      angle+=Math.sin(Math.PI*b)*span;
      if(k%193===192)a+=rng()*2.8-1.4;
    }else if(code==='orbit'){
      angle+=sign*1.72*b;
      speed*=.91+.26*Math.cos(4*b);
    }else if(code==='feint'){
      if(t>=change){
        change+=period*(.74+.5*rng());jump=t;sign*=-1;
        a+=rng()*.67-.335;
      }
      angle=a+sign*(.65+span*.5);
      if(t-jump<.21)speed*=.19;
    }else if(code==='roam'){
      if(t>=change){
        change+=.46+2.11*rng();
        a=rng()*Math.PI*2;
        jump=rng();
      }
      angle=a;speed=jump<.13?0:.66+1.78*jump;
    }else throw Error('Unknown route');
    let vx=speed*Math.cos(angle),vy=speed*Math.sin(angle);
    if(Math.abs(p.x)>8.65&&p.x*vx>0)vx*=-1;
    if(Math.abs(p.y)>6.8&&p.y*vy>0)vy*=-1;
    return {vx,vy};
  };
}

async function collect({out,n,start,first,jobs,stride}){
  const [mj,assets,student,rush]=await Promise.all([loadMujoco(),
    loadCast(f=>asset('lab/'+f)),asset('student.json').then(JSON.parse),asset('hunt-rush.json').then(JSON.parse)]);
  const reference=new ApproachNet(approach);
  const registry=new Map();
  function world(small){
    if(registry.has(small))return registry.get(small);
    const cast=small?[0,1,5,8].map(i=>assets.cast[i]):assets.cast;
    const h=new Horde(mj,{...assets,cast},0,undefined,true,0,true,[student],true,true,
      {clearScatter:false,hunt:{steering,approach,attack,rush,stride},autoDefense:true,scheduledTouch:true});
    const history=new Trail(cast.length),mind=h.hunt,sensors=mind.sensors;
    const read=sensors.read.bind(sensors);
    const samples=[];
    // Observe the exact features before the short forecast changes steering.
    sensors.read=(...args)=>{
      const x=read(...args),i=args[0],u=sensors.ux,v=sensors.uy;
      const view=history.read(i,h.player,u,v,x);
      if(view){
        const pred=reference.predict(x);
        samples.at(-1).views[i]={u,v,x:view.slice(),base:[pred[3],pred[4]]};
      }
      return x;
    };
    registry.set(small,{h,samples,history,defense:h.defense});
    return registry.get(small);
  }
  try{
    for(let j=first;j<n;j+=jobs){
      const code=names[j%names.length],seed=start+13*j;
      const small=Math.floor(j/8)%3===2;
      const {h,samples,history,defense}=world(small);
      const move=mover(code,seed);
      h.defense=j%2?defense:undefined;
      h.reset(seed,!small&&Math.floor(j/8)%2===1);
      samples.length=0;
      for(let i=0;i<h.actors.length;i++)history.clear(i);
      for(let k=0;k<steps*10;k++){
        if(k%10===0)samples.push({px:h.player.x,py:h.player.y,views:[]});
        h.tick(move(h.player,k));
        if(k%10===0)for(let i=0;i<h.actors.length;i++)if(!samples.at(-1).views[i])history.clear(i);
      }
      assert.equal(h.pack.sims[0].warningCount(),0);
      assert.ok(!h.student.stats().failed);
      assert.equal(samples.length,steps);
      const values=[];
      for(let t=0;t<steps-horizons.at(-1);t++){
        const row=samples[t];
        row.views.forEach(({u,v,x,base})=>{
          values.push(...x,...base);
          for(const dt of horizons){
            const dx=samples[t+dt].px-row.px,dy=samples[t+dt].py-row.py;
            values.push(dx*u+dy*v,dy*u-dx*v);
          }
        });
      }
      assert.ok(values.length%width===0&&values.every(Number.isFinite));
      const file=join(out,'chase-'+String(j).padStart(5,'0')+'.f32');
      await writeFile(file+'.tmp',Buffer.from(Float32Array.from(values).buffer));
      await rename(file+'.tmp',file);
      console.log(j,code,seed,values.length/width);
    }
  }finally{for(const {h} of registry.values())h.dispose()}
}

if(workerData?.type==='trail')await collect(workerData);
if(import.meta.main&&isMainThread){
  const [out='results/trail',checkpoint,size='1536',initial='10640111']=process.argv.slice(2);
  const n=+size,jobs=+(process.env.JOBS||4),start=+initial;
  const stride=calibrate(JSON.parse(await readFile(checkpoint,'utf8')).weights,.48,.48,1);
  await mkdir(out,{recursive:true});
  await writeFile(join(out,'manifest.json'),JSON.stringify({n,start,names,checkpoint,stride,
    steps,width,inputs:trailInputs,horizons})+'\n');
  await Promise.all(Array.from({length:jobs},async (_,first)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{type:'trail',out,n,start,first,jobs,stride}});
    assert.equal((await once(w,'exit'))[0],0);
  }));
}
