// The same sound, timing, direction, path length and hearing radius at
// three distances from the district centre. Replace all six presentations.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {continuous,measure} from './loop.mjs';
import {sensitised,seeds} from './weights.mjs';

const [dir,fit,shift]=process.argv.slice(2);
assert(seeds.includes(+fit)&&[0,12,24].includes(+shift));
mkdirSync(dir,{recursive:true});
const w=sensitised(+fit),n=6000;
const earlier=JSON.parse(readFileSync(join(dir,'loop-6000-moving-'+fit+'.json'),'utf8'));
assert.equal(earlier.records.length,8);

function summarize(test,quiet){
  const rows=measure(test,quiet),output={};
  const [qx,qy]=quiet.later,[x,y]=test.later;
  for(const s of rows){
    const i=s.id;
    const away=Math.hypot(x[i],y[i])-Math.hypot(qx[i],qy[i]);
    assert(Number.isFinite(away));
    s.inward=+(away<=-1);s.outward=+(away>=1);
    s.inwardChoice=s.inward*s.held;
  }
  for(const [name,predicate] of Object.entries({
    all:()=>true,prior:s=>s.prior===5,new:s=>s.prior===0,
    experienced:s=>s.prior===5&&s.hears,quickSocial:s=>s.band==='quick'&&s.profile==='social'
  })){
    const group=rows.filter(predicate),total={n:group.length};
    for(const key of ['hears','held','diverted','committed','laterCommitted','inward','outward','inwardChoice'])
      total[key]=group.reduce((a,s)=>a+s[key],0);
    output[name]=total;
  }
  return output;
}

const records=[];
for(const start of earlier.records){
  const {seed}=start;
  const by={},q=continuous(n,seed,w,'moving','silent',false,+shift);
  assert.equal(q.ex-q.sx,10);
  for(const mode of ['repeat','muted']){
    const test=continuous(n,seed,w,'moving',mode,false,+shift);
    for(const [name,total] of Object.entries(summarize(test,q))){
      const key=mode+'/'+name;
      if(+shift===0&&start.by[key])for(const field of ['n','hears','held','diverted','committed','laterCommitted'])
        assert.equal(total[field],start.by[key][field]);
      by[key]=total;
    }
  }
  records.push({seed,by});
  console.log(fit,shift,seed,by['repeat/all'].held,by['repeat/all'].laterCommitted,
    by['muted/all'].laterCommitted,by['repeat/all'].inward);
}
writeFileSync(join(dir,'place-'+shift+'-'+fit+'.json'),JSON.stringify({fit:+fit,records})+'\n');
