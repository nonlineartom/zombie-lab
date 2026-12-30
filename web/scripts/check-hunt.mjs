// Recheck the published pack comparisons without rewriting a report or
// training any weights. FULL_HUNT_AUDIT=1 also replays every physics trial.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from '../training/hunt-yard.mjs';
import {differences,mean,rounded} from '../training/matched.mjs';
import {batch} from '../training/pack-search.mjs';

const load=async path=>JSON.parse(await readFile(new URL(path+'.json',import.meta.url),'utf8'));
const map=(keys,fn)=>Object.fromEntries(keys.map((key,i)=>[key,fn(key,i)]));
const fixed=x=>JSON.parse(JSON.stringify(x,rounded));
const settings={
  ambush:{n:360,first:63123107,actors:4,seconds:10,modes:['baseline','hunt','flankAll','shuffle']},
  yard:{n:128,first:7600001,actors:11,seconds:16,modes:['baseline','hunt']},
  cast:{n:128,first:61000153,actors:26,seconds:16,modes:['baseline','hunt','unadapted']},
};

function verifyTable(arena,report){
  const {n,first,actors,seconds,modes}=settings[arena],{columns,samples}=report;
  assert.equal(report.layouts,n);assert.equal(report.actors,actors);assert.equal(report.seconds,seconds);
  assert.deepEqual(report.modes,modes);
  assert.deepEqual(columns.slice(0,4),['seed','guard','scatter','mode']);
  const metrics=columns.slice(4);
  assert.equal(metrics.length,25);
  assert.equal(samples.length,n*modes.length*2);
  const rows=samples.map((sample,j)=>{
    const i=Math.floor(j/(modes.length*2)),guard=Math.floor(j/modes.length)%2===0;
    assert.deepEqual(sample.slice(0,4),[first+i*37,guard,arena!=='ambush'&&i%4>=2,modes[j%modes.length]]);
    assert.equal(sample.length,columns.length);
    assert.ok(sample.slice(4).every(Number.isFinite));
    const r=map(columns,(_,k)=>sample[k]);
    assert.equal(r.hpLost,Math.min(100,r.damage));
    assert.equal(r.depleted,+(r.damage>=100));
    assert.equal(r.hit,+(r.damage>0));assert.equal(r.multi,+(r.attackers>1));
    assert.ok(r.attackersToZero<=r.attackers&&r.attackers<=actors);
    assert.ok(r.survival<=seconds&&r.timeToHit<=seconds&&r.timeToTouch<=seconds);
    if(!r.guard)assert.equal(r.parries+r.shoves,0);
    return r;
  });
  // Reproduce the means and resampling intervals from just the published
  // scores. Each layout contributes one paired observation per contrast.
  for(const [key,filter] of [['all',()=>true],['guarded',r=>r.guard],['open',r=>!r.guard]]){
    const data=key==='all'?report:report[key],part=rows.filter(filter);
    const avg=arr=>map(metrics,k=>mean(arr.map(r=>r[k])));
    const groups=[...Map.groupBy(part,r=>r.seed).values()];
    const perStart=groups.map(arr=>map(modes,m=>avg(arr.filter(r=>r.mode===m))));
    for(const mode of modes){
      const group=part.filter(t=>t.mode===mode);
      const result=data.summary[mode];
      assert.equal(result.n,group.length);
      assert.deepEqual(map(metrics,k=>result[k]),fixed(avg(group)),arena+' '+mode+' '+key+' means');
      if(mode==='hunt')continue;
      const stats=differences(perStart,map(metrics,k=>r=>r.hunt[k]-r[mode][k]));
      assert.deepEqual(data.huntMinus[mode],{layouts:n,interval:fixed(stats)},arena+' '+mode+' '+key+' intervals');
    }
  }
  return [...Map.groupBy(rows,t=>t.seed).values()];
}

function measurements(r,columns){
  const result=fixed(r);
  result.timeToHit=result.firstHit??r.seconds;result.timeToTouch=result.firstTouch??r.seconds;
  result.multi=+(r.attackers>1);
  result.depleted=+(r.damage>=100);
  result.farFalls=r.falls-r.bodies.reduce((v,b)=>v+b.fallenNear,0);
  result.survival=r.seconds;
  const attackers=new Set();
  let hp=100;
  for(const event of result.events){
    if(event.damage)attackers.add(event.i);
    hp-=event.damage;
    if(hp<=0){result.survival=event.t;break}
  }
  result.attackersToZero=attackers.size;result.hpLost=100-Math.max(0,hp);
  return map(columns,k=>result[k]);
}

if(!isMainThread){
  const {arena,columns}=workerData.options,{seconds}=settings[arena],all=arena==='cast';
  const rush=await load('../public/hunt-rush');
  const dash=all?await load('../public/hunt-dash'):undefined;
  const config=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,dash,arena);
  const lab=await laboratory({...config,clearScatter:true,all,ambush:arena==='ambush'?'rotate':undefined});
  function replay(group){
    let start;
    for(const trial of group){
      const result=lab.run({...trial,seconds,trace:true});
      start??=result.initial;
      assert.deepEqual(result.initial,start);
      const actual=measurements(result.row,columns);
      for(const k of columns)assert.equal(actual[k],trial[k],
        [arena,trial.seed,trial.mode,trial.guard?'guarded':'open',k,actual[k],'expected',trial[k]].join(' '));
    }
    return group.length;
  }
  parentPort.on('message',jobs=>{
    if(!jobs){lab.close();parentPort.close();return}
    parentPort.postMessage(jobs.map(replay));
  });
}else{
  const full=process.env.FULL_HUNT_AUDIT==='1';
  let checked=0,replayed=0;
  for(const [arena,{n}] of Object.entries(settings)){
    const report=await load('../../evidence/hunt/'+arena);
    const groups=verifyTable(arena,report);
    checked+=report.samples.length;
    console.log(arena,report.samples.length,'scores, means and matched intervals agree');
    const jobs=full?groups:[groups[0],groups[1],groups[2]];
    const workers=batch(import.meta.url,'check-hunt',Math.min(jobs.length,+(process.env.JOBS||1)),
      {arena,columns:report.columns});
    let total=0;
    try{
      for(let i=0;i<jobs.length;i+=24){
        const counts=await workers.run(jobs.slice(i,i+24));
        total+=counts.reduce((x,y)=>x+y,0);
        if(full)console.log(arena,Math.min(n,i+24),'/',n,'starts');
      }
    }finally{await workers.close()}
    assert.equal(total,full?report.samples.length:3*report.modes.length*2);
    replayed+=total;
  }
  console.log('Verified',checked,'chases and reproduced all 25 measurements on',replayed,'physics replays.');
}
