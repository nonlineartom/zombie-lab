import {readFile,writeFile,mkdir,appendFile} from 'node:fs/promises';
import {parentPort,workerData,Worker} from 'node:worker_threads';
import {resources,makeTrial} from './evaluate.mjs';
import {snapshot} from './resume.mjs';
import {nWeights} from '../src/platform.ts';
import {EXTRA,IN,OUT} from '../src/loadPolicy.ts';
import assert from 'node:assert/strict';
const [name,src]=process.argv.slice(2);
const ck=JSON.parse(await readFile(src,'utf8'));
const env=process.env,gate=Number(env.GATE??.045),who=Number(env.WHO??ck.r.bestLift.i);
const seed=Number(env.START??ck.r.seed),dense=!!ck.dense;
const offset=env.REFINE&&env.TAIL?ck.weights.length-(EXTRA+1)*Number(env.TAIL):env.EXTEND?ck.weights.length:nWeights;
const origin=env.REFINE?ck.weights.slice():[...ck.weights.slice(0,offset),...Array(EXTRA).fill(0),env.NEIGHBOR?-gate:gate];
if(env.REFINE){
  assert.ok(offset>=nWeights&&offset<origin.length);
  for(let i=offset+EXTRA;i<origin.length;i+=EXTRA+1)assert.ok(Math.abs(origin[i])>=gate,'Cannot skip an active layer');
}
const stop=Number(env.STOP??ck.r.bestLift.t+1);
const objective=(r)=>{
  const gain=Math.max(0,r.effort-33)*.004;
  if(env.DURATION)return (r.assisted?9:0)+.52*r.streak+.053*r.both+.002*r.press+
    .01*r.hold-1.45*r.supported.gap-.50*r.best.gap-Math.max(0,r.effort-16)*.035;
  if(env.BEAR)return (r.assisted?10:0)-.16*gain-5.2*r.supported.gap-.09*r.best.gap+.08*r.bestLift.lift
    +(env.DWELL?.06*r.loadedTouches+.015*r.hold:0);
  if(env.REFINE)return (r.assisted?10:r.contact?6:0)-.20*gain-.35*r.supported.gap-6*r.best.gap+.16*r.bestLift.lift;
  if(env.TIP)return (r.assisted?10:r.contact?5:0)-gain+Math.max(-1,1.5-r.supported.gap)*.86+
    3.8*(1.5-r.best.gap)+r.bestLift.lift*.39+.29*r.grade;
  return (r.assisted?10:r.contact?5:0)-gain+Math.max(-1,1.5-r.supported.gap)*1.45+
    (1.5-r.best.gap)*1.4+r.bestLift.lift*1.25+.8*r.grade;
};
if(workerData?.role==='fork'){
  const w=await makeTrial(...await resources(),-1,undefined,dense);
  const {trial:t,pack:p}=w;
  w.reset(seed,false,origin);
  const elevated=()=>p.sims.some((s,i)=>s.pelvisPos()[2]-t.rest[i]>gate);
  while(!elevated()&&w.time<stop)w.tick();
  const start=w.time,restore=snapshot(w);
  if(start>=stop)throw Error('No activation at this gate');
  // Measure consecutive solver samples with concurrent player hand contact
  // and upward load on the lower body from another zombie. No reward for
  // nudging both bodies in consecutive frames, or hitting the wall.
  let streak=0,continuous=0,both=0,press=0;
  if(env.DURATION){
    const {mj,data,model,sims}=p,s=sims[who],step=p.step.bind(p);
    const f6=new mj.DoubleBuffer(6),roots=new Set(sims.map(r=>r.pelvis));
    const parts=Array.from({length:model.nbody},(_,k)=>mj.mj_id2name(model,1,k)??'');
    p.step=(...args)=>{
      step(...args);
      if(!t.strike)return;
      const cs=data.contact;
      let load=0,hand=0;
      for(let k=0;k<data.ncon;k++){
        const c=cs.get(k);
        try{
          if(c.dist>0)continue;
          let a=s.geomBody[c.geom1],b=s.geomBody[c.geom2],sign=1;
          if(s.bodyRoot[a]===s.pelvis){[a,b]=[b,a];sign=-1}
          if(s.bodyRoot[b]!==s.pelvis||s.bodyRoot[a]===s.pelvis)continue;
          if(a===s.playerBody&&/hand/.test(parts[b])){
            mj.mj_contactForce(model,data,k,f6);
            hand+=f6.GetView()[0];
          }else if(roots.has(s.bodyRoot[a])&&/foot|shin|thigh|pelvis/.test(parts[b])&&
              /head|pelvis|chest|upper_arm|thigh|shin/.test(parts[a])&&c.pos[2]>.12){
            mj.mj_contactForce(model,data,k,f6);
            const f=f6.GetView(),m=c.frame;
            load+=Math.max(0,sign*(m[2]*f[0]+m[5]*f[1]+m[8]*f[2]));
          }
        }finally{c.delete()}
      }
      cs.delete();
      if(load>s.totalMass*.981&&hand>1){
        both++;press+=Math.min(20,hand);streak=Math.max(streak,++continuous);
      }else continuous=0;
    };
  }
  const run=weights=>{
    t.weights=weights;
    streak=continuous=both=press=0;
    let effort=0,grade=0,hold=0,loadedTouches=0;
    while(w.time<stop-1e-7){
      w.tick();effort=Math.max(effort,p.sims[who].effort().power);
      const a=w.actors[who],sim=p.sims[who],q=p.data.qpos;
      const gain=q[sim.rootQ+2]-t.rest[who];
      if(a.supported&&gain>0&&a.up){
        const align=Math.hypot(a.x-w.player.x,a.y-w.player.y);
        grade=Math.max(grade,(1.8-align)*Math.min(1,gain*2.5));
        if(a.touching)loadedTouches++;
        if(gain>.35&&align<1.5)hold++;
      }
    }
    if(p.sims[0].warningCount()||p.data.xfrc_applied.some(x=>x)||p.data.qfrc_applied.some(x=>x))throw Error('Invalid branch');
    return {seed,start,effort,grade,hold,loadedTouches,...(env.DURATION?{streak,both,press}:{}),best:t.best,supported:t.bestAssisted,bestLift:t.bestLift,contact:t.contact,assisted:t.assisted,novelty:t.novelty};
  };
  const base=run(origin);restore();const check=run(origin);
  assert.deepEqual(base,check);
  parentPort.on('message',weights=>{restore();parentPort.postMessage(run(weights))});
}else{
  const out='../evidence/platform/'+name;
  await mkdir(out,{recursive:true});
  const n=Number(env.JOBS??5),pop=Number(env.POP??20),gens=Number(env.GENS??60);
  const workers=Array.from({length:n},()=>new Worker(new URL(import.meta.url),{argv:[name,src],workerData:{role:'fork'}}));
  for(const w of workers)w.on('error',e=>{console.error(e);process.exit(1)});
  let state=+(env.SEED??6921);
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)|0)>>>0)/4294967296;
  const normal=()=>Math.sqrt(-2*Math.log(1-rand()))*Math.sin(Math.PI*2*rand());
  const save=async (id,obj)=>writeFile(out+'/'+id+'.json',JSON.stringify(obj));
  const bank=new Map();
  let center=origin.slice(),best=-10,height=0,gap=10,hand=10;
  await save('run',{name,src,seed,gate,who,stop,n,gens,pop,state,tail:env.TAIL,features:['REFINE','NEIGHBOR','EXTEND','BEAR','TIP','DWELL','DURATION'].filter(k=>env[k])});
  try{
    for(let gen=0;gen<gens;gen++){
      const genomes=[center],ranks=[],archive=[...bank.values()].sort((a,b)=>b.score-a.score).slice(0,12);
      while(genomes.length<pop){
        const parent=archive.length&&rand()<.80?archive[Math.floor(rand()**4*archive.length)].weights:center;
        const w=parent.slice(),f=rand(),change=env.REFINE?10**(-3+rand()*2.82):rand()**2*.73+.02,p=.08+.75*rand();
        const layer=env.REFINE?offset+(EXTRA+1)*Math.floor(rand()*(w.length-offset)/(EXTRA+1)):offset;
        for(let k=0;k<OUT;k++){
          if(k<5&&f<.32||k>=5&&f>.72)continue;
          for(let j=0;j<IN;j++)if(rand()<p)w[layer+k*IN+j]+=normal()*change;
        }
        genomes.push(w);
      }
      let next=0;
      await Promise.all(workers.map(async worker=>{
        while(next<pop){
          const i=next++,weights=genomes[i];
          const r=await new Promise(resolve=>{worker.once('message',resolve);worker.postMessage(weights)});
          ranks[i]={weights,r,gen,dense,score:objective(r)};
        }
      }));
      ranks.sort((a,b)=>b.score-a.score);
      for(const trial of ranks){
        const {r,score}=trial;
        const key=env.DURATION?[r.streak,r.loadedTouches,Math.floor(r.best.t*100),Math.floor(r.bestLift.lift*80),Math.floor(r.assisted?.load*5)].join('/'):env.REFINE?[Math.floor((env.BEAR?r.supported.gap:r.best.gap)*250),Math.floor(r.bestLift.lift*65),Math.floor(r.best.t*15)].join('/'):[r.bestLift.on,Math.floor(r.bestLift.lift*33),Math.floor(r.supported.gap*15),Math.floor(r.best.gap*12)].join('/');
        if(!bank.has(key)||bank.get(key).score<score)bank.set(key,trial);
        if(score>best){
          best=score;await save('best',trial);
          if(env.DURATION)await appendFile(out+'/progress.jsonl',JSON.stringify(trial)+'\n');
        }
        if(r.best.gap<hand){hand=r.best.gap;await save('nearest',trial)}
        if(r.bestLift.lift>height){height=r.bestLift.lift;await save('high',trial)}
        if(r.supported.gap<gap){gap=r.supported.gap;await save('supported',trial)}
        if(!env.DURATION&&r.contact&&(!env.BEAR||r.assisted))await appendFile(out+'/touches.jsonl',JSON.stringify(trial)+'\n');
      }
      const elite=ranks.slice(0,5);
      center=center.map((x,j)=>j<offset||(j-nWeights+1)%(EXTRA+1)===0?x:elite.reduce((a,b,i)=>a+b.weights[j]*(5-i),0)/15);
      console.log(gen, 'start',ranks[0].r.start,'gap',hand.toFixed(4),'supported',gap.toFixed(4),'lift',height.toFixed(4),'bins',bank.size);
    }
  }finally{for(const w of workers)await w.terminate()}
}
