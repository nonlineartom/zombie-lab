// A smaller pack may be enough to carry the wave. Screen these ideas
// only on the earlier calibration starts. Leave the two finalists alone.
import assert from 'node:assert/strict';
import {workerData,parentPort} from 'node:worker_threads';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {batch} from './pack-search.mjs';
import {surgeArena} from './surge-arena.mjs';
import {tests,learned,folder,utility,readNet} from './window-study.mjs';
import {RushWindow} from '../src/rushWindow.ts';
import {windowChoice} from '../src/windowNet.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {summary,tidy} from './surge-metrics.mjs';
import {validate} from './surge-match.mjs';
import {read,save} from './surge-learn.mjs';

export const probes={
  answer:x=>x[37]>=.20,
  call:x=>x[37]+.13*x[46]>=.40,
  lead:x=>x[37]>=.22||x[46]&&x[57],
  guardCall:x=>x[37]>=.16,
  space:x=>x[1]>.34,
  replyAtRange:x=>x[1]>.20&&(x[37]>.10||x[46]),
  split:x=>x[44]||x[47],
  once:x=>x[37]>=.12&&!x[43],
};
const tag='crew-screen',keys=Object.keys(probes);
const tasks=tests(false),short=160,long=tasks.length;
const archive=join(folder,'crews.json');
const map=(names,f)=>Object.fromEntries(names.map(k=>[k,f(k)]));

function rank(rows,usual,options,n){
  const ordinary=summary(usual.slice(0,n));
  const table=map(options,key=>{
    const runs=rows[key].slice(0,n);
    validate(runs,tasks.slice(0,n));
    assert.ok(runs.every(x=>x.use>=0&&x.use<=1));
    const totals=summary(runs);
    const participation=runs.reduce((s,x)=>s+x.use,0)/runs.length;
    return {score:utility(totals,ordinary),participation,totals};
  });
  const order=options.slice().sort((a,b)=>table[b].score-table[a].score);
  return tidy({n,ordinary,table,order});
}
export function describe(rows,usual){
  assert.deepEqual(Object.keys(rows),keys);
  validate(usual,tasks);
  const initial=rank(rows,usual,keys,short);
  const shortlist=initial.order.slice(0,3);
  for(const k of keys)assert.equal(rows[k].length,shortlist.includes(k)?long:short);
  const follow=rank(rows,usual,shortlist,long);
  return {initial,follow};
}
if(workerData?.type===tag){
  const arena=await surgeArena();
  const {model}=workerData.options;
  const suggest=windowChoice({model,rule:learned.guard});
  function run({t,key}){
    let total=0,used=0;
    const window=new RushWindow(26,obstacles,HX,HY,(i,id,x)=>{
      total++;
      const choice=(key==='always'||probes[key](x))?(key==='guardCall'?suggest(i,id,x):2):0;
      used+=+(choice>0);
      return choice;
    });
    const {stats}=arena.run({...t,weights:model.gates,window});
    return {...stats,use:used/total};
  }
  parentPort.on('message',items=>{
    if(!items){arena.close();parentPort.close();return}
    parentPort.postMessage(items.map(run));
  });
}else if(import.meta.main){
  const {model}=await readNet(folder),{rows:controls}=await read(join(folder,'tune.json'));
  const [path='--verify',output=archive]=process.argv.slice(2);
  if(path==='--verify'){
    const {rows,comparison}=await read(output);
    assert.deepEqual(comparison,describe(rows,controls.usual));
    console.log('Reconciled all eight groups and both rounds.',comparison.follow.order);
  }else{
    const bank=batch(import.meta.url,tag,+(process.env.JOBS||4),{model});
    try{
      const rows=existsSync(path)?await read(path):{};
      const q=await bank.run(tasks.slice(0,2).map(t=>({t,key:'always'})));
      assert.deepEqual(tidy(q.map(({use,...x})=>x)),controls.always.slice(0,2));
      async function extend(key,n){
        const list=rows[key]??=[];
        while(list.length<n){
          const group=tasks.slice(list.length,Math.min(n,list.length+20));
          list.push(...tidy(await bank.run(group.map(t=>({t,key})))));
          await save(path,rows);
          console.log(key,list.length,'of',n);
        }
      }
      for(const key of keys)await extend(key,short);
      const top=rank(rows,controls.usual,keys,short).order.slice(0,3);
      for(const key of top)await extend(key,long);
      const comparison=describe(rows,controls.usual);
      // Regenerate examples from both rounds, including a late layout.
      const checks=keys.map((key,i)=>({key,t:tasks[i*17],i:i*17}));
      for(const key of top)checks.push({key,t:tasks.at(-1),i:long-1});
      const results=tidy(await bank.run(checks));
      for(const [j,{key,i}] of checks.entries())assert.deepEqual(results[j],rows[key][i]);
      await save(output,{rows,comparison});
      assert.deepEqual(await read(output),{rows,comparison});
      console.log('Checked 13 chases including both controls.',comparison.follow.order);
    }finally{await bank.close()}
  }
}
