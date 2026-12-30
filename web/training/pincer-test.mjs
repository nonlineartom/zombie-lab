// Checkpoint selection uses only the repeated validation scenarios.
// Include the giant and mutant together in a third, unseen formation.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {batch} from './pack-search.mjs';
import {scenes,zeros} from './pincer-bouts.mjs';
import {mean,differences,rounded} from './matched.mjs';

const [dir,out='results/pincer.json',number='480',first='18370051']=process.argv.slice(2);
const input=f=>readFile(join(dir,f),'utf8');
const winner=JSON.parse(await input('best.json'));
const {step,cfg}=JSON.parse(await input('latest.json'));
const history=(await input('history.jsonl')).trim().split('\n').map(JSON.parse);
assert.equal(step,cfg.steps);assert.equal(history.length,step+1);
assert.equal(winner.weights.length,zeros.length);
assert.equal(+winner.validation.reward.toFixed(6),
  Math.max(...history.filter(r=>r.validation).map(r=>r.validation.reward)));
const stride=process.env.STRIDE?JSON.parse(await readFile(process.env.STRIDE,'utf8')).weights:undefined;
const lab=batch(new URL('pincer-learn.mjs',import.meta.url),'pincer',+(process.env.JOBS||4),{stride,release:!!process.env.RELEASE});
const rows=[];
try{
  const starts=scenes(+number,+first,0,true);
  for(let k=0;k<starts.length;k+=40){
    const part=starts.slice(k,k+40);
    const results=await lab.run(part.flatMap(r=>[r,{...r,weights:winner.weights}]));
    for(const [j,t] of part.entries())rows.push({...t,off:results[2*j],on:results[2*j+1]});
    console.log(rows.length,'/',starts.length);
    if(!k)assert.deepEqual(await lab.run(part.slice(0,2)),[results[0],results[2]]);
  }
}finally{await lab.close()}
const fields=f=>Object.fromEntries(Object.keys(rows[0].on).map(k=>[k,f(k)]));
function compare(r){
  const group=s=>fields(k=>mean(r.map(o=>o[s][k])));
  return {n:r.length,off:group('off'),on:group('on'),
    paired:differences(r,fields(k=>o=>o.on[k]-o.off[k]))};
}
const test={first:+first,...compare(rows),byGroup:[0,1,2].map(j=>compare(rows.filter(o=>o.group===j))),
  grouped:Object.fromEntries(['flee','stop','jink','orbit'].map(key=>[key,compare(rows.filter(o=>o.route===key))])),
  guarded:compare(rows.filter(o=>o.guard)),open:compare(rows.filter(o=>!o.guard))};
await writeFile(out,JSON.stringify({cfg,history,winner,test},rounded,2)+'\n');
console.log(JSON.stringify({off:test.off,on:test.on},rounded));
