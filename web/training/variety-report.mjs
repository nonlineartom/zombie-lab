// All 28 comparisons made from eight draws share a layout. Keep that
// layout whole in every resample. Do not count hit vs miss as a new body.
import assert from 'node:assert/strict';
import {differences,mean,rounded} from './matched.mjs';

const paces=['usual','surges'],draws=['fixed','shuffled'];
const by=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const count=(items,f)=>items.reduce((n,x)=>n+(f(x)?1:0),0);

function readRun({roles,hits,falls},seconds){
  assert.match(roles,/^[afbc]{26}$/);
  let hp=0,last=0,follow=false;
  const seen=new Map();
  for(const [t,i,kind,loss] of hits){
    assert.ok(t>=last&&t%5===0&&t<=seconds*1000);
    assert.ok(Number.isInteger(i)&&i>=0&&i<26);
    assert.ok(kind==='hand'||kind==='mouth');
    assert.ok(Number.isInteger(loss)&&loss>0&&hp+loss<=100);
    for(const [j,u] of seen)if(i!==j&&t-u<800)follow=true;
    hp+=loss;last=t;seen.set(i,t);
  }
  assert.ok(Number.isInteger(falls)&&falls>=0);
  const [time,first,kind]=hits[0]??[null,-1,null];
  return {hp,time,first,kind,role:roles[first],follow,falls,mask:[...seen.keys()].reduce((v,i)=>v|(1<<i),0)};
}
export function compare(runs,seconds){
  const items=runs.map(x=>readRun(x,seconds));
  const hits=items.filter(d=>d.first>=0);
  const bodies=new Set(hits.map(d=>d.first));
  const teams=new Set(items.map(x=>x.mask));
  const out={unique:bodies.size,teams:teams.size,n:items.length,hit:hits.length,
    follow:count(items,i=>i.follow),hp:mean(items.map(i=>i.hp)),falls:mean(items.map(i=>i.falls)),
    pairs:0,both:0,single:0,body:0,role:0,kind:0,timing:0,team:0};
  for(const [i,a] of items.entries())for(const b of items.slice(0,i)){
    out.pairs++;out.team+=+(a.mask!==b.mask);
    if(a.first<0||b.first<0){out.single+=+(a.first!==b.first);continue}
    out.both++;out.body+=+(a.first!==b.first);
    out.role+=+(a.role!==b.role);out.kind+=+(a.kind!==b.kind);
    out.timing+=+(Math.abs(a.time-b.time)>=500);
  }
  return out;
}
function one(row){
  const {task,usual,surges}=row;
  const order=usual.initial.roles;
  const sequence=v=>[v.initial,...v.shuffled].map(x=>x.roles);
  assert.deepEqual(sequence(usual),sequence(surges));
  for(const k of paces){
    assert.equal(row[k].initial.roles,order);
    assert.ok(row[k].fixed.every(r=>r.roles===order));
    for(const d of draws)assert.equal(row[k][d].length,task.draws-1);
  }
  return {task,...by(paces,k=>by(draws,d=>compare([row[k].initial,...row[k][d]],task.seconds)))};
}
function group(items){
  if(!items.length)return null;
  return {layouts:items.length,...by(paces,k=>by(draws,d=>{
    const a=items.map(x=>x[k][d]),total=f=>a.reduce((s,b)=>s+b[f],0);
    const both=total('both');
    return {unique:mean(a.map(b=>b.unique)),multiple:count(a,b=>b.unique>=2),three:count(a,b=>b.unique>=3),
      teams:mean(a.map(b=>b.teams)),n:total('n'),hit:total('hit'),follow:total('follow'),
      hp:mean(a.map(b=>b.hp)),falls:mean(a.map(b=>b.falls)),
      pairs:total('pairs'),both,single:total('single'),team:total('team'),
      ...by(['body','role','kind','timing'],total)};
  }))};
}
export function summarize(data){
  assert.ok(data.length>1);
  assert.equal(new Set(data.map(d=>d.task.seed)).size,data.length);
  const items=data.map(one);
  // Difference in the number of distinct opening bodies on each layout.
  // Report each difference as an observation of variability, never a
  // measure of what a human could infer from visible movement.
  const changes=differences(items,{
    withSurges:r=>r.surges.fixed.unique-r.usual.fixed.unique,
    shuffle:r=>r.usual.shuffled.unique-r.usual.fixed.unique,
    shuffleWithSurges:r=>r.surges.shuffled.unique-r.surges.fixed.unique,
  });
  const where=f=>group(items.filter(({task})=>f(task)));
  const report={chases:data.reduce((s,x)=>s+2*(2*x.task.draws-1),0),changes,all:group(items),
    automatic:where(t=>!t.pattern),commands:where(t=>t.pattern),mixed:where(t=>t.mode==='hunt'),wild:where(t=>t.mode==='wild')};
  return JSON.parse(JSON.stringify(report,rounded));
}
