// Black-box learning on the district's real reduced travel and constraints.
// The complete pack changes policy together. Every candidate in a generation
// experiences the same initial bodies, moving target and episodes of occlusion.
import {mkdir,readFile,writeFile,appendFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {parentPort,Worker,workerData,isMainThread} from 'node:worker_threads';
import {once} from 'node:events';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {rallySize} from '../src/rally.ts';
import {evolve} from './evolve.mjs';
import {random} from './interaction-rollout.mjs';
const cap=x=>Math.min(1,Math.max(0,x));
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const clean=(_,v)=>typeof v==='number'?+v.toFixed(6):v;
const prior=[
  -3,1.5,2.0,.6,1.35,1.3,.75,-2,-.25,1,.4,0,.03,1.6,-.55,-.47,
  -1,1.3,.72,.12,.38,.24,.27,-1,-.21,.58,.1,-.5,.04,1.38,-.44,-.36
];
if(prior.length!==rallySize)throw Error('Bad initial weights');

export function trial({rally,seed,seconds=11,n=176,quiet=false}){
  const f=new CrowdFlow(n,seed,district,true,true,true,true,50,undefined,{steering,rally,quiet},23);
  const m=f.hunt,o=f.swarm.flock;
  const x=f.x.slice(),y=f.y.slice();
  const roles=Array.from({length:4},()=>({n:0,v:0,progress:0,error:0,spike:0,near:0}));
  let crowding=0,active=0,burst=0,seen=0,calls=0,march=0,recall=0;
  let alert=0,low=0,lowSpeed=0,starts=0,listened=0,answered=0,brakes=0;
  const before=new Float32Array(n),delay=new Uint8Array(n),pause=new Uint8Array(n),lit=new Uint8Array(n);
  const steps=Math.round(seconds*30),way=seed%2?1:-1;
  for(let k=0;k<steps;k++){
    const t=k/30,p=way*3.3*Math.sin(t*.62),q=2*Math.sin(t*.33);
    f.step(1/30,p,q,[]);
    if(k%6!==5)continue;
    for(let i=0;i<n;i++){
      const dx=p-x[i],dy=q-y[i],r=Math.max(.01,Math.hypot(dx,dy));
      const vx=5*(f.x[i]-x[i]),vy=5*(f.y[i]-y[i]);
      x[i]=f.x[i];y[i]=f.y[i];
      if(k<30)continue;
      const v=Math.hypot(vx,vy),advance=(vx*dx+vy*dy)/r;
      const role=m.roles[i],z=roles[role],clear=1-o.pressure[i];
      const trust=cap(1.5*o.confidence[i]+f.waves.sound[i]*.8);
      const effort=m.effort[i],heard=m.heard[i];
      const want=role===1?.64+effort*.48:role===0?.4+.51*effort:role===2?.11+.66*effort:.2+.44*effort;
      const target=(.32+.68*trust)*(.34+.66*clear)*want;
      z.n++;z.v+=v;z.progress+=advance;z.spike+=+(v>.87);
      z.error+=Math.min(1,(v-target)**2);z.near+=+(r<6);
      crowding+=o.pressure[i];active+=+(f.floorHeight[i]===0);
      if(trust<.15&&heard<.15){low++;lowSpeed+=v}
      if(!lit[i]&&heard>.26&&clear>.55){
        before[i]=v;delay[i]=4;lit[i]=1;
      }else if(heard<.10)lit[i]=0;
      if(delay[i]>0&&!--delay[i]){
        listened++;answered+=Math.max(-.65,Math.min(.65,v-before[i]));
      }
      if(clear>.55){
        if(v<.21){pause[i]=1;brakes++}
        if(pause[i]&&v>.54){pause[i]=0;starts++}
      }
      alert+=+(heard>.2);
      if(heard>.28&&clear>.64){calls++;march+=v}
      if(o.seen[i]&&clear>.6){
        seen++;burst+=+(v>.75);recall+=Math.max(0,advance);
      }
    }
  }
  for(const r of roles)for(const k of ['v','progress','error','spike','near'])r[k]/=r.n;
  const [a,b,c,d]=roles,num=a.n+b.n+c.n+d.n;
  const progress=avg(roles.map(r=>r.progress));
  const spread=b.v-(a.v+c.v+d.v)/3;
  const response=march/Math.max(1,calls);
  const crush=crowding/num;
  const score=3.8*progress + 1.6*a.progress + 1.25*b.progress + .55*recall/Math.max(1,seen)
    + 1.05*Math.min(.52,response)+1.65*Math.min(.18,spread)+.6*b.spike
    - 3.6*avg(roles.map(r=>r.error))-1.8*crush-2*(1-active/num);
  if(!Number.isFinite(score)||!f.x.every(Number.isFinite)||!f.y.every(Number.isFinite))throw Error('Invalid crowd');
  return {score,progress,spread,crush,response,burst:burst/Math.max(1,seen),
    alert:alert/num,answer:answered/Math.max(1,listened),search:lowSpeed/Math.max(1,low),
    starts:starts/n,rest:brakes/num,
    aggressive:a.v,fast:b.v,boisterous:c.v,clever:d.v};
}
// A pursuit-only objective can collapse to a constant sprint. Reward
// *changes* following a call, preserve unaided pursuit and give the roles
// distinct speed budgets. Measure both branches of a paired quiet run.
export function contrast(a,b){
  const error=Math.abs(a.fast-.80)+Math.abs(a.aggressive-.61)
    +Math.abs(a.boisterous-.46)+Math.abs(a.clever-.47);
  const lift=a.progress-b.progress;
  const score=.39*a.score+1.42*Math.min(.46,b.progress)
    +1.8*Math.min(.23,a.spread)+.57*Math.min(1.1,a.starts)
    +.82*Math.min(.26,a.rest)+1.1*Math.min(.28,a.answer)
    +2.5*Math.min(.09,lift)-2.75*error-1.6*Math.max(0,a.search-.34);
  return {...a,score,lift,quiet:b.progress};
}
const merge=rows=>Object.fromEntries(Object.keys(rows[0]).map(k=>[k,avg(rows.map(r=>r[k]))]));
if(workerData?.type==='rally'){
  parentPort.on('message',tasks=>{
    if(!tasks){parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}
if(import.meta.main&&isMainThread){
  const [out='results/rally',resume]=process.argv.slice(2);
  await mkdir(out,{recursive:true});
  const file=name=>join(out,name+'.json');
  const save=async (name,r)=>{
    await writeFile(file(name)+'.tmp',JSON.stringify(r)+'\n');
    await rename(file(name)+'.tmp',file(name));
  };
  const priorRun=resume==='resume'?JSON.parse(await readFile(file('latest'))):null;
  const n=+(process.env.JOBS||3);
  const pool=Array.from({length:n},()=>new Worker(new URL(import.meta.url),{workerData:{type:'rally'}}));
  const run=async tasks=>{
    const batch=await Promise.all(pool.map(async (w,i)=>{
      const r=once(w,'message');w.postMessage(tasks.filter((_,j)=>j%n===i));return (await r)[0];
    }));
    return tasks.map((_,k)=>batch[k%n][Math.floor(k/n)]);
  };
  const cfg=priorRun?.cfg??{steps:+(process.env.GENS||72),pairs:10,reps:2,paired:process.env.PAIRED!=='0'};
  const measure=async tasks=>{
    if(!cfg.paired)return run(tasks);
    const both=await run(tasks.flatMap(t=>[t,{...t,quiet:true}]));
    return tasks.map((_,i)=>contrast(both[2*i],both[2*i+1]));
  };
  const {steps,pairs,reps}=cfg;
  const val=Array.from({length:8},(_,i)=>({seed:7725221+311*i,n:302,seconds:16}));
  const weights=priorRun?.weights??(resume?JSON.parse(await readFile(resume,'utf8')).weights:prior.slice());
  if(!priorRun&&resume)cfg.initial=resume;
  if(weights.length!==rallySize||!weights.every(Number.isFinite))throw Error('Invalid rally seed');
  let best=priorRun?.best??-Infinity,state=priorRun?.state;
  const start=Date.now();
  try{
    if(!priorRun)await writeFile(join(out,'history.jsonl'),'');
    for(let step=priorRun?priorRun.step+1:0;step<=steps;step++){
      const data={step};
      if(!step)data.baseline=merge(await measure(val));
      else{
        const es=evolve(weights,random(22164+step*51),state);
        const fraction=(steps-step)/steps,sigma=.13+.26*fraction;
        const batch=es.ask(pairs,sigma);
        const tasks=batch.flatMap(rally=>Array.from({length:reps},(_,k)=>({
          rally,seed:6600000+171*step+37*k,n:132+44*((step+k)%3)
        })));
        const results=await measure(tasks);
        const scores=batch.map((_,i)=>avg(results.slice(i*reps,(i+1)*reps).map(r=>r.score)));
        es.update(batch,scores,sigma,.04+.15*fraction,.001);state=es.state();
        data.training=merge(results);
      }
      if(step%6===0||step===steps){
        data.validation=merge(await measure(val.map(r=>({...r,rally:weights}))));
        if(data.validation.score>best){
          best=data.validation.score;
          await save('best',{weights,step,validation:data.validation});
        }
      }
      data.elapsed=(Date.now()-start)/1000;
      await save('latest',{cfg,weights,step,best,state});
      const row=JSON.stringify(data,clean);
      await appendFile(join(out,'history.jsonl'),row+'\n');console.log(row);
    }
  }finally{for(const w of pool)w.postMessage(null)}
}
