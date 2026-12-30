// A shape-specific residual, trained with ordinary power and only the
// attacks a rig can make. All poses, dodges and guard choices are paired.
// JOBS=4 node training/lunge-learn.mjs results/jaw armless
import assert from 'node:assert/strict';
import {readFile,writeFile,appendFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread} from 'node:worker_threads';
import {loadCast} from '../src/hordeWorld.ts';
import {attackWeights as attack} from '../src/attackWeights.ts';
import {lungeSize} from '../src/lunge.ts';
import {evolve} from './evolve.mjs';
import {random,pool} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';
import {mean,rounded} from './matched.mjs';

const sat=x=>Math.max(0,Math.min(1,x));
export function reward(r){
  const early=r.firstHit==null?0:sat(1-r.firstHit/3.5);
  const reach=.64*sat(1-r.near*1.9)+.42*sat(1-r.handGap*2.3)+.7*r.mouthApproach;
  const bite=1.4*+(r.mouths>0)+.49*sat(r.mouthContacts)+.40*sat(r.mouths/2);
  const impact=2.47*+(r.damage>0)+1.55*sat(r.damage/22)+.56*early;
  const grip=.58*sat(r.latches)+.34*sat(r.gripPull/2);
  const cost=4.8*(1-r.up)+2.46*+!r.finished+.035*Math.max(0,r.power-23)+.12*Math.max(0,r.meanPower-6);
  return impact+reach+bite+grip-cost;
}
export function summarize(r){
  const avg=f=>mean(r.map(f));
  return {reward:avg(reward),hit:avg(x=>+(x.damage>0)),damage:avg(x=>x.damage),
    bites:avg(x=>+(x.mouths>0)),hands:avg(x=>+(x.hands>0)),held:avg(x=>+(x.latches>0)),
    close:avg(x=>x.mouthApproach),up:avg(x=>x.up),power:avg(x=>x.meanPower)};
}
export function cases(who,n,first,strike){
  return approaches(n,first).map(({entry,...r})=>({...r,who,probe:true,attack,strike}));
}
if(isMainThread&&import.meta.main){
  const [out,id,resume]=process.argv.slice(2);
  const {cast}=await loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),true);
  const who=cast.findIndex(r=>r.id===id);
  if(who<0)throw Error('Missing body '+id);
  await mkdir(out,{recursive:true});
  const path=k=>join(out,k+'.json');
  const save=async (key,o)=>{
    await writeFile(path(key)+'.tmp',JSON.stringify(o)+'\n');
    await rename(path(key)+'.tmp',path(key));
  };
  const ck=resume==='resume'?JSON.parse(await readFile(path('latest'))):undefined;
  const cfg=ck?.cfg??{id,who,steps:+(process.env.GENS||120),pairs:+(process.env.PAIRS||12),
    reps:+(process.env.REPS||16),valid:+(process.env.VALID||256),every:+(process.env.EVERY||10),
    strike:process.env.STRIKE??null,seed:+(process.env.SEED||63707)};
  assert.equal(cfg.id,id);
  const strike=cfg.strike?JSON.parse(await readFile(cfg.strike)):undefined;
  const {steps,pairs,reps,valid,every,seed}=cfg;
  const rng=random(seed+who);
  const warm=!ck&&resume?JSON.parse(await readFile(resume,'utf8')):null;
  if(warm)cfg.initial=resume;
  const weights=ck?.weights??warm?.weights??Array.from({length:lungeSize},(_,i)=>(rng()-.5)*(i<192?.96:.095));
  assert.ok(weights.length===lungeSize&&weights.every(Number.isFinite));
  let state=ck?.state,best=ck?.best??-Infinity;
  const lab=pool(+(process.env.JOBS||4),true);
  const validation=cases(who,valid,13000201,strike);
  const history=join(out,'history.jsonl'),start=Date.now();
  const verify=rows=>{
    for(const r of rows){
      assert.equal(r.id,id);
      assert.ok(r.maxForce<650.001&&r.hands<=r.handContacts&&r.mouths<=r.mouthContacts);
      if(id==='armless')assert.equal(r.hands+r.latches+r.handContacts,0);
    }
    return rows;
  };
  try{
    if(!ck)await writeFile(history,'');
    for(let step=ck?ck.step+1:0;step<=steps;step++){
      const row={step};
      if(!step)row.baseline=summarize(verify(await lab.run(validation)));
      else{
        const es=evolve(weights,random(seed+who*71+step*823),state);
        const t=1-step/steps,sigma=.075+.165*t;
        const population=es.ask(pairs,sigma);
        const scenes=cases(who,reps,12000117+step*473,strike);
        const rows=verify(await lab.run(population.flatMap(lunge=>scenes.map(r=>({...r,lunge})))));
        const fitness=population.map((_,k)=>mean(rows.slice(k*reps,(k+1)*reps).map(reward)));
        es.update(population,fitness,sigma,.027+.091*t);state=es.state();
        row.training=summarize(rows);
      }
      if(step%every===0||step===steps){
        row.validation=summarize(verify(await lab.run(validation.map(r=>({...r,lunge:weights})))));
        if(row.validation.reward>best){
          best=row.validation.reward;
          await save('best',{cfg,step,weights,validation:row.validation});
        }
      }
      row.seconds=(Date.now()-start)/1000;
      await save('latest',{cfg,step,best,weights,state});
      const line=JSON.stringify(row,rounded);
      await appendFile(history,line+'\n');
      console.log(line);
    }
  }finally{await lab.close()}
}
