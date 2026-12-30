// Choose the validation winner once. Both zombies can now adapt and
// change one another's opportunities. Check the whole fight, including
// escapes and encounters that never reach a decision point.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {join} from 'node:path';
import {FollowNet} from '../src/followNet.ts';
import {reasons,followSelf,followInputs} from '../src/follow.ts';
import {StrikeNet} from '../src/strike.ts';
import {strikeWeights} from '../src/strikeWeights.ts';
import {parity} from '../tests/follow-net.mjs';
import {experiment,labels,moves} from './tandem-arena.mjs';
import {pairs,followers} from './tandem-sample.mjs';
import {actions} from './follow-sample.mjs';
import {score} from './hunt-assists.mjs';
import {mean,differences} from './matched.mjs';
import {batch} from './pack-search.mjs';

export const variants=['both','solo','present'];
const modes=['keep','rescore',...variants];
const fields=['any','two','chain','follows','hp','hits','first','low','bites','latches','hands','parries','shoves',
  'opportunities','changes','changed','newHit','blocked','miss','strike','release'];
const common=['any','two','chain','follows','hp','hits','first','low','bites','latches','hands','parries','shoves'];
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const obj=(keys,f)=>Object.fromEntries(keys.map((k,j)=>[k,f(k,j)]));
export const teams=[4,7].flatMap(offset=>followers.map(i=>[i,(i+offset)%26]));
export const start=173221411,duration=240,perPair=144;
export async function verify(folders,smoke=false){
  const models={},fits={},trials={};
  let base;
  for(const [i,m] of variants.entries()){
    const [model,fit,fixture]=await Promise.all(['weights','outcomes','follow'].map(k=>load(join(folders[i],k+'.json'))));
    const c=fit.config;
    const error=parity(model,fixture);
    assert.equal(model.name,'follow');
    assert.deepEqual(fit.utility,model.utility);
    assert.equal(model.margin,fit.margin);
    assert.equal(model.peer,m!=='solo');assert.equal(model.memory,m!=='present');
    assert.equal(fit.peer,model.peer);assert.equal(fit.memory,model.memory);
    base??=fit;
    assert.deepEqual(c,base.config);assert.deepEqual(model.utility,base.utility);
    assert.deepEqual(c.reasons,reasons);assert.deepEqual(c.actions,actions);
    assert.deepEqual(c.moves,moves);assert.deepEqual(c.labels,labels);
    assert.deepEqual([c.inputs,c.self,c.width,c.limit,c.until],[followInputs,followSelf,162,175,102]);
    if(!smoke){
      assert.equal(fit.debug,null);assert.deepEqual(c.pairs,pairs);
      assert.deepEqual([c.start,c.n],[162700191,384]);
      assert.equal(fit.history.length,58);
      assert.equal(fit.train.n+fit.validation.n+fit.test.n,c.records);
      for(const t of ['train','validation','test']){
        const ids=c.pairs.flatMap(({split},j)=>t===split?[j]:[]);
        assert.deepEqual(fit[t].pairs,ids);
        assert.equal(fit[t].n,ids.reduce((n,j)=>n+c.counts[j],0));
      }
    }
    assert.equal(fit.best,fit.history.toSorted((a,b)=>a[1]-b[1])[0][0]);
    const best=fit.candidates.filter(r=>r.eligible).sort((a,b)=>b.mean.value-a.mean.value)[0];
    assert.equal(model.margin,best.margin);
    trials[m]={epoch:fit.best,margin:model.margin,value:best.mean.value,error};
    fits[m]=fit;models[m]=model;
  }
  const winner=variants.toSorted((a,b)=>trials[b].value-trials[a].value)[0];
  return {models,fits,trials,winner};
}
export function acceptable(fit,report){
  const test=fit.test.selected,d=test.delta;
  const full=report.vs.keep,control=report.vs.rescore;
  return fit.margin!==null&&test.interval.value.lo>0&&d.hit>=-.005&&d.fall<=.004&&
    d.damage>=0&&d.team>=0&&d.both>=-.004&&d.chain>=-.003&&
    full.hp.delta>.12&&full.hp.lo>0&&full.any.delta>=-.004&&full.two.delta>=-.004&&
    full.chain.delta>=-.004&&full.first.delta<=.03&&full.low.delta<=.004&&
    control.hp.delta>=-.12&&report.summary[report.winner].changed>.04;
}
if(workerData?.type==='follow-check'){
  const nets=obj(variants,m=>new FollowNet(workerData.options[m]));
  const strike=new StrikeNet(strikeWeights);
  const lab=await experiment();
  function trial(t){
    let initial;
    const play=mode=>{
      let opportunities=0,changes=0;
      const counts=obj(reasons,()=>0);
      const react=(x,i,prior,reason)=>{
        counts[reasons[reason]]++;opportunities++;
        let choice=prior;
        if(mode==='rescore'){
          strike.x.set(x.subarray(0,strike.x.length));
          choice=strike.choose(x.indexOf(1,32)-32);
        }else if(mode!=='keep'){
          const model=workerData.options[mode];
          // Failed validation is still measured at zero margin for research.
          choice=nets[mode].choose(x,prior,model.margin??0);
        }
        changes+=+(choice!==prior);
        return choice;
      };
      const r=lab.run({...t,until:duration,react,retain:true},undefined,true);
      if(mode==='keep')initial=r.decision;
      else assert.deepEqual(r.decision,initial,'Approach differed before first response');
      const events=r.events;
      const m=score({identities:r.roles,events,damage:r.damage});
      const next=initial?events.slice(initial.offset).some(e=>e.i===initial.i&&e.damage>0):false;
      return {any:m.hit,two:m.multi,chain:m.chain,follows:m.follows,hp:m.hp,hits:m.hits,
        first:r.first,low:(r.low+r.otherLow)/2,...r.raw,
        opportunities,changes,changed:+(changes>0),newHit:+next,...counts};
    };
    const row={...t,...obj(modes,play)};
    for(const mode of modes){
      if(!row[mode].changed)assert.deepEqual(row[mode],row.keep);
      if(t.replay)assert.deepEqual(play(mode),row[mode]);
    }
    return row;
  }
  parentPort.on('message',jobs=>{
    if(!jobs){lab.close();parentPort.close();return}
    parentPort.postMessage(jobs.map(trial));
  });
}
export function plan(trials,winner,smoke){
  const list=teams.slice(0,smoke?2:teams.length);
  const combined=[...pairs.map(p=>p.pair),...list];
  assert.equal(combined.length,new Set(combined.map(p=>p.toSorted((a,b)=>a-b).join())).size);
  return {trials,winner,smoke,start,teams:list,n:smoke?12:perPair,seconds:duration/50,moves};
}
function tasks(cfg,j){
  return Array.from({length:cfg.n},(_,k)=>({pair:cfg.teams[j],seed:cfg.start+37*(j*cfg.n+k),guard:!!(k%2),
    move:moves[Math.floor(k/2)%moves.length],swap:!!(Math.floor(k/12)%2),replay:k===0}));
}
function summary(rows){
  return obj(modes,m=>obj(fields,k=>mean(rows.map(r=>r[m][k]))));
}
export async function results(cfg,fits,dir){
  const all=[],groups=[];
  for(const [j,pair] of cfg.teams.entries()){
    const rows=await load(join(dir,'pair-'+j+'.json'));
    const jobs=tasks(cfg,j);
    assert.equal(rows.length,jobs.length);
    for(const [i,t] of jobs.entries()){
      const row=rows[i];
      assert.deepEqual(obj(Object.keys(t),k=>row[k]),t);
      for(const m of modes){
        const a=row[m];
        assert.ok(fields.every(k=>Number.isFinite(a[k])));
        assert.ok(a.hp>=0&&a.hp<=100&&a.chain<=a.two&&a.two<=a.any);
        assert.equal(a.any,+(a.hp>0));assert.equal(a.changed,+(a.changes>0));
        assert.equal(a.opportunities,reasons.reduce((s,k)=>s+a[k],0));
        if(!a.changed)assert.deepEqual(a,row.keep);
      }
    }
    all.push(...rows);
    groups.push({pair,...summary(rows)});
  }
  const {winner}=cfg;
  const vs=obj(modes.filter(k=>k!==winner),m=>
    differences(groups,obj(common,k=>g=>g[winner][k]-g[m][k])));
  const report={...cfg,layouts:all.length,summary:summary(all),groups,vs,
    guarded:summary(all.filter(r=>r.guard)),open:summary(all.filter(r=>!r.guard)),
    byMove:obj(moves,m=>summary(all.filter(t=>t.move===m)))};
  report.eligible=!cfg.smoke&&acceptable(fits[winner],report);
  return report;
}

if(isMainThread&&import.meta.main){
  const [joint='../scratch/follow1',solo='../scratch/follow2',present='../scratch/follow3',
    dir='results/follow-check']=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const {models,fits,trials,winner}=await verify([joint,solo,present],smoke);
  const cfg=plan(trials,winner,smoke);
  await mkdir(dir,{recursive:true});
  const file=join(dir,'setup.json');
  if(process.env.RESUME)assert.deepEqual(await load(file),cfg);
  else await writeFile(file,JSON.stringify(cfg)+'\n',{flag:'wx'});
  console.log('Validation winner',winner,trials[winner]);
  const pool=batch(import.meta.url,'follow-check',+(process.env.JOBS||5),models);
  try{
    for(const [j,pair] of cfg.teams.entries()){
      const path=join(dir,'pair-'+j+'.json');
      let rows;
      if(process.env.RESUME)try{rows=await load(path)}catch(e){if(e.code!=='ENOENT')throw e}
      if(!rows){
        rows=await pool.run(tasks(cfg,j));
        await writeFile(path+'.tmp',JSON.stringify(rows)+'\n');await rename(path+'.tmp',path);
      }
      console.log(j+1,'/',cfg.teams.length,'pair',pair.join('/'),(j+1)*cfg.n*modes.length,'whole chases');
    }
  }finally{await pool.close()}
  const report=await results(cfg,fits,dir);
  await writeFile(join(dir,'report.json'),JSON.stringify(report)+'\n');
  console.log('Follow-up',winner,'eligible',report.eligible,'HP loss change',report.vs.keep.hp);
}
