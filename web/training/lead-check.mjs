// Freeze the best validation checkpoint of each fit. Pick motor gain
// on new calibration starts before running the final paired test.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {batch} from './pack-search.mjs';
import {experiment} from './interaction-rollout.mjs';
import {personas} from '../src/persona.ts';
import {fitConfig,trainPlan,cases,startWeights,eligible,strike,pair} from './lead-learn.mjs';
import {mean,rounded,differences} from './matched.mjs';

const models=['neural','fixed'];
const gains=[.25,.5,.75,1];
const fields=['reward','advantage','match','other','correct','wrong','bothHitWithHands','switched',
  'differentDamage','differentTime','hand','both','hit','bite','grip','repeat','early','shape',
  'power','low','fall','value','damage','firstHit','hold'];
const obj=(names,f)=>Object.fromEntries(names.map((k,j)=>[k,f(k,j)]));
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const save=async(file,x)=>{
  await writeFile(file+'.tmp',JSON.stringify(x)+'\n');await rename(file+'.tmp',file);
};
const avg=(rows,keys)=>obj(keys,m=>obj(fields,k=>mean(rows.map(r=>r[m][k]))));
export async function checkpoint(dir,fixed,smoke){
  const get=name=>load(join(dir,name+'.json'));
  const last=await get('latest'),best=await get('best'),initial=await get('step-0');
  if(!smoke)assert.deepEqual(last.cfg,{...trainPlan,...fitConfig,fixed});
  assert.deepEqual(initial.weights,startWeights(fixed));
  assert.equal(last.step,last.cfg.steps);
  assert.equal(last.cfg.fixed,fixed);
  const history=(await readFile(join(dir,'history.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(history.length,last.step+1);
  const checkpoints=[];
  for(const [i,t] of history.entries()){
    assert.equal(t.step,i);
    if(!t.validation)continue;
    const r=await get('step-'+i);
    assert.equal(r.step,i);
    assert.deepEqual(t.validation,JSON.parse(JSON.stringify(r.validation,rounded)));
    assert.ok(r.validation.reward<=best.validation.reward);
    checkpoints.push({step:i,validation:t.validation});
  }
  assert.deepEqual(best,await get('step-'+best.step));
  const alt=checkpoints.filter(t=>t.step>0).sort((a,b)=>b.validation.reward-a.validation.reward)[0];
  const {step,weights}=best.step?best:await get('step-'+alt.step);
  assert.ok(weights.length===initial.weights.length&&weights.every(Number.isFinite));
  return {config:last.cfg,selected:best.step,step,checkpoints,weights};
}
export async function setup(neural,fixed,smoke){
  const a=await checkpoint(neural,false,smoke),b=await checkpoint(fixed,true,smoke);
  assert.deepEqual(a.checkpoints[0].validation,b.checkpoints[0].validation);
  const size=eligible.length*4;
  return {smoke,training:{neural:a,fixed:b},
    calibration:{first:smoke?264130893:264140893,n:smoke?21:12*size},
    test:{first:smoke?265430223:265440223,n:smoke?84:80*size}};
}
const entries=(cfg,selections)=>models.flatMap(m=>(selections?[selections[m].gain]:gains).map(gain=>({
  name:selections?m:m+'-'+gain,gain,weights:cfg.training[m].weights})));
if(workerData?.type==='lead-check'){
  const lab=await experiment(true);
  function trial(t){
    const original=strike(lab,t);
    const data={who:t.who,seed:t.seed,guard:!!t.defense,id:original.id,role:t.role,stock:pair(original,original)};
    for(const {name,weights,gain} of workerData.options){
      const a=strike(lab,t,weights,0,gain),b=strike(lab,t,weights,1,gain);
      assert.deepEqual(original.onset,a.onset);
      assert.equal(original.decision,a.decision);
      if(t.repeat)assert.deepEqual(strike(lab,t,weights,0,gain),a);
      data[name]=pair(a,b);
    }
    if(t.repeat)assert.deepEqual(strike(lab,t),original);
    return data;
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}
async function sample(dir,cfg,split,choices,readOnly){
  const specification={cases:cfg[split],entries:choices};
  const path=join(dir,split+'.json');
  if(readOnly||process.env.RESUME){
    try{assert.deepEqual(await load(path),specification)}
    catch(e){if(readOnly||e.code!=='ENOENT')throw e;await save(path,specification)}
  }else await writeFile(path,JSON.stringify(specification)+'\n',{flag:'wx'});
  const {n,first}=cfg[split];
  const lab=readOnly?null:batch(import.meta.url,'lead-check',+(process.env.JOBS||4),choices);
  const all=[],tasks=cases(first,n);
  try{
    for(let k=0;k<n;k+=84){
      const part=tasks.slice(k,k+84).map((t,i)=>({...t,repeat:!i&&!k}));
      const dest=join(dir,split+'-'+k+'.json');
      let rows;
      if(readOnly||process.env.RESUME)try{rows=await load(dest)}
      catch(e){if(readOnly||e.code!=='ENOENT')throw e}
      if(!rows){
        assert.ok(lab);
        rows=await lab.run(part);
        await save(dest,rows);
      }
      assert.equal(rows.length,part.length);
      for(const [i,t] of part.entries()){
        const r=rows[i];
        assert.equal(r.who,t.who);assert.equal(r.guard,!!t.defense);
        assert.equal(r.role,t.role);assert.equal(r.seed,t.seed);
        for(const m of ['stock',...choices.map(c=>c.name)]){
          const a=r[m];
          assert.ok(fields.every(k=>Number.isFinite(a[k])));
          assert.equal(a.advantage,a.match-a.other);
          assert.equal(a.correct+a.wrong,a.switched);
          assert.equal(a.hand,a.match+a.other);
          assert.ok(a.switched<=a.bothHitWithHands&&a.bothHitWithHands<=a.hand&&a.hand<=a.hit);
        }
        assert.equal(r.stock.advantage,0);
      }
      all.push(...rows);
      if(!readOnly)console.log(split,all.length,'/',n,'starts');
    }
  }finally{await lab?.close()}
  return all;
}
export function safe(delta){
  return delta.hit>=-.01&&delta.damage>=-.36&&delta.fall<=.01&&delta.bite>=-.015&&
    delta.grip>=-.025&&delta.shape>=-.012&&delta.power<=.30&&delta.early>=-.015&&
    delta.value>=-.12&&delta.low<=.004;
}
function select(rows,cfg){
  const summary=avg(rows,['stock',...entries(cfg).map(t=>t.name)]);
  const candidates=obj(models,m=>gains.map(gain=>{
    const a=summary[m+'-'+gain],delta=obj(fields,k=>a[k]-summary.stock[k]);
    const pass=!!cfg.training[m].selected&&safe(delta)&&delta.advantage>.04&&delta.switched>.10;
    return {gain,pass,delta};
  }));
  const selected=obj(models,m=>candidates[m].toSorted((a,b)=>
    (+b.pass- +a.pass)||b.delta.reward-a.delta.reward)[0]);
  const {neural:a,fixed:b}=selected;
  // A tie goes to the fixed control. Never reselect on the test set.
  const winner=(a.pass!==b.pass?a.pass:a.delta.reward>b.delta.reward+.025)?'neural':'fixed';
  return {winner,selected,candidates,baseline:summary.stock};
}
export async function results(dir,cfg,readOnly=false){
  const calibration=select(await sample(dir,cfg,'calibration',entries(cfg),readOnly),cfg);
  const {winner,selected}=calibration;
  const settled=join(dir,'selected.json');
  if(readOnly)assert.deepEqual(await load(settled),calibration);
  else{
    if(process.env.RESUME)try{assert.deepEqual(await load(settled),calibration)}
    catch(e){if(e.code!=='ENOENT')throw e}
    await save(settled,calibration);
    console.log('Frozen',winner,'gain',selected[winner].gain,'calibration',selected[winner].pass);
  }
  const rows=await sample(dir,cfg,'test',entries(cfg,selected),readOnly);
  const methods=['stock',...models];
  const vs=obj(methods.filter(m=>m!==winner),m=>
    differences(rows,obj(fields,k=>r=>r[winner][k]-r[m][k])));
  const summaries=group=>({n:group.length,summary:avg(group,methods)});
  const delta=obj(fields,k=>vs.stock[k].delta);
  const passed=!cfg.smoke&&selected[winner].pass&&safe(delta)&&vs.stock.advantage.lo>.04&&
    vs.stock.switched.delta>.10&&vs.stock.correct.delta>vs.stock.wrong.delta;
  const byRole=obj(personas,(_,i)=>summaries(rows.filter(r=>r.role===i)));
  const bodies=Array.from(Map.groupBy(rows,t=>t.id),([id,group])=>({id,...summaries(group)}));
  return {winner,calibration,eligible:passed,vs,...summaries(rows),byRole,bodies,
    guarded:summaries(rows.filter(r=>r.guard)),open:summaries(rows.filter(r=>!r.guard))};
}
if(isMainThread&&import.meta.main){
  const [neural='results/lead1',fixed='results/lead2',dir='results/lead-check']=process.argv.slice(2);
  const cfg=await setup(neural,fixed,!!process.env.SMOKE);
  await mkdir(dir,{recursive:true});
  const file=join(dir,'setup.json');
  if(process.env.RESUME)assert.deepEqual(await load(file),cfg);
  else await writeFile(file,JSON.stringify(cfg)+'\n',{flag:'wx'});
  const report=await results(dir,cfg);
  await save(join(dir,'report.json'),report);
  console.log('Lead hand',report.winner,'eligible',report.eligible,'first hit preference',report.vs.stock.advantage);
}
