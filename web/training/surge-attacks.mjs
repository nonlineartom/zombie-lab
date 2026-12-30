// Follow every directed rise into contact. Record the physics events and
// body identities so the attribution can be checked without rerunning a solver.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {letters,personas} from '../src/persona.ts';
import {surgeArena} from './surge-arena.mjs';
import {batch} from './pack-search.mjs';
import {differences,mean} from './matched.mjs';
import {schedule,tidy} from './surge-metrics.mjs';
import {fetchStudy,verifyStudy,archive} from './surge-release.mjs';
import {contactTrace} from './guard-openings.mjs';
import {save,read} from './surge-learn.mjs';

const by=(list,f)=>Object.fromEntries(list.map(k=>[k,f(k)]));
const valid=i=>Number.isInteger(i)&&i>=0&&i<26;
const fields=['attempt','one','both','pairedHP','otherHP','strikers','first','opening'];
const duration=4000;

// A hit can follow more than one pair or several consecutive measurements.
// Mark it at most once. Both partners must hit after the SAME observation.
export function aftermath({links,hits},expected,seconds){
  const active=new Set(),struck=new Set(),converted=new Set(),credited=new Set();
  let end=Infinity,total=0,last=0,both=0,pairedHP=0;
  for(const [t,i,hp] of hits){
    assert.ok(valid(i)&&Number.isInteger(hp)&&hp>0&&hp<=100-total);
    assert.ok(t%5===0&&t>=last&&t<=seconds*1000);
    total+=hp;last=t;struck.add(i);
    if(total===100)end=t;
  }
  assert.equal(total,expected.hp);assert.equal(struck.size,expected.attackers);
  assert.equal(hits[0]?.[1]??-1,expected.first);
  assert.equal(links.length,expected.pairs);
  const counted=new Set();last=0;
  for(const [k,i,j] of links){
    const at=k*200;
    assert.ok(Number.isInteger(k)&&k>=15&&at<=seconds*1000&&at>=last&&i!==j&&valid(i)&&valid(j));
    if(at!==last)counted.clear();
    assert.ok(!counted.has(i));counted.add(i);last=at;
    // Keep only observations with the whole four-second horizon in the
    // simulation. Stop admitting new observations when HP has run out.
    if(at+duration>seconds*1000||at>=end)continue;
    active.add(i);active.add(j);
    let left=false,right=false;
    for(let m=0;m<hits.length;m++){
      const [t,who,hp]=hits[m];
      if(t>at+duration)break;
      if(t<=at||(who!==i&&who!==j))continue;
      if(who===i)left=true;else right=true;
      if(!credited.has(m)){credited.add(m);pairedHP+=hp}
      converted.add(who);
    }
    if(left&&right)both=1;
  }
  const result={attempt:+!!active.size,one:+!!converted.size,both,pairedHP,otherHP:total-pairedHP,
    strikers:converted.size,first:+credited.has(0),opening:expected.first>=0?1:0};
  return {result,active,struck,converted};
}

function solve(arena,t,plan,recordDefense){
  let initial,start,roles;
  const runs={};
  for(const [key,config] of Object.entries(plan)){
    const links=[];
    const choices=config.policy?Array(26*3).fill(0):undefined;
    const attempt=arena.run({...t,...config},(h,m)=>{
      if(h.ticks<150)return;
      for(let i=0;i<m.near.length;i++){
        const j=m.near[i];
        if(j>=0&&m.rising[i]&&m.rising[j])links.push([h.ticks/10,i,j]);
      }
    },undefined,choices?(ms,i,id,x,a)=>{choices[3*i+a]++}:undefined);
    const {r}=attempt;
    initial??=attempt.initial;assert.deepEqual(attempt.initial,initial);
    start??=attempt.startXY;assert.deepEqual(attempt.startXY,start);
    const order=r.identities.map(i=>letters[i]).join('');
    roles??=order;assert.equal(order,roles);
    const events=contactTrace(r.events,recordDefense);
    runs[key]={links,...events,stats:tidy(attempt.stats),...(choices?{choices}:{})};
  }
  return {seed:t.seed,roles,runs};
}

export function report(data,test,quick=false,tasks=schedule(true,quick)){
  const keys=Object.keys(test.rows);
  assert.equal(data.length,tasks.length);
  const totals=by(keys,()=>personas.map(()=>({bodies:0,inPair:0,struck:0,afterPair:0})));
  const rows=data.map(({seed,roles,runs},i)=>{
    assert.equal(seed,tasks[i].seed);
    assert.match(roles,/^[afbc]{26}$/);
    assert.deepEqual(Object.keys(runs),keys);
    return by(keys,k=>{
      const x=aftermath(runs[k],test.rows[k][i],tasks[i].seconds);
      for(let j=0;j<26;j++){
        const role=totals[k][letters.indexOf(roles[j])];
        role.bodies++;role.inPair+=+x.active.has(j);role.struck+=+x.struck.has(j);role.afterPair+=+x.converted.has(j);
      }
      return x.result;
    });
  });
  const roles=by(keys,k=>by(personas,role=>totals[k][personas.indexOf(role)]));
  const group=items=>({layouts:items.length,means:by(keys,k=>by(fields,f=>mean(items.map(x=>x[k][f]))))});
  function contrast(a,b){
    return differences(rows,by(fields,f=>x=>x[a][f]-x[b][f]));
  }
  const separate=predicate=>group(rows.filter((_,i)=>predicate(tasks[i])));
  return tidy({seconds:duration/1000,roles,all:group(rows),
    ...(quick?{}:{mixed:separate(t=>t.mode==='hunt'),wild:separate(t=>t.mode==='wild'),
      pilot:separate(t=>!t.pattern),commands:separate(t=>!!t.pattern)}),
    modelVsUsual:contrast('model','usual'),modelVsPrivate:contrast('model','private'),
    fixedVsUsual:contrast('simple','usual'),fixedVsPrivate:contrast('simple','individual')});
}

const tag='surge-attack';
if(workerData?.type===tag){
  const {plan,recordDefense}=workerData.options;
  const arena=await surgeArena({recordDefense});
  parentPort.on('message',tasks=>{
    if(!tasks){arena.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>solve(arena,t,plan,recordDefense)));
  });
}
export async function full(study,plan,quick,workers,dest,tasks=schedule(true,quick),recordDefense=false){
  await mkdir(dest,{recursive:true});
  const raw=join(dest,'traces.json');
  const state=process.env.RESUME==='1'?await read(raw):{tasks,plan,data:[]};
  assert.deepEqual(state.tasks,tasks);assert.deepEqual(state.plan,plan);
  const {data}=state;
  assert.ok(!data.length||recordDefense===!!data[0].runs.usual.contacts);
  const bank=batch(import.meta.url,tag,workers,{plan,recordDefense});
  try{
    while(data.length<tasks.length){
      const chunk=await bank.run(tasks.slice(data.length,data.length+workers));
      for(const row of chunk){
        const i=data.length;
        assert.equal(row.seed,tasks[i].seed);
        for(const [key,x] of Object.entries(row.runs)){
          assert.deepEqual(x.stats,study.test.rows[key][i],key+' on '+row.seed);
          aftermath(x,x.stats,tasks[i].seconds);
          delete x.stats;
        }
        data.push(row);
      }
      await save(raw,state);
      console.log(data.length,'of',tasks.length,'layouts with all six policies reproduced.');
    }
  }finally{await bank.close()}
  const stats=report(data,study.test,quick,tasks);
  return {stats,data};
}

if(isMainThread&&import.meta.main){
  const [command='--verify',root=archive]=process.argv.slice(2);
  const quick=process.env.SMOKE==='1';
  const study=await fetchStudy(root),plan=verifyStudy(study,quick);
  const file=join(root,'attacks.json');
  if(command==='--verify'){
    const {stats,data}=await read(file);
    assert.deepEqual(stats,report(data,study.test,quick));
    console.log('Reconciled paired rushes, attackers and HP across',data.length,'layouts.');
  }else{
    if(quick)assert.notEqual(root,archive);
    const result=await full(study,plan,quick,+(process.env.JOBS||6),command);
    await save(file,result);
    console.log(result.stats.all);
  }
}
