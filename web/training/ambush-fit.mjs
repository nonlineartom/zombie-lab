// Choose how strongly a four-body team commits to a coordinated rush
// when the player follows the yard's normal evasion and defense policies.
// JOBS=3 node training/ambush-fit.mjs results/pincer1/best.json results/ambush-fit.json
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {liveHunt} from '../src/huntPolicy.ts';
import {pincerSize} from '../src/pincer.ts';
import {laboratory} from './hunt-yard.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';

const zero=Array(pincerSize).fill(0);
const keys=['hit','attackers','damage','pincer','nearby','threat','upright','falls','latches','far','score'];
const fields=f=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const sat=x=>Math.max(0,Math.min(1,x));
function measure(row){
  const far=row.bodies.reduce((s,b)=>s+b.falls-b.fallenNear,0);
  const score=6*row.pincer+.9*row.threat+.35*row.nearby+1.1*row.hit+
    .56*sat(row.damage/20)+.58*sat(row.attackers/2)+.21*sat(row.latches)+
    3.5*row.upright-.13*row.falls-.29*far;
  return {...fields(k=>row[k]),score,far};
}
if(workerData?.type==='ambush-fit'){
  const rush=JSON.parse(await readFile(new URL('../public/hunt-rush.json',import.meta.url),'utf8'));
  const base=liveHunt({mix:'mixed',quiet:false,shuffle:0},rush);
  const lab=await laboratory({...base,styles:undefined,pincer:zero,ambush:'rotate'});
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>measure(lab.run(t).row)));
  });
}
if(isMainThread&&import.meta.main){
  const [checkpoint,out,n='156',seed='31203631']=process.argv.slice(2);
  const {weights,step}=JSON.parse(await readFile(checkpoint,'utf8'));
  assert.equal(weights.length,pincerSize);
  const draw=(pace,turn,caution)=>weights.map((w,i)=>i<20?w*pace-(i===5?caution:0):i<60?w:w*turn);
  // Pace, directional gain and the weight of the existing fall forecast.
  const options=[
    [0,0,0],[1,1,0],[.4,1,0],[1,.5,0],[0,1,0],[1,0,0],
    [1,1,4],[.58,.74,4],[1,.72,8],
  ];
  const trials=options.map(([pace,turn,caution],id)=>({id,pace,turn,caution,
    weights:id?draw(pace,turn,caution):zero,rows:[]}));
  const lab=batch(import.meta.url,'ambush-fit',+(process.env.JOBS||3),{});
  const starts=Array.from({length:+n},(_,i)=>({seed:+seed+37*i,seconds:10,guard:i%2===0}));
  try{
    for(let i=0;i<starts.length;i+=6){
      const tasks=starts.slice(i,i+6).flatMap(start=>trials.map(({weights})=>({...start,flank:weights})));
      const rows=await lab.run(tasks);
      for(const [j,row] of rows.entries())trials[j%trials.length].rows.push(row);
      console.log(trials[0].rows.length,'/',starts.length,'x',trials.length);
    }
  }finally{await lab.close()}
  for(const t of trials)t.summary=fields(k=>mean(t.rows.map(r=>r[k])));
  const b=trials[0].summary;
  const scores=trials.map(({id,pace,turn,caution,summary:a})=>({id,pace,turn,caution,...a,
    accepted:a.hit>=b.hit-.014&&a.damage>=b.damage*.96&&a.upright>=b.upright-.024&&
      a.far<=b.far+.084&&a.pincer>=b.pincer&&a.attackers>=b.attackers-.025}));
  const best=scores.filter(x=>x.accepted).sort((a,b)=>b.score-a.score)[0];
  const winner=trials[best.id];
  const comparisons=differences(winner.rows.map((a,i)=>({a,b:trials[0].rows[i]})),
    fields(k=>r=>r.a[k]-r.b[k]));
  const report={step,seed:+seed,n:starts.length,scores,selected:best.id,comparisons,weights:winner.weights};
  await writeFile(out,JSON.stringify(report,null,2)+'\n');
  console.log('Ambush',JSON.stringify(best,rounded));
}
