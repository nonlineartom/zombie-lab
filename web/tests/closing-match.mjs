import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {schedule,deal,damage,gate,select,report,score,splitStudy} from '../training/closing-match.mjs';
import {rounded} from '../training/matched.mjs';

const cut=process.env.SPLIT==='1'?splitStudy:undefined;
const tune=schedule(false,false,cut),check=schedule(true,false,cut);
assert.equal(new Set([...check,...tune].map(t=>t.seed)).size,cut?1840:960);
for(const jobs of [tune,check]){
  assert.equal(jobs.filter(t=>t.pattern).length,jobs.length/5);
  assert.equal(jobs.filter(t=>t.guard).length,jobs.length*.75);
  assert.equal(jobs.filter(t=>t.scatter).length,jobs.length/2);
  const modes=Object.fromEntries([...Map.groupBy(jobs,t=>t.mode)].map(([k,v])=>[k,v.length]));
  assert.deepEqual(modes,{hunt:jobs.length/2,wild:jobs.length/2});
  const patterns=Map.groupBy(jobs.filter(t=>t.pattern),t=>t.pattern);
  assert.equal(patterns.size,5);
  assert.ok([...patterns.values()].every(group=>Math.abs(group.length-jobs.length/25)<1));
}
const strike=(t,i,damage)=>({t,i,damage});
const clever=new Set([3,25]);
const cap=damage([strike(.2,2,0),strike(.3,1,94),strike(.4,3,8),strike(.5,25,2)],clever);
assert.deepEqual(cap,{pack:100,hp:3,hit:.5,mask:8,first:0,rush:1});
const alone=damage([strike(.1,25,10),strike(.4,25,4)],clever);
assert.deepEqual(alone,{pack:14,hp:7,hit:.5,mask:1<<25,first:1,rush:0});
assert.equal(damage([strike(.1,1,1),strike(.9,25,7)],clever).rush,0);
assert.equal(damage([strike(.1,1,1),strike(.895,25,7)],clever).rush,1);
assert.equal(score({hit:.2,near:2,fall:.4}),15);
const bins=[.25,.5,0,.25];
assert.deepEqual([0,.249,.25,.500,.749,.75,.999].map(x=>deal(bins,x)),[0,0,1,1,1,3,3]);
const hold={fall:{delta:.07},teamFalls:{delta:.55},pack:{delta:0},near:{delta:.02}};
const all={totals:{early:{turn:.17},hold:{turn:.2}},advantage:{hold,random:{score:{delta:.25}},wide:{score:{delta:.001}}}};
const pilot={advantage:{hold:{hit:{delta:.02,lo:.001}}}};
const choice={learned:'early',fixed:'wide'};
assert.ok(Object.values(gate(all,pilot,choice)).every(Boolean));
pilot.advantage.hold.hit.lo=0;hold.fall.delta=.071;all.totals.early.turn=.16;
const misses=gate(all,pilot,choice);
assert.equal(misses.hit,false);assert.equal(misses.balance,false);assert.equal(misses.turns,false);

async function checkReport(file,selection){
  const {rows,...published}=JSON.parse(await readFile(file,'utf8'));
  const rebuilt=report(rows,published.smoke,selection,cut);
  assert.deepEqual(JSON.parse(JSON.stringify(rebuilt,rounded)),published);
  console.log(file,rows.length,'layouts and all reported comparisons reproduced.');
  return rows;
}
if(process.argv[2]){
  const first=await checkReport(join(process.argv[2],'report.json'),null);
  await checkReport(join(process.argv[3],'report.json'),select(first,cut));
}
console.log('Clever selection, paired starts, same-mix control and damage accounting passed.');
