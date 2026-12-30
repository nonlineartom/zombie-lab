// Build the offline inspector from recorded solver states and unrounded metrics.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {trial,compare,N} from './trial.mjs';
import {seeds,weights} from './weights.mjs';
import {profiles} from '../../../web/src/attentionModel.ts';
import {personas} from '../../../web/src/persona.ts';

const modes=['silent','split','moving','partial','muted','facing','leaders','fixed','shuffled',
  'duplicate','corroborated','reject','renewed','late','solo','weak'];
const data={profiles,roles:personas,starts:[]};
for(let k=0;k<6;k++){
  const seed=92001+k,fit=seeds[k%3],d=weights(fit);
  const control=trial(seed,d,'silent',0,true);
  const runs={};
  for(const mode of modes){
    for(let rotation=0;rotation<(mode==='moving'?5:1);rotation++){
      const result=mode==='silent'?control:trial(seed,d,mode,rotation,true);
      const rows=compare(control,result);
      const key=rotation?mode+rotation:mode;
      assert.equal(result.frames.length,61);
      assert(result.frames.every(frame=>frame.length===N));
      const outcomes=rows.map(r=>mode==='split'?r.towardA?1:r.towardB?2:0:r.diverted);
      runs[key]={frames:result.frames,events:result.events,types:result.types,
        heard:mode==='silent'?Array(N).fill(0):Array.from(result.hearing),
        outcomes,held:rows.map(r=>r.held)};
    }
  }
  const {roles,ex,ey}=control;
  data.starts.push({seed,fit,roles,ex,ey,runs});
  console.log(seed,fit,'split A/B',...[1,2].map(j=>runs.split.outcomes.filter(k=>k===j).length),
    'partial',runs.partial.outcomes.reduce((a,b)=>a+b,0),'muted',runs.muted.outcomes.reduce((a,b)=>a+b,0));
}
const path=fileURLToPath(new URL('./replay.html',import.meta.url));
const target=process.argv.slice(2).find(s=>s!=='--verify')||'evidence/hunt/attention/profiles/Five_profiles.html';
const source=readFileSync(path,'utf8');
assert.equal(source.split('__RECORDS__').length,2);
const records=gzipSync(JSON.stringify(data),{level:9}).toString('base64');
const html=source.replace('__RECORDS__',records);
if(process.argv.includes('--verify'))assert.equal(readFileSync(target,'utf8'),html);
else writeFileSync(target,html);
console.log(target,html.length,'characters');
