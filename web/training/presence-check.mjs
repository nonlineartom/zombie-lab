// Prospective confirmation of the simpler controller. Keep this sample
// separate from the experiment that compared it with the detailed one.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {experiment,moves} from './tandem-arena.mjs';
import {followers,pairs} from './tandem-sample.mjs';
import {batch} from './pack-search.mjs';
import {measure} from './reach-learn.mjs';
import {reachSize} from '../src/packReach.ts';
import {mean,differences,rounded} from './matched.mjs';
import {score} from './hunt-assists.mjs';

export const candidates=[10,12].flatMap(d=>followers.map(i=>[i,(i+d)%26]));
const start=233114351,seconds=3.7;
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const obj=(names,fn)=>Object.fromEntries(names.map(k=>[k,fn(k)]));
const metrics=['reward','any','both','chain','damage','first','low','repeat','early','bites','grips','shape','social','hp','overlap'];
const average=rows=>obj(['stock','presence'],key=>obj(metrics,k=>mean(rows.map(t=>t[key][k]))));
export function confirmed(v){
  return v.reward.lo>0&&v.both.delta>.003&&v.overlap.delta>0&&v.hp.delta>0&&
    v.first.delta<=.025&&v.any.delta>=-.003&&v.shape.delta>=-.003&&v.low.delta<=.003&&
    v.grips.delta>=-.035&&v.bites.delta>=-.015;
}
export async function model(){
  const folder=new URL('../../evidence/hunt/',import.meta.url);
  const p=await read(new URL('reach-presence.json',folder));
  const r=await read(new URL('reach.json',folder));
  assert.equal(r.presence,130);assert.equal(r.training.presence.selected,130);
  assert.equal(r.eligible,false);assert.equal(p.name,'reach');assert.equal(p.detail,false);
  assert.equal(p.weights.length,reachSize);assert.ok(p.weights.every(Number.isFinite));
  return p;
}

if(workerData?.type==='presence-check'){
  const {weights}=workerData.options;
  const lab=await experiment();
  function evaluate(r){
    const m=score({identities:r.roles,events:r.events,damage:r.damage});
    // Retain the original training objective. Report the strict overlap
    // measure as well, rounded to physical ticks and capped at 100 HP.
    return {...measure(r),hp:m.hp,overlap:m.chain};
  }
  function trial(t){
    const play=on=>lab.run({...t,until:Math.round(seconds*50),retain:true,detail:false,
      shared:on?weights:undefined},undefined,true);
    const a=play(false),b=play(true);
    assert.deepEqual(a.roles,b.roles);
    if(t.replay){assert.deepEqual(play(true),b);assert.deepEqual(play(false),a)}
    const stock=evaluate(a),presence=evaluate(b);
    if(!presence.social)assert.deepEqual(stock,presence);
    return {...t,stock,presence};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}
if(isMainThread&&import.meta.main){
  const [folder='results/presence',out=join(folder,'report.json')]=process.argv.slice(2);
  const smoke=!!process.env.SMOKE,n=smoke?24:240;
  const teams=candidates.slice(0,smoke?2:candidates.length);
  const used=[...pairs.map(t=>t.pair),...[4,5,7].flatMap(d=>followers.map(i=>[i,(i+d)%26]))];
  const key=pair=>pair.toSorted((a,b)=>a-b).join();
  assert.equal(new Set(teams.map(key)).size,teams.length);
  const seen=new Set(used.map(key));for(const t of teams)assert.ok(!seen.has(key(t)));
  const frozen=await model();
  const cfg={start:start+(smoke?0:19),n,seconds,moves,teams,smoke,generation:130};
  await mkdir(folder,{recursive:true});
  const setup=join(folder,'setup.json');
  if(process.env.RESUME)assert.deepEqual(await read(setup),{cfg,frozen});
  else await writeFile(setup,JSON.stringify({cfg,frozen})+'\n',{flag:'wx'});
  const lab=batch(import.meta.url,'presence-check',+(process.env.JOBS||5),frozen);
  const all=[],groups=[];
  try{
    for(const [j,pair] of teams.entries()){
      const tasks=Array.from({length:n},(_,k)=>({pair,seed:cfg.start+37*(j*n+k),
        move:moves[Math.floor(k/2)%moves.length],guard:!!(k%2),swap:!!(Math.floor(k/12)%2),replay:k===0}));
      const path=join(folder,'pair-'+j+'.json');
      let rows;
      if(process.env.RESUME)try{rows=await read(path)}catch(e){if(e.code!=='ENOENT')throw e}
      if(!rows){
        rows=await lab.run(tasks);
        await writeFile(path+'.tmp',JSON.stringify(rows)+'\n');await rename(path+'.tmp',path);
      }
      assert.equal(rows.length,n);
      for(const [i,t] of tasks.entries())assert.deepEqual(obj(Object.keys(t),k=>rows[i][k]),t);
      all.push(...rows);groups.push({pair,...average(rows)});
      console.log(j+1,'/',teams.length,all.length,'new starts');
    }
  }finally{await lab.close()}
  const vs=differences(groups,obj(metrics,k=>r=>r.presence[k]-r.stock[k]));
  const report={...cfg,groups,layouts:all.length,summary:average(all),vs,eligible:!smoke&&confirmed(vs),
    guarded:average(all.filter(r=>r.guard)),open:average(all.filter(r=>!r.guard)),
    byMove:obj(moves,k=>average(all.filter(r=>r.move===k)))};
  await writeFile(out+'.tmp',JSON.stringify(report,rounded)+'\n');await rename(out+'.tmp',out);
  console.log('Partner check',report.eligible,vs.reward,vs.hp);
}
