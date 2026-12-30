// Pair the same opening in two real chases and record the risk forecasts
// at each decision. Keep both wins and losses for the shared response.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {guardOpenings} from './guard-openings.mjs';
import {record,verifySurges} from './surge-record.mjs';
import {read,save} from './surge-learn.mjs';
import {folder,fetchWindows,verifyWindows,tests,learned} from './window-study.mjs';

export function checkOffers(route,seconds,expected){
  const {offers}=route;
  assert.equal(offers.length,26);
  const counts=Array(78).fill(0);
  for(const [i,list] of offers.entries()){
    let earliest=1000;
    for(const row of list){
      const [ms,a,near,careful,...outputs]=row;
      assert.ok((near===0||near===1)&&(careful===0||careful===1)&&careful<=near);
      assert.ok(ms%200===0&&ms>=earliest&&ms<seconds*1000);
      earliest=ms+2000;
      assert.ok(a===0||a===1||a===2);
      assert.ok(outputs.length===21&&outputs.every((v,j)=>Number.isInteger(v)&&
        (j%7===6||v>=0&&v<=1000)));
      counts[i*3+a]++;
    }
  }
  if(expected)assert.deepEqual(counts,expected);
  return counts;
}

export function verifyRecords(set,study,audit){
  const tasks=tests(true);
  assert.ok(set.windowed);
  assert.equal(set.fixed,study.tune.pick.simple);
  assert.equal(set.learned,study.tune.pick.model);
  assert.equal(set.release,study.test.report.release);
  assert.equal(set.requiresPeer,learned[set.learned].near);
  verifySurges(set,study,tasks);
  let n=0;
  for(const s of set.entries){
    const i=tasks.findIndex(t=>t.seed===s.seed);
    if(audit)assert.equal(audit.data[i].seed,s.seed);
    for(const [k,data] of Object.entries(s.routes[1])){
      if(audit)assert.deepEqual(data.blocks,guardOpenings(audit.data[i].runs[k],s));
      if(k==='usual'||k==='previous'){
        assert.equal(data.offers,undefined);
        continue;
      }
      const counts=checkOffers(data,s.seconds,audit?.data[i].runs[k].choices);
      for(const [ms,a,near,careful] of data.offers.flat()){
        if(k==='individual'||k==='simple'){
          const use={always:2,gentle:1,nearby:2*near,flock:near,careful};
          assert.equal(a,use[set.fixed],k+' decision at '+ms);
        }else if(set.requiresPeer&&!near)assert.equal(a,0);
      }
      n+=counts.reduce((sum,c)=>sum+c,0);
    }
  }
  return n;
}

if(import.meta.main){
  const [cmd='record',dest='results/window-record.json',root=folder]=process.argv.slice(2);
  const study=await fetchWindows(root),plan=verifyWindows(study);
  if(cmd==='record'){
    const set=await record(study,+(process.env.JOBS||4),plan,tests(true));
    Object.assign(set,{windowed:true,title:'Join the rush',fixed:study.tune.pick.simple,
      requiresPeer:plan.model.policy.rule.near,learned:study.tune.pick.model,release:study.test.report.release});
    console.log('Recorded',verifyRecords(set,study),'opportunities in eight starts.');
    await save(dest,set);
  }else{
    assert.equal(cmd,'--verify');
    const audit=await read(join(root,'attacks.json'));
    const set=await read(dest);
    console.log('Reconciled',verifyRecords(set,study,audit),'choices with the six-way audit.');
  }
}
