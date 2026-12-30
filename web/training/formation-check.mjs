// Compare actual sampled deals, including the possibility that a draw
// happens to match the normal one. Fresh ten-second chases, both defence
// settings. Select using only the expected score on validation layouts.
import assert from 'node:assert/strict';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {FormationNet,formationSize} from '../src/formationNet.ts';
import {formationInputs,deals} from '../src/formation.ts';
import {ambushTeams} from '../src/ambush.ts';
import {openArena,targets,outcomes,splits,routes} from './formation-sample.mjs';
import {parity} from '../tests/formation.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences} from './matched.mjs';

export const variants=['joint','independent','anatomy'];
const modes=['mixed',...variants];
const fields=['value','hit','two','chain','attackers','hp','early','hold','bite','pincer','upright','falls','threat','first'];
const obj=(names,f)=>Object.fromEntries(names.map((k,j)=>[k,f(k,j)]));
const load=async path=>JSON.parse(await readFile(path,'utf8'));
export const trialStart=142330123;
export async function verify(folders,smoke=false){
  const models={},fits={},trials={};
  let base;
  for(const [i,mode] of variants.entries()){
    const get=k=>load(join(folders[i],k+'.json'));
    const [model,fit,fixture]=await Promise.all(['weights','outcomes','formation'].map(get));
    const c=fit.config;
    assert.equal(model.name,'formation');assert.equal(model.weights.length,formationSize);
    assert.deepEqual(fit.utility,model.utility);
    assert.equal(model.scale,fit.scale);
    assert.equal(model.independent,mode==='independent');assert.equal(model.geometry,mode!=='anatomy');
    assert.equal(fit.independent,model.independent);assert.equal(fit.geometry,model.geometry);
    const error=parity(model,fixture);
    base??=fit;
    assert.deepEqual(c,base.config);assert.deepEqual(model.utility,base.utility);
    assert.deepEqual(c.targets,targets);assert.deepEqual(c.deals,deals);
    assert.deepEqual(c.teams,ambushTeams);assert.deepEqual(c.routes,routes);
    assert.equal(c.inputs,formationInputs);
    if(!smoke){
      assert.equal(c.smoke,false);assert.deepEqual(c.plan,splits);
      assert.deepEqual([c.start,c.count,c.seconds],[120571003,3600,8]);
      assert.equal(fit.history.length,84);
      assert.equal(fixture.x.length,12);
    }
    assert.equal(fit.best,fit.history.slice().sort((a,b)=>a[1]-b[1])[0][0]);
    const best=fit.candidates.filter(t=>t.eligible).sort((a,b)=>b.mean.value-a.mean.value)[0];
    assert.equal(fit.scale,best.scale);
    for(const k of ['validation','test','giant']){
      assert.equal(fit[k].selected.n,c.plan[k]);
      assert.ok(fit[k].selected.peak<=.160001);
    }
    trials[mode]={epoch:fit.best,scale:model.scale,value:best.mean.value,error};
    fits[mode]=fit;models[mode]=model;
  }
  const winner=variants.slice().sort((a,b)=>trials[b].value-trials[a].value)[0];
  return {models,fits,trials,winner};
}

function evaluate(r,utility){
  const v=outcomes(r);
  return {value:v.reduce((s,n,j)=>s+n*utility[j],0),hit:r.hit,two:v[1],chain:v[2],attackers:4*v[3],
    hp:Math.min(100,r.damage),early:v[5],hold:v[6],bite:v[7],pincer:r.pincer,upright:r.upright,
    falls:r.falls,threat:r.threat,first:r.firstHit??r.seconds,draw:deals.findIndex(t=>t.every((k,j)=>r.identities[j]===k))};
}
if(workerData?.type==='formation-check'){
  const {models}=workerData.options;
  const nets=obj(variants,k=>new FormationNet(models[k]));
  const lab=await openArena();
  async function trial(t){
    const row={...t},seen=new Map();
    let start,inputs;
    for(const mode of modes){
      const choose=x=>mode==='mixed'?undefined:deals[nets[mode].pick(x,t.seed,0)];
      const {observed,initial,row:r}=await lab.play(t,choose,10);
      start??=initial;inputs??=observed;
      assert.deepEqual(initial,start);assert.deepEqual(inputs,observed);
      const stats=evaluate(r,models.joint.utility);
      assert.ok(stats.draw>=0);
      if(seen.has(stats.draw))assert.deepEqual(stats,seen.get(stats.draw));
      seen.set(stats.draw,stats);row[mode]=stats;
      if(t.replay){
        const repeated=await lab.play(t,choose,10);
        assert.deepEqual(repeated.row,r);
      }
    }
    return row;
  }
  parentPort.on('message',async tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    const rows=[];
    for(const t of tasks)rows.push(await trial(t));
    parentPort.postMessage(rows);
  });
}
const average=(rows,m)=>obj(fields,k=>mean(rows.map(t=>t[m][k])));
function summarize(rows,winner){
  const grouped=[...Map.groupBy(rows,r=>r.seed).values()];
  const meanByMode=obj(modes,m=>average(rows,m));
  const draws=obj(modes,m=>deals.map((d,j)=>rows.reduce((a,r)=>a+ +(r[m].draw===j),0)));
  const matched=grouped.map(r=>obj(modes,m=>average(r,m)));
  const vs=obj(modes.filter(m=>m!==winner),m=>
    differences(matched,obj(fields,k=>r=>r[winner][k]-r[m][k])));
  const changed=rows.map(r=>deals[r[winner].draw].filter((a,i)=>a!==deals[r.mixed.draw][i]).length);
  return {layouts:grouped.length,chases:rows.length,meanByMode,draws,changed:mean(changed),vs};
}
export function acceptable(fit,summary){
  // Freeze the validation winner. There is no second chance for another
  // candidate if this one fails the independent or transfer checks.
  const test=fit.test.selected,transfer=fit.giant.selected,live=summary.vs.mixed;
  const pass=x=>x.delta.value>0&&x.delta.hit>=-.006&&x.delta.two>=-.005&&x.delta.damage>=-.002;
  return fit.scale>0&&test.interval.value.lo>0&&pass(test)&&pass(transfer)&&
    live.value.delta>.035&&live.hp.delta>=-.25&&live.hit.delta>=-.012&&
    live.two.delta>=-.01&&live.chain.delta>=-.009&&live.falls.delta<=.09;
}
export function trialJobs(i,start=trialStart){
  return [true,false].map(guard=>({seed:start+i*41,group:i%3,
    route:Math.floor(i/3)%routes.length,guard,replay:i<3}));
}
export function results(rows,config,fit){
  const {n,start,winner,smoke}=config;
  assert.equal(rows.length,2*n);
  for(let i=0;i<n;i++){
    for(const [j,t] of trialJobs(i,start).entries()){
      const row=rows[2*i+j];
      assert.deepEqual(obj(Object.keys(t),k=>row[k]),t);
      const byDraw=new Map();
      for(const mode of modes){
        const a=row[mode];
        assert.ok(fields.every(k=>Number.isFinite(a[k])));
        assert.ok(Number.isInteger(a.draw)&&a.draw>=0&&a.draw<deals.length);
        assert.ok(a.hp>=0&&a.hp<=100&&a.hit===+(a.hp>0));
        assert.ok(a.two===+(a.attackers>=2)&&a.chain<=a.two&&a.two<=a.hit);
        assert.equal(row[mode].draw,rows[2*i][mode].draw,'Defence must not affect the draw');
        if(byDraw.has(a.draw))assert.deepEqual(a,byDraw.get(a.draw));
        byDraw.set(a.draw,a);
      }
    }
  }
  const summary=summarize(rows,winner);
  const eligible=!smoke&&acceptable(fit,summary);
  const part=f=>summarize(rows.filter(f),winner);
  return {...config,eligible,summary,guarded:part(r=>r.guard),open:part(r=>!r.guard),
    teams:ambushTeams.map((_,k)=>part(r=>r.group===k)),
    ...(!smoke?{pilot:part(r=>!routes[r.route]),commands:part(r=>routes[r.route])}:{})};
}

if(isMainThread&&import.meta.main){
  const [joint='../scratch/formation1',independent='../scratch/formation2',anatomy='../scratch/formation3',
    dir='results/formation-check']=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const {models,fits,trials,winner}=await verify([joint,independent,anatomy],smoke);
  const n=smoke?6:900,start=trialStart;
  const config={start,n,trials,winner,seconds:10,smoke};
  await mkdir(dir,{recursive:true});
  const file=join(dir,'setup.json');
  if(process.env.RESUME)assert.deepEqual(await load(file),config);
  else await writeFile(file,JSON.stringify(config)+'\n',{flag:'wx'});
  console.log('Validation winner',winner,trials[winner]);
  const pool=batch(import.meta.url,'formation-check',+(process.env.JOBS||5),{models});
  const rows=[];
  try{
    for(let offset=0;offset<n;offset+=30){
      const path=join(dir,'batch-'+offset+'.json'),size=Math.min(30,n-offset);
      const jobs=Array.from({length:size},(_,j)=>j+offset).flatMap(i=>trialJobs(i,start));
      let batchRows;
      if(process.env.RESUME)try{batchRows=await load(path)}catch(e){if(e.code!=='ENOENT')throw e}
      if(!batchRows){
        batchRows=await pool.run(jobs);
        await writeFile(path+'.tmp',JSON.stringify(batchRows)+'\n');await rename(path+'.tmp',path);
      }
      assert.equal(batchRows.length,jobs.length);
      for(const [i,t] of jobs.entries())assert.deepEqual(obj(Object.keys(t),k=>batchRows[i][k]),t);
      rows.push(...batchRows);
      console.log(offset+size,'/',n,'layouts',rows.length*modes.length,'whole chases');
    }
  }finally{await pool.close()}
  const report=results(rows,config,fits[winner]);
  const {eligible,summary}=report;
  await writeFile(join(dir,'report.json'),JSON.stringify(report)+'\n');
  console.log('Pack assignment',winner,'eligible',eligible,'HP change',summary.vs.mixed.hp);
}
