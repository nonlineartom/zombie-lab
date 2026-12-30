// Compare coupled and individually timed approaches on the same streets.
// The nearest visible neighbour can change as trajectories diverge.
// Calculate every result within a layout, then resample whole layouts.
import assert from 'node:assert/strict';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {personas} from '../src/persona.ts';
import {focusSize,pulseSize} from '../src/packPulse.ts';
import {initial,run,routes} from './pulse-arena.mjs';
import {score} from './pulse-learn.mjs';
import {mean,differences,rounded} from './matched.mjs';
import {batch} from './pack-search.mjs';

import {first,settings,experiment,testStart,score as focusScore} from './pulse-focus.mjs';

const base=['coupled','rally','free','solo','scramble','prior'];
const methods=focus=>focus?base.concat(['original','wide']):base;
const obj=(keys,f)=>Object.fromEntries(keys.map((k,j)=>[k,f(k,j)]));
const load=async p=>JSON.parse(await readFile(p,'utf8'));
const metrics=['reward','speed','progress','pressure','active','fastMargin','surge','lull','cycles',
  'paired','chance','excess','brakes','coMotion','spread','rolesLinked','withinSix','highSpeed','peak',
  'conditional','nullConditional','local'];
export async function checkpoint(path,mode,smoke=false){
  const get=k=>load(join(path,k+'.json'));
  const [last,best,seed,log]=await Promise.all([get('latest'),get('best'),get('step-0'),readFile(join(path,'history.jsonl'),'utf8')]);
  const focus=!!last.cfg.focus;
  assert.deepEqual(seed.weights,focus?first:initial);
  assert.equal(best.weights.length,focus?focusSize:pulseSize);assert.ok(best.weights.every(Number.isFinite));
  assert.equal(last.cfg.mode,mode);
  if(!smoke)assert.deepEqual(last.cfg,focus?{...experiment,mode,...settings}:
    {pairs:12,reps:4,steps:120,val:24,every:10,mode,sigma:1.15,rate:1.2,seed:130091});
  assert.equal(last.step,last.cfg.steps);
  const history=log.trim().split('\n').map(JSON.parse);
  assert.equal(history.length,last.step+1);
  for(const [j,r] of history.entries())assert.equal(r.step,j);
  const records=history.filter(t=>t.validation).map(({step,validation})=>({step,validation}));
  for(const r of records){
    const saved=await get('step-'+r.step);
    assert.equal(saved.step,r.step);
    assert.deepEqual(r.validation,JSON.parse(JSON.stringify(saved.validation,rounded)));
    assert.ok(saved.validation.reward<=best.validation.reward);
  }
  assert.equal(last.best,best.validation.reward);
  assert.deepEqual(best,await get('step-'+best.step));
  const alternative=records.filter(t=>t.step>0).sort((a,b)=>b.validation.reward-a.validation.reward)[0];
  const candidate=best.step?best:await get('step-'+alternative.step);
  return {weights:candidate.weights,selected:best.step,step:candidate.step,history:records,cfg:last.cfg};
}
export function plan(joint,control,smoke){
  assert.equal(joint.cfg.focus,control.cfg.focus);
  const modes=methods(joint.cfg.focus);
  return {start:joint.cfg.focus?testStart:216912163,seconds:smoke?4:14,n:smoke?6:24,counts:smoke?[176]:[977,5977],
    mixes:['mixed','wild'],modes,routes,smoke,selected:[joint.selected,control.selected],
    steps:[joint.step,control.step]};
}
export function scenario(cfg,i){
  const n=cfg.counts[Math.floor(i/(cfg.n*2))],j=i%cfg.n;
  return {n,mix:cfg.mixes[Math.floor(i/cfg.n)%2],seconds:cfg.seconds,seed:cfg.start+47*i,
    pose:routes[j%routes.length],way:Math.floor(j/routes.length)%2?1:-1,replay:j===0};
}
export async function parameters(joint,control){
  const out={joint:joint.weights,control:control.weights};
  if(joint.cfg.focus){
    const file=new URL('../../evidence/hunt/pulse-coupled.json',import.meta.url);
    out.original=(await load(file)).weights;
    assert.equal(out.original.length,pulseSize);
  }
  return out;
}
if(workerData?.type==='pulse-check'){
  const {joint,control,original}=workerData.options;
  const modes=methods(original),reward=original?focusScore:score;
  const candidates={solo:control,prior:original?first:initial,original};
  function play(t){
    let start,x,y;
    const row={...t};
    for(const m of modes){
      const weights=candidates[m]??joint;
      const one=()=>run({...t,weights},m==='solo'?'free':m,true);
      const r=one();
      if(t.replay&&m==='coupled')assert.deepEqual(one(),r);
      start??=r.start;x??=r.x;y??=r.y;
      assert.deepEqual(start,r.start);
      let distance=0,shifted=0;
      for(let i=0;i<t.n;i++){
        const d=Math.hypot(x[i]-r.x[i],y[i]-r.y[i]);
        distance+=d;shifted+=+(d>.5);
      }
      row[m]={...r.stats,reward:reward(r.stats),roles:r.roles,distance:distance/t.n,shifted:shifted/t.n};
    }
    return row;
  }
  parentPort.on('message',tasks=>{
    if(!tasks){parentPort.close();return}
    parentPort.postMessage(tasks.map(play));
  });
}
const summarize=(rows,modes)=>obj(modes,m=>obj(metrics.concat(['distance','shifted']),k=>mean(rows.map(r=>r[m][k]))));
function group(rows,modes){
  const fields=['speed','rise','advance'];
  const roles=obj(modes,m=>obj(personas,(name,i)=>obj(fields,k=>mean(rows.map(r=>r[m].roles[i][k])))));
  const vs=obj(modes.slice(1),m=>differences(rows,obj(metrics,k=>r=>r.coupled[k]-r[m][k])));
  return {layouts:rows.length,summary:summarize(rows,modes),roles,vs};
}
export function qualifies({summary:s,vs:v}){
  const a=s.coupled;
  return v.rally.excess.lo>0&&v.free.excess.lo>0&&v.scramble.excess.lo>0&&
    v.solo.excess.delta>0&&v.prior.reward.delta>.02&&v.rally.cycles.delta>.08&&
    v.rally.progress.delta>=-.021&&v.rally.pressure.delta<=.012&&v.rally.active.delta>=-.003&&
    v.rally.withinSix.delta>=-.004&&a.fastMargin>=.10&&v.rally.highSpeed.delta<=.008;
}
export async function results(cfg,folder){
  const {modes}=cfg,focus=modes.includes('original');
  const reward=focus?focusScore:score;
  const rows=[];
  const total=cfg.counts.length*cfg.mixes.length*cfg.n;
  for(let k=0;k<total;k+=6){
    const data=await load(join(folder,'batch-'+k+'.json'));
    assert.equal(data.length,6);
    for(const [j,r] of data.entries()){
      const t=scenario(cfg,k+j);
      assert.deepEqual(obj(Object.keys(t),i=>r[i]),t);
      for(const m of modes){
        const a=r[m];
        assert.ok(metrics.every(key=>Number.isFinite(a[key])));
        assert.ok(Math.abs(a.excess-a.paired+a.chance)<1e-9);
        assert.ok(Math.abs(a.local-a.conditional+a.nullConditional)<1e-9);
        assert.equal(reward(a),a.reward);
      }
      rows.push(r);
    }
  }
  const bySize=cfg.counts.map(n=>{
    const subset=rows.filter(t=>t.n===n);
    const checks=group(subset,modes);
    // Keep the original thresholds. At both scales, also require more
    // completed cycles than the first fit on these fresh layouts.
    const passed=qualifies(checks)&&(!focus||checks.vs.original.cycles.lo>0);
    return {walkers:n,...checks,passed,
      mixes:obj(cfg.mixes,k=>summarize(subset.filter(r=>r.mix===k),modes)),
      familiar:summarize(subset.filter(r=>routes.indexOf(r.pose)<4),modes),
      novel:summarize(subset.filter(r=>routes.indexOf(r.pose)>=4),modes)};
  });
  const eligible=!cfg.smoke&&!!cfg.selected[0]&&bySize.every(t=>t.passed);
  return {...cfg,eligible,layouts:total,bySize};
}
if(isMainThread&&import.meta.main){
  const [root='results/pulse1',solo='results/pulse2',dir='results/pulse-check']=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const joint=await checkpoint(root,'coupled',smoke),control=await checkpoint(solo,'free',smoke);
  const cfg=plan(joint,control,smoke);
  const total=cfg.counts.length*cfg.mixes.length*cfg.n;
  const options=await parameters(joint,control);
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json');
  if(process.env.RESUME){
    assert.deepEqual(await load(setup),cfg);
    assert.deepEqual(await load(join(dir,'models.json')),options);
  }else{
    await writeFile(setup,JSON.stringify(cfg)+'\n',{flag:'wx'});
    await writeFile(join(dir,'models.json'),JSON.stringify(options)+'\n');
  }
  const lab=batch(import.meta.url,'pulse-check',+(process.env.JOBS||3),options);
  try{
    for(let k=0;k<total;k+=6){
      const file=join(dir,'batch-'+k+'.json');
      let data;
      if(process.env.RESUME)try{data=await load(file)}catch(e){if(e.code!=='ENOENT')throw e}
      if(!data){
        data=await lab.run(Array.from({length:6},(_,j)=>scenario(cfg,k+j)));
        await writeFile(file+'.tmp',JSON.stringify(data)+'\n');await rename(file+'.tmp',file);
      }
      console.log(k+6,'/',total,'layouts',data[0].n,'walkers');
    }
  }finally{await lab.close()}
  const report=await results(cfg,dir);
  await writeFile(join(dir,'report.json'),JSON.stringify(report)+'\n');
  for(const t of report.bySize)console.log(t.walkers,'paired surge change',t.vs.rally.excess,'ready',t.passed);
}
