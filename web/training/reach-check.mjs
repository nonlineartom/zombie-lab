// Compare the best checkpoint to both a separately trained presence-only
// model and its own response with neighbour details masked. Partner swaps
// use fresh starts and never cross into the optimisation or selection bank.
import assert from 'node:assert/strict';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {experiment,moves} from './tandem-arena.mjs';
import {measure,neutral} from './reach-learn.mjs';
import {pairs} from './tandem-sample.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';
import {personas} from '../src/persona.ts';

const outputs=['reward','any','both','chain','damage','first','low','repeat','early','bites','grips','shape','social'];
const options=['stock','shared','masked','presence'];
const obj=(names,f)=>Object.fromEntries(names.map((k,j)=>[k,f(k,j)]));
const avg=(rows,keys)=>obj(keys,k=>mean(rows.map(r=>r[k])));
function summarize(rows){
  return obj(options,m=>avg(rows.map(r=>r[m]),outputs));
}
export function accepted({stock:s,shared:a,presence:b}){
  return a.reward>s.reward+.018&&a.both>=s.both+.004&&a.chain>=s.chain+.003&&
    a.damage>=s.damage&&a.any>=s.any-.007&&a.first<=s.first+.03&&a.low<=s.low+.005&&
    a.shape>=s.shape-.006&&a.reward>=b.reward-.02;
}
if(workerData?.type==='reach-check'){
  const {detail,presence}=workerData.options;
  const lab=await experiment();
  parentPort.on('message',jobs=>{
    if(!jobs){lab.close();parentPort.close();return}
    const rows=jobs.map(t=>{
      const play=(w,detail)=>lab.run({...t,shared:w,detail},undefined,true);
      const cases={stock:play(),shared:play(detail,true),masked:play(detail,false),presence:play(presence,false)};
      if(t.replay){
        assert.deepEqual(cases.shared,play(detail,true));
        assert.deepEqual(cases.stock,{...play(neutral,true),social:0});
      }
      return obj(options,m=>{
        const r=cases[m];assert.deepEqual(r.roles,cases.stock.roles);
        return {...measure(r),roles:r.roles,agents:r.details};
      });
    });
    parentPort.postMessage(rows);
  });
}
export async function checkpoint(folder,detail,smoke=false){
  const load=async f=>JSON.parse(await readFile(join(folder,f+'.json'),'utf8'));
  const [last,best,initial,log]=await Promise.all([load('latest'),load('best'),load('step-0'),
    readFile(join(folder,'history.jsonl'),'utf8')]);
  const {cfg}=last;
  const trials=log.trim().split('\n').map(JSON.parse).filter(t=>t.validation);
  if(!smoke){
    assert.equal(cfg.detail,detail);assert.equal(cfg.steps,last.step);
    assert.deepEqual([cfg.steps,cfg.pairs,cfg.reps,cfg.val,cfg.every],[160,14,24,528,10]);
  }
  assert.deepEqual(initial.weights,neutral);
  assert.equal(best.weights.length,neutral.length);assert.ok(best.weights.every(Number.isFinite));
  assert.equal(last.best,best.validation.reward);
  assert.deepEqual(best,await load('step-'+best.step));
  assert.ok(trials.every(r=>r.validation.reward<=last.best+.000001));
  const history=trials.map(({step,validation})=>({step,validation}));
  // A zero update can win. Still test the strongest trained alternative
  // to quantify why it was kept out. Never overturn that validation loss.
  const bestTrained=history.slice(1).sort((a,b)=>b.validation.reward-a.validation.reward)[0];
  const chosen=best.step?best:await load('step-'+bestTrained.step);
  return {cfg,step:chosen.step,selected:best.step,history,weights:chosen.weights};
}

if(import.meta.main&&isMainThread){
  const [joint='results/reach1',single='results/reach2',dest='results/reach-check.json']=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const detail=await checkpoint(joint,true,smoke),presence=await checkpoint(single,false,smoke);
  assert.deepEqual(detail.history[0],presence.history[0]);
  const n=smoke?12:180,start=101310521;
  const teams=pairs.filter(k=>k.split==='test').slice(0,smoke?2:22).map(k=>k.pair);
  const pool=batch(import.meta.url,'reach-check',+(process.env.JOBS||6),{detail:detail.weights,presence:presence.weights});
  const all=[],groups=[];
  try{
    for(const [j,pair] of teams.entries()){
      const tasks=Array.from({length:n},(_,i)=>({
        pair,seed:start+(i+j*n)*23,guard:!!(i%2),move:moves[Math.floor(i/2)%moves.length],until:185,replay:!i,
      }));
      const rows=(await pool.run(tasks)).map((r,i)=>({...r,...tasks[i]}));
      groups.push({pair,...summarize(rows)});all.push(...rows);
      console.log(j+1,'/',teams.length,all.length,'new layouts');
    }
  }finally{await pool.close()}
  const summary=summarize(all);
  const vs=obj(options.filter(m=>m!=='shared'),m=>differences(groups,obj(outputs,k=>r=>r.shared[k]-r[m][k])));
  const roles=obj(options,m=>{
    const members=all.flatMap(r=>r[m].agents.map((z,i)=>({...z,role:r[m].roles[i]})));
    return obj(personas,(_,id)=>{
      const q=members.filter(x=>x.role===id);
      return {n:q.length,...avg(q,['hit','early','damage','grip','bite','repeat','blocked'])};
    });
  });
  const eligible=!smoke&&detail.selected!==0&&accepted(summary);
  const out={n,start,teams,detail:detail.step,presence:presence.step,selected:[detail.selected,presence.selected],seconds:3.7,layouts:all.length,
    summary,vs,roles,eligible,groups,guarded:summarize(all.filter(t=>t.guard)),open:summarize(all.filter(t=>!t.guard)),
    moves:obj(moves,m=>summarize(all.filter(t=>t.move===m)))};
  await writeFile(dest,JSON.stringify(out,rounded)+'\n');
  console.log('Overlapping attacks',summary.stock.chain,'to',summary.shared.chain,'eligible',eligible);
}
