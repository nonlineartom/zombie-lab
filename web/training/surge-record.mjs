// Record complete matches. Highlight a real pair moving together, with
// its nearest neighbours and actual changes of speed before the hit.
import assert from 'node:assert/strict';
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {contactTrace,guardOpenings} from './guard-openings.mjs';
import {WindowNet,windowChoice} from '../src/windowNet.ts';
import {nameOf} from '../src/roster.ts';
import {batch} from './pack-search.mjs';
import {surgeArena} from './surge-arena.mjs';
import {fetchStudy,verifyStudy,archive} from './surge-release.mjs';
import {schedule,tidy} from './surge-metrics.mjs';
import {save} from './surge-learn.mjs';

const cm=x=>Math.round(x*100);
const milli=x=>Math.round(x*1000);
const ids=Array.from({length:26},(_,i)=>i);
export const rolesFor=key=>key==='model'?['private','model','usual','simple','individual','transfer']:
  ['individual','simple','usual','model','private','transfer'];
const menu=(study,primary)=>study.test.rows.previous?
  rolesFor(primary).map(k=>k==='transfer'?'previous':k):
  rolesFor(primary).filter(k=>k!=='transfer'||study.tune.pick.simple!=='transfer');
const up=(mask,i)=>i>=0&&!!(mask&(1<<i));

export function capture(lab,t,plan,expected){
  const table={};
  let names,start,initial,roles;
  const model=plan.model?.policy?.model;
  const advisor=model&&new WindowNet(model);
  const careful=windowChoice({fixed:'careful'});
  for(const [key,config] of Object.entries(plan)){
    const strides=[];
    const offers=advisor&&config.policy?ids.map(()=>[]):undefined;
    const choose=offers&&windowChoice(config.policy);
    const observe=offers?(ms,i,id,x,action)=>{
      // Record an estimate for each possible response on this map.
      // Only one action ran. Check its unrounded choice against the worker.
      assert.equal(choose(i,id,x),action);
      offers[i].push([ms,action,+(x[57]>0),careful(i,id,x),...Array.from(advisor.predict(id,x),milli)]);
    }:undefined;
    const result=lab.run({...t,...config},(h,m)=>{
      assert.equal(h.ticks,10*strides.length);
      if(h.ticks<150){strides.push(null);return}
      let mask=0;
      const samples=ids.map(i=>{
        if(!m.eligible[i])return null;
        if(m.rising[i])mask|=1<<i;
        return [milli(m.speed[i]),milli(m.change[i]),milli(m.advance[i]),m.near[i]];
      });
      strides.push([mask,samples]);
    },undefined,observe);
    const {r,stats}=result;
    if(expected)assert.deepEqual(tidy(stats),expected[key],t.seed+' '+key);
    const titles=r.bodies.map(b=>nameOf(b.id));
    names??=titles;assert.deepEqual(titles,names);
    roles??=r.identities;assert.deepEqual(r.identities,roles);
    initial??=result.initial;assert.deepEqual(initial,result.initial);
    start??=result.startXY.map(cm);assert.deepEqual(result.startXY.map(cm),start);
    const blocks=advisor?guardOpenings(contactTrace(r.events,true),t):undefined;
    table[key]={roles,xy:r.route.flat().map(cm),strides,...(offers?{offers}:{}),...(blocks?{blocks}:{}),
      events:r.events.map(e=>[milli(e.t),e.i,e.kind,e.damage,cm(e.x),cm(e.y)])};
  }
  return {...t,names,start,routes:{[+t.guard]:table}};
}
function dealt(data,at=Infinity){
  let total=0;
  for(const [ms,,,loss] of data.events){
    if(ms>at)break;
    total+=loss;
  }
  return Math.min(100,total);
}
function joined(data,k,i){
  const row=data.strides[k];
  if(!row||!up(row[0],i))return -1;
  const j=row[1][i][3];
  return up(row[0],j)?j:-1;
}
// Seek a simultaneous rise on B that is absent from A. Prefer a pair
// that stays together for several measurements and reaches the player.
export function highlight(a,b){
  let best=null,hp=0;
  const hits=new Map();
  for(const e of b.events){
    if(hp>=100)break;
    if(e[3]&&!hits.has(e[1]))hits.set(e[1],e);
    hp+=e[3];
  }
  // A marked approach must leave a full four seconds to watch for a
  // hit, including the final 200 ms sample at the end of the chase.
  for(let k=15;k+20<b.strides.length;k++){
    const at=k*200;
    if(dealt(a,at)>=100||dealt(b,at)>=100)break;
    for(const who of ids){
      const other=joined(b,k,who);
      if(other<0||joined(a,k,who)===other||joined(a,k,other)===who)continue;
      let length=1;
      while(joined(b,k+length,who)===other)length++;
      const first=hits.get(who);
      const soon=first&&first[0]>at&&first[0]<=at+4000;
      const mutual=joined(b,k,other)===who;
      const score=15*(soon?1:0)+3*+mutual+Math.min(5,length)+
        (b.strides[k][1][who][1]+b.strides[k][1][other][1])/2000;
      if(!best||score>best.score)best={who,other,at,score};
    }
  }
  return best;
}
export function candidates(test,modes,mode,scatter,gain,quick=false,tasks=schedule(true,quick)){
  const [a,b]=modes;
  const rows=test.rows;
  return tasks.map((t,i)=>({...t,i})).filter(t=>t.mode===mode&&t.scatter===scatter&&
    !t.pattern&&t.guard&&rows[b][t.i].pairs>0&&
    (rows[b][t.i].hp-rows[a][t.i].hp)*(gain?1:-1)>0).sort((x,y)=>
      rows[b][y.i].pairs-rows[b][x.i].pairs||x.seed-y.seed);
}
const which=(test,i,keys)=>Object.fromEntries(keys.map(key=>[key,test.rows[key][i]]));
const subset=(plan,keys)=>Object.fromEntries(keys.map(key=>[key,plan[key]]));
const kind='surge-record';
if(workerData?.type===kind){
  const lab=await surgeArena({recordDefense:true});
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(({t,plan,expected,justRank})=>{
      const entry=capture(lab,t,plan,expected);
      if(!justRank)return entry;
      const [a,b]=Object.values(entry.routes[+t.guard]);
      return highlight(a,b);
    }));
  });
}
export async function record(study,workers=4,plan=verifyStudy(study),tasks=schedule(true,false)){
  const {test}=study;
  const primary=test.report.release??test.report.order[0];
  const modes=menu(study,primary),first=modes.slice(0,2);
  const bank=batch(import.meta.url,kind,workers,{});
  const slots=[];
  for(const mode of ['hunt','wild'])for(const scatter of [false,true])for(const gain of [true,false]){
    slots.push({mode,scatter,gain,probes:candidates(test,modes,mode,scatter,gain,false,tasks)});
  }
  try{
    for(let from=0;slots.some(s=>!s.pick);from+=6){
      const jobs=[];
      for(const slot of slots)if(!slot.pick){
        assert.ok(slot.probes.length>from,'No matched surge for '+JSON.stringify([slot.mode,slot.scatter,slot.gain]));
        for(const {i,...t} of slot.probes.slice(from,from+6))jobs.push({slot,t,i});
      }
      const scores=await bank.run(jobs.map(({t,i})=>({t,expected:which(test,i,first),plan:subset(plan,first),justRank:true})));
      for(const [k,spot] of scores.entries())if(spot){
        const {slot,t,i}=jobs[k];
        if(!slot.pick||slot.pick.spot.score<spot.score)slot.pick={t,i,spot};
      }
    }
    const entries=await bank.run(slots.map(({pick:{t,i}})=>({t,plan:subset(plan,modes),expected:which(test,i,modes)})));
    for(const [i,s] of entries.entries()){
      const {at,who,other}=slots[i].pick.spot;
      Object.assign(s,{at,who,other});
      console.log(s.seed,s.names[who],'+',s.names[other],at/1000);
    }
    return {n:26,title:'Yard surges',surge:true,primary,modes,entries};
  }finally{await bank.close()}
}

// Verify every marked pair against the archived counts, not the animation's
// interpolated positions. Speeds on disk have millimetres per second precision.
export function verifyRoute(data,expected,seconds){
  assert.equal(data.strides.length,1+5*seconds);
  assert.ok(data.xy.length===54*5*seconds&&data.xy.every(Number.isInteger));
  assert.ok(data.roles.length===26&&data.roles.every(r=>Number.isInteger(r)&&r>=0&&r<4));
  assert.equal(dealt(data),expected.hp);
  assert.equal(data.events.find(e=>e[3])?.[1]??-1,expected.first);
  let pairs=0,fast=0,edges=0,elevated=0,opportunities=0,previous=0;
  for(const [ms,i,kind,hp,x,y] of data.events){
    assert.ok(ms>=previous&&ms<=seconds*1000&&ms%5===0&&ids.includes(i));
    assert.ok(typeof kind==='string'&&hp>=0&&[hp,x,y].every(Number.isInteger));
    previous=ms;
  }
  for(const [k,item] of data.strides.entries()){
    if(k<15){assert.equal(item,null);continue}
    const [mask,values]=item;
    assert.ok(Number.isInteger(mask)&&mask>=0&&mask<1<<26&&values.length===26);
    for(const i of ids){
      const v=values[i];
      if(!v){assert.ok(!up(mask,i));continue}
      const [speed,change,advance,j]=v;
      assert.ok(v.length===4&&v.every(Number.isInteger)&&speed>=0&&Math.abs(advance)<=speed+1);
      assert.ok(change<=speed+1);
      opportunities++;
      if(up(mask,i)){
        elevated++;
        assert.ok(speed>=620&&change>=220&&advance>=420);
      }else assert.ok(speed<=620||change<=220||advance<=420);
      if(j<0){assert.equal(j,-1);continue}
      assert.ok(j!==i&&values[j]);edges++;
      if(up(mask,i)){fast++;pairs+=+up(mask,j)}
    }
  }
  assert.deepEqual({pairs,fast,edges,elevated,opportunities},
    Object.fromEntries(['pairs','fast','edges','elevated','opportunities'].map(k=>[k,expected[k]])));
}
export function verifySurges(set,study,tasks=schedule(true,false)){
  const {test}=study;
  assert.ok(set.surge&&set.n===26&&set.entries.length===8);
  assert.equal(set.primary,test.report.release??test.report.order[0]);
  assert.deepEqual(set.modes,menu(study,set.primary));
  const [a,b]=set.modes;
  for(const [j,s] of set.entries.entries()){
    const mode=j<4?'hunt':'wild',scatter=!!(j%4>=2),gain=j%2===0;
    const i=candidates(test,set.modes,mode,scatter,gain,false,tasks).find(t=>t.seed===s.seed)?.i;
    assert.ok(i!=null&&s.guard&&!s.pattern&&s.mode===mode&&s.scatter===scatter);
    assert.equal(s.seconds,16);assert.equal(s.names.length,26);assert.equal(s.start.length,54);
    const table=s.routes[1];assert.deepEqual(Object.keys(table),set.modes);
    for(const k of set.modes){
      verifyRoute(table[k],test.rows[k][i],s.seconds);
      assert.deepEqual(table[k].roles,table[a].roles);
    }
    const spot=highlight(table[a],table[b]);
    assert.deepEqual([s.who,s.other,s.at],[spot.who,spot.other,spot.at]);
  }
}

if(isMainThread&&import.meta.main){
  const [root=archive,dest='results/surge-record.json']=process.argv.slice(2);
  const study=await fetchStudy(root);
  const set=await record(study,+(process.env.JOBS||4));
  verifySurges(set,study);
  await save(dest,set);
}
