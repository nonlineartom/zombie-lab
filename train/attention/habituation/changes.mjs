// Whole-crowd interest can hide an exchange of followers. Keep the same
// individual on both sides of each comparison and count both directions.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {matched} from './trial.mjs';
import {sensitised,seeds} from './weights.mjs';
import {starts} from './matched.mjs';

function changes(a,b){
  const r={n:0,heldBoth:0,heldNeither:0,dropped:0,joined:0,first:0,later:0};
  for(const x of a){
    const y=b[x.id];
    assert(x.id===y.id&&x.rate===y.rate&&x.profile===y.profile);
    r.n++;r.first+=x.held;r.later+=y.held;
    if(x.held===y.held)r[x.held?'heldBoth':'heldNeither']++;
    else r[x.held?'dropped':'joined']++;
  }
  assert.equal(r.first+r.joined-r.dropped,r.later);
  return r;
}

const [dir,fit]=process.argv.slice(2);
assert(seeds.includes(+fit));mkdirSync(dir,{recursive:true});
const w=sensitised(+fit);
for(const shape of ['fixed','moving']){
  const records=[];
  for(let j=0;j<starts;j++){
    const seed=82000+j,fixed=shape==='fixed',by={};
    const first=matched(seed,w,{fixed});
    const second=matched(seed,w,{fixed,history:1});
    const last=matched(seed,w,{fixed,history:5});
    const muted=matched(seed,w,{fixed,history:5,mute:'persistent'});
    const noAffinity=matched(seed,{...w,excitement:0},{fixed,history:5});
    const next=matched(seed,w,{fixed,history:5,sound:[.81,.22,.88]});
    for(const arm of [second,last,muted,noAffinity,next])assert.deepEqual(first.initial,arm.initial);
    const groups={
      all:()=>true,persistent:x=>x.band==='persistent',gradual:x=>x.band==='gradual',
      quick:x=>x.band==='quick',quickSocial:x=>x.band==='quick'&&x.profile==='social'
    };
    for(const [g,filter] of Object.entries(groups)){
      for(const [name,x,y] of [
        ['firstToSixth',first,last],['secondToSixth',second,last],['mutedToCalls',muted,last],
        ['addExcitement',noAffinity,last],['changeSound',last,next],
      ])by[name+'/'+g]=changes(x.rows.filter(filter),y.rows);
    }
    records.push({seed,by});
  }
  writeFileSync(join(dir,'changes-'+shape+'-'+fit+'.json'),JSON.stringify({fit:+fit,records})+'\n');
  console.log(fit,shape,records.length,'paired identity counts');
}
