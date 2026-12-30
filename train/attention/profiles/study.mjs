import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {N,trial,compare,conditions} from './trial.mjs';
import {weights,seeds} from './weights.mjs';
import {profiles} from '../../../web/src/attentionModel.ts';
import {personas} from '../../../web/src/persona.ts';

const fields=['first','ever','visible','held','diverted','peer','decisions','late','switches',
  'sent','away','closer','remaining','cleared','sight','memory','baselineSight',
  'towardA','towardB','both','switchedSide','renewed'];
const columns=['n',...fields,'split','bothGroups','repeatedSwitch','engagedDiverted','driftOnly'];
const total=(rows,k)=>rows.reduce((s,r)=>s+r[k],0);
const summary=rows=>[
  rows.length,...fields.map(k=>+total(rows,k).toFixed(5)),
  +(total(rows,'towardA')>0&&total(rows,'towardB')>0),
  +(total(rows,'towardA')>=3&&total(rows,'towardB')>=3),
  rows.filter(r=>r.switches>=3).length,
  rows.filter(r=>r.ever&&r.diverted).length,rows.filter(r=>!r.ever&&r.diverted).length,
];

function run(seed,d){
  const groups={};
  const control=trial(seed,d,'silent');
  const near=trial(seed,d,'nearSilent');
  const cross=trial(seed,d,'crossSilent');
  const rotations=[];
  for(const mode of conditions){
    if(['silent','nearSilent','crossSilent'].includes(mode))continue;
    const arm=trial(seed,d,mode);
    const rows=compare(mode==='near'?near:mode==='cross'?cross:control,arm);
    groups[mode]=summary(rows);
    if(mode==='moving')rotations.push(...rows);
    if(rows.some(r=>!r.hears)){
      const unaware=rows.filter(r=>!r.hears);
      assert(unaware.every(r=>!r.sent));
      groups[mode+'/unheard']=summary(unaware);
      groups[mode+'/audible']=summary(rows.filter(r=>r.hears));
      groups[mode+'/social']=summary(unaware.filter(r=>r.type===2));
      if(['muted','mutedNoise'].includes(mode))assert(unaware.every(r=>!r.ever));
    }else{
      for(const [k,name] of profiles.entries())groups[mode+'/'+name]=summary(rows.filter(r=>r.type===k));
    }
    if(mode!=='renewed')assert(rows.every(r=>r.cleared));
  }
  for(let rotation=1;rotation<5;rotation++){
    const arm=trial(seed,d,'moving',rotation);
    rotations.push(...compare(control,arm));
  }
  for(let i=0;i<N;i++){
    const same=rotations.filter(r=>r.id===i);
    assert.equal(same.length,5);
    assert.equal(new Set(same.map(r=>r.type)).size,5);
    assert.equal(new Set(same.map(r=>r.role)).size,1);
  }
  for(const [k,name] of profiles.entries()){
    const rows=rotations.filter(r=>r.type===k);
    groups['rotated/'+name]=summary(rows);
    for(const [r,role] of personas.entries()){
      groups['role/'+role+'/'+name]=summary(rows.filter(row=>row.role===r));
    }
  }
  return groups;
}

const [key,to,from='92001',count='128']=process.argv.slice(2);
const fit=Number(key);
assert(seeds.includes(fit)&&to,'node train/attention/profiles/study.mjs FIT OUTPUT [FIRST COUNT]');
const model=weights(fit);
const data={fit,columns,conditions,runs:{}};
for(let seed=+from;seed<+from + +count;seed++){
  data.runs[seed]=run(seed,model);
  if((seed-from+1)%16===0)console.log('fit',fit,'complete through',seed);
}
mkdirSync(to,{recursive:true});
writeFileSync(join(to,'starts-'+fit+'.json'),JSON.stringify(data)+'\n');
