// Measure the effect of one voice. The previous five alarms select the
// candidate. Exclude the broadcaster from its own audience in every arm.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {continuous,individual,measure} from './loop.mjs';
import {sensitised,seeds} from './weights.mjs';

const [dir,fit,count='64',base='91001']=process.argv.slice(2);
assert(seeds.includes(+fit));mkdirSync(dir,{recursive:true});
const w=sensitised(+fit);

function run(seed,shape){
  const q=continuous(48,seed,w,shape,'silent'),by={},arms={};
  const {loudest,random}=q;
  assert(loudest>=0&&random>=0);
  for(const mode of individual.slice(1)){
    const test=continuous(48,seed,w,shape,mode);
    assert.equal(test.loudest,loudest);assert.equal(test.random,random);
    const rows=arms[mode]=measure(test,q);
    for(const [name,filter] of Object.entries({
      all:()=>true,audience:r=>r.id!==loudest,social:r=>r.band==='quick'&&r.profile==='social',
      quick:r=>r.band==='quick',caller:r=>r.id===loudest,randomAudience:r=>r.id!==random
    })){
      const a=rows.filter(filter);
      const result={n:a.length};
      for(const k of ['held','diverted','committed','laterCommitted','called'])
        result[k]=a.reduce((s,r)=>s+r[k],0);
      by[mode+'/'+name]=result;
    }
    if(mode==='none')assert(!rows.some(r=>r.calls));
    if(mode==='oneOnly')assert(!rows.some(r=>r.calls&&r.id!==loudest));
  }
  for(const [key,on,off,except] of [
    ['single','oneOnly','none',loudest],['remove','repeat','muteOne',loudest],
    ['random','repeat','muteRandom',random]
  ]){
    const r={n:1,gained:0,lost:0,moved:0,stopped:0,social:0,any:0,anyMoved:0};
    for(const x of arms[on]){
      if(x.id===except)continue;
      const y=arms[off][x.id];
      r.gained+=x.held*(1-y.held);r.lost+=y.held*(1-x.held);
      r.moved+=x.committed*(1-y.committed);r.stopped+=y.committed*(1-x.committed);
      if(x.band==='quick'&&x.profile==='social')r.social+=x.held*(1-y.held);
    }
    r.any=+(r.gained>0);r.anyMoved=+(r.moved>0);
    by[key]=r;
  }
  return {seed,loudest,random,by};
}

for(const shape of ['moving','fixed']){
  const records=[];
  for(let j=0;j<+count;j++)records.push(run(+base+j,shape));
  writeFileSync(join(dir,'individual-'+shape+'-'+fit+'.json'),JSON.stringify({fit:+fit,records})+'\n');
  console.log(fit,shape,records.length,'starts x',individual.length,'arms');
}
