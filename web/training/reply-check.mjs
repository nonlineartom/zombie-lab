// New test of a narrow hypothesis suggested by the first follow-up study.
// Keep its validation winner and margin frozen. Only the unblocked damage
// branch can switch technique. No decision resets contact lockouts.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {FollowNet} from '../src/followNet.ts';
import {reasons} from '../src/follow.ts';
import {StrikeNet} from '../src/strike.ts';
import {strikeWeights} from '../src/strikeWeights.ts';
import {experiment,labels,moves} from './tandem-arena.mjs';
import {followers,pairs} from './tandem-sample.mjs';
import {teams,acceptable,duration} from './follow-check.mjs';
import {score} from './hunt-assists.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';
import {random} from './interaction-rollout.mjs';

const shift=k=>followers.map(i=>[i,(i+k)%26]);
const decisions=shift(5),fights=[...shift(10),...shift(12)];
const union=[...pairs.map(p=>p.pair),...teams,...decisions,...fights];
assert.equal(new Set(union.map(p=>p.toSorted((a,b)=>a-b).join())).size,union.length);
const methods=['keep','rescore','reply'];
const outcomes=[...labels,'value'];
const measures=['any','two','chain','follows','hp','hits','first','low','bites','latches','hands',
  'parries','shoves','opportunities','changes','changed','replyHit'];
const obj=(keys,fn)=>Object.fromEntries(keys.map((k,j)=>[k,fn(k,j)]));
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const save=async(file,x,clean)=>{
  await writeFile(file+'.tmp',JSON.stringify(x,clean)+'\n');await rename(file+'.tmp',file);
};
const clean=reasons.indexOf('strike');
assert.equal(clean,2);
const avg=(rows,fields)=>obj(fields,k=>mean(rows.map(r=>r[k])));

export function protocol(smoke=false){
  const plan=(start,n,list)=>({start:start+(smoke?0:17),n:smoke?24:n,teams:smoke?list.slice(0,2):list});
  return {smoke,trigger:reasons[clean],source:'solo',margin:.05,methods,moves,limit:175,until:102,duration,
    isolate:plan(296330197,384,decisions),fight:plan(302730433,240,fights)};
}

function jobs(cfg,j){
  return Array.from({length:cfg.n},(_,k)=>({pair:cfg.teams[j],seed:cfg.start+37*(j*cfg.n+k),
    guard:!!(k%2),move:moves[Math.floor(k/2)%moves.length],swap:!!(Math.floor(k/12)%2),replay:k===0}));
}

if(workerData?.type==='reply-check'){
  const {cfg,model}=workerData.options;
  const net=new FollowNet(model),strike=new StrikeNet(strikeWeights);
  const lab=await experiment();
  function samePrefix(a,b){
    assert.deepEqual(a.roles,b.roles);
    assert.deepEqual(a.decision,b.decision);
    if(!a.decision){assert.deepEqual(a.events,b.events);return}
    const {reason,offset,i}=a.decision;
    assert.equal(reason,clean);
    assert.deepEqual(a.events.slice(0,offset),b.events.slice(0,offset));
    assert.ok(a.events.slice(0,offset).some(e=>e.i===i&&e.damage>0));
  }
  function isolate(t){
    const play=change=>{
      let choice;
      const react=(x,i,prior,reason,decision)=>{
        if(i||reason!==clean||decision)return;
        choice=change?net.choose(x,prior):prior;
        return choice;
      };
      const r=lab.run({...t,limit:cfg.limit,until:cfg.until,retain:true,react});
      return r?{...r,choice}:null;
    };
    const a=play(false);
    if(!a)return t;
    const b=play(true);
    assert.ok(b);samePrefix(a,b);
    assert.equal(a.active,cfg.until);assert.equal(b.active,cfg.until);
    if(a.choice===b.choice)assert.deepEqual(a,b);
    if(t.replay)assert.deepEqual(play(true),b);
    const value=r=>r.y.reduce((v,y,k)=>v+y*model.utility[r.roles[0]][k],0);
    const metrics=r=>({...obj(labels,(_,k)=>r.y[k]),value:value(r)});
    return {...t,opportunity:{role:a.roles[0],before:a.choice,after:b.choice,k:a.decision.k,
      changed:+(a.choice!==b.choice),keep:metrics(a),reply:metrics(b)}};
  }
  function fight(t){
    let a;
    function run(mode){
      let opportunities=0,changes=0;
      const react=(x,i,prior,reason)=>{
        if(reason!==clean)return;
        opportunities++;
        let choice=prior;
        if(mode==='rescore'){
          strike.x.set(x.subarray(0,strike.x.length));
          choice=strike.choose(x.indexOf(1,32)-32);
        }else if(mode==='reply')choice=net.choose(x,prior);
        changes+=+(choice!==prior);
        return choice;
      };
      const r=lab.run({...t,until:duration,react,retain:true},undefined,true);
      a??=r;samePrefix(a,r);
      if(!changes)assert.deepEqual(a.events,r.events);
      const m=score({identities:r.roles,events:r.events,damage:r.damage});
      const d=r.decision;
      return {any:m.hit,two:m.multi,chain:m.chain,follows:m.follows,hp:m.hp,hits:m.hits,first:r.first,
        low:(r.low+r.otherLow)/2,...r.raw,opportunities,changes,changed:+(changes>0),
        replyHit:+!!(d&&r.events.slice(d.offset).some(e=>e.i===d.i&&e.damage>0))};
    }
    const row={...t,...obj(methods,run)};
    for(const m of methods){
      assert.equal(row.keep.first,row[m].first);
      assert.equal(row.keep.any,row[m].any);
      if(!row[m].changed)assert.deepEqual(row.keep,row[m]);
      if(t.replay)assert.deepEqual(row[m],run(m));
    }
    if(t.replay){
      const ordinary=lab.run({...t,until:duration,retain:true},undefined,true);
      assert.deepEqual(ordinary.events,a.events);
    }
    return row;
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(({part,...t})=>part==='isolate'?isolate(t):fight(t)));
  });
}

// A body pairing is the sampling unit. Different pairings can yield
// different numbers of strikes, so recompute the denominator each time.
export function conditional(records){
  const rows=records.flat(),groups=records.length;
  assert.ok(rows.length>0&&groups>1);
  const rng=random(737103);
  const counts=records.map(g=>g.length),selected=rows.map(r=>r.reply),original=rows.map(r=>r.keep);
  const keep=avg(original,outcomes),reply=avg(selected,outcomes);
  const delta=obj(outcomes,k=>reply[k]-keep[k]);
  const sample=Array.from({length:2000},()=>Array.from({length:groups},()=>Math.floor(rng()*groups)));
  const interval=obj(outcomes,k=>{
    const sums=records.map(g=>g.reduce((s,r)=>s+r.reply[k]-r.keep[k],0)),dist=[];
    for(const ids of sample){
      let n=0,s=0;
      for(const j of ids){n+=counts[j];s+=sums[j]}
      if(n)dist.push(s/n);
    }
    dist.sort((a,b)=>a-b);
    assert.ok(dist.length);
    return {delta:delta[k],lo:dist[Math.floor(dist.length*.025)],hi:dist[Math.ceil(dist.length*.975)-1]};
  });
  return {n:rows.length,counts,changed:mean(rows.map(r=>r.changed)),keep,reply,delta,interval};
}

export function report(cfg,samples){
  const byPair=samples.isolate.map(group=>group.flatMap(r=>r.opportunity?[r.opportunity]:[]));
  const test=conditional(byPair);
  const summary=rows=>obj(methods,m=>avg(rows.map(r=>r[m]),measures));
  const groups=samples.fight.map(summary),rows=samples.fight.flat();
  const vs=obj(['keep','rescore'],m=>differences(groups,obj(measures,k=>r=>r.reply[k]-r[m][k])));
  const trial={...cfg,layouts:rows.length,groups,winner:'reply',summary:summary(rows),vs,
    isolated:test,guarded:summary(rows.filter(r=>r.guard)),open:summary(rows.filter(r=>!r.guard))};
  // Use exactly the first experiment's launch criteria. A cue after
  // damage must never influence the first hit, even at solver precision.
  assert.equal(vs.keep.any.delta,0);assert.equal(vs.keep.first.delta,0);
  trial.eligible=!cfg.smoke&&acceptable({margin:cfg.margin,test:{selected:test}},trial);
  return trial;
}

if(isMainThread&&import.meta.main){
  const [src='../evidence/hunt/follow-weights.json',dir='results/reply-check',out=join(dir,'report.json')]=process.argv.slice(2);
  const cfg=protocol(!!process.env.SMOKE),model=await load(src);
  assert.deepEqual([model.name,model.peer,model.memory,model.margin],['follow',false,true,cfg.margin]);
  new FollowNet(model);
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json'),readOnly=!!process.env.READ_ONLY;
  if(readOnly||process.env.RESUME)assert.deepEqual(await load(setup),{cfg,model});
  else await writeFile(setup,JSON.stringify({cfg,model})+'\n',{flag:'wx'});
  const pool=readOnly?null:batch(import.meta.url,'reply-check',+(process.env.JOBS||5),{cfg,model});
  const samples={};
  try{
    for(const part of ['isolate','fight']){
      samples[part]=[];
      for(const [j,pair] of cfg[part].teams.entries()){
        const file=join(dir,part+'-'+j+'.json'),tasks=jobs(cfg[part],j);
        let rows;
        if(readOnly||process.env.RESUME)try{rows=await load(file)}catch(e){if(readOnly||e.code!=='ENOENT')throw e}
        if(!rows){
          rows=await pool.run(tasks.map(t=>({...t,part})));
          await save(file,rows);
        }
        assert.equal(rows.length,tasks.length);
        for(const [i,t] of tasks.entries()){
          assert.deepEqual(obj(Object.keys(t),k=>rows[i][k]),t);
          const r=rows[i];
          if(part==='fight'){
            for(const m of methods){
              assert.ok(measures.every(k=>Number.isFinite(r[m][k])));
              assert.equal(r[m].first,r.keep.first);
              assert.equal(r[m].any,r.keep.any);
              if(!r[m].changed)assert.deepEqual(r[m],r.keep);
            }
          }else if(r.opportunity){
            const a=r.opportunity;
            assert.ok(a.k>0&&a.k<cfg.limit);
            assert.ok(outcomes.every(k=>Number.isFinite(a.keep[k])&&Number.isFinite(a.reply[k])));
            if(!a.changed)assert.deepEqual(a.keep,a.reply);
          }
        }
        samples[part].push(rows);
        console.log(part,j+1,'/',cfg[part].teams.length,pair.join('/'),'starts',(j+1)*tasks.length);
      }
    }
    const result=report(cfg,samples);
    await save(out,result,rounded);
    console.log('Matched first hits,',result.isolated.n,'individual decisions,',result.layouts,'complete starts. Eligible',result.eligible);
  }finally{await pool?.close()}
}
