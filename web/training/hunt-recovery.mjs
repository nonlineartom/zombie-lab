// Count sustained losses of posture separately from briefly dipping out
// of the pose classifier. An upright zombie has to keep its pelvis up,
// while the crawler has to stay belly down. Fixed six-second trials let
// either recover, even after damage has already been dealt.
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {pool} from './interaction-rollout.mjs';
import {approaches} from './strike-sample.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {mean,differences,rounded} from './matched.mjs';
const [out='results/recovery.json',count='200',first='48330891']=process.argv.slice(2);
const {attack,strike,lunges,styles}=liveHunt({mix:'mixed',quiet:false,shuffle:0});
const variants={stock:{},pack:{attack,strike,lunges,styles}};
const keys=Object.keys(variants),seconds=6;
const jobs=approaches(+count*26,+first,true).map(t=>({...t,balance:true,seconds}));
const lab=pool(+(process.env.JOBS||3),true),rows=[];
const measure=r=>{
  const b=r.balance;
  assert.ok(b.losses-b.returned===+!r.finished);
  assert.ok(b.low>=b.longest&&b.low<=seconds&&b.away<=b.low);
  assert.ok(r.mouths<=r.mouthContacts&&r.hands<=r.handContacts&&r.maxForce<=650.001);
  return {hit:+(r.damage>0),damage:r.damage,lost:+(b.losses>0),interruptions:b.losses,
    lostBeforeHit:+(b.losses>0&&b.firstLow<(r.firstHit??seconds+1)),
    sustained:+(b.longest>=.4),prolonged:+(b.longest>=1),low:b.low,
    away:b.away,longest:b.longest,endLow:+!r.finished,unresolved:+(b.endStreak>=.4)};
};
try{
  for(let i=0;i<jobs.length;i+=104){
    const group=jobs.slice(i,i+104);
    const solved=await lab.run(group.flatMap(t=>keys.map(k=>({...t,...variants[k]}))));
    for(const [j,job] of group.entries()){
      const results=solved.slice(j*keys.length,(j+1)*keys.length);
      const [a,b]=results;
      assert.equal(a.id,b.id);assert.equal(a.seed,job.seed);
      assert.deepEqual(a.onset,b.onset);
      rows.push({id:a.id,guard:!!job.defense,stock:measure(a),pack:measure(b)});
    }
    console.log(rows.length,'/',jobs.length);
  }
}finally{await lab.close()}
const fields=f=>Object.fromEntries(Object.keys(rows[0].stock).map(k=>[k,f(k)]));
function summary(sample){
  const r={n:sample.length};
  for(const setting of keys){
    const t=r[setting]=fields(k=>mean(sample.map(v=>v[setting][k])));
    const longest=sample.filter(v=>v[setting].lost).map(v=>v[setting].longest).sort((a,b)=>a-b);
    if(longest.length){
      t.conditionalMedian=longest[Math.floor(longest.length*.5)];
      t.conditionalP90=longest[Math.floor(longest.length*.9)];
      t.recovered=1-t.endLow/t.lost;
    }
  }
  r.packMinusStock=differences(sample,fields(k=>x=>x.pack[k]-x.stock[k]));
  return r;
}
const byRig=Object.fromEntries([...Map.groupBy(rows,r=>r.id)].map(([id,a])=>[id,summary(a)]));
assert.equal(Object.keys(byRig).length,26);
const report={first:+first,seconds,all:summary(rows),byRig,
  guard:summary(rows.filter(r=>r.guard)),open:summary(rows.filter(r=>!r.guard))};
await writeFile(out,JSON.stringify(report,rounded)+'\n');
for(const sample of [report.all,byRig.half_crawler])console.log(sample.n,JSON.stringify(sample.pack,rounded));
