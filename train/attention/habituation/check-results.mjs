import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {archive,seeds} from './weights.mjs';

function report(file){
  const data=JSON.parse(readFileSync(join(archive,file+'.json'),'utf8'));
  assert.deepEqual(data.fitOrder,seeds);
  for(const item of Object.values(data))if(item?.pooled){
    assert.equal(item.starts,item.last-item.first+1);
    for(const c of item.contrasts){
      const {arm,control,measure,difference,interval,byFit}=c;
      assert.equal(byFit.length,seeds.length);
      assert(byFit.every(Number.isFinite));
      assert(interval.every(Number.isFinite)&&interval[0]<=interval[1]);
      const a=item.pooled[arm],b=item.pooled[control];
      assert.equal(a.n,b.n);
      assert(Math.abs(a[measure]-b[measure]-difference)<2e-7);
    }
    for(const row of Object.values(item.pooled)){
      if('committed' in row)assert(row.committed<=row.diverted&&row.committed<=row.held);
      if('laterCommitted' in row)assert(row.laterCommitted<=row.held);
    }
  }
  return data;
}
const recall=report('matched'),both=report('matched-both'),changes=report('changes');
const continuous=report('continuous'),active=report('continuous-both'),individual=report('individual');
for(const shape of ['moving','fixed']){
  const a=both[shape],b=recall[shape],counts=changes[shape].counts;
  assert.equal(a.trials,128*3*29);
  assert.deepEqual(a.pooled.fresh,b.pooled.fresh);
  assert.deepEqual(a.pooled.sameKey,a.pooled.five);
  assert.equal(a.pooled['partial/others'].direct,0);
  for(const group of ['all','persistent','quick','gradual','quickSocial']){
    const r=counts['firstToSixth/'+group],suffix=group==='all'?'':'/'+group;
    assert.equal(r.n,r.heldBoth+r.heldNeither+r.dropped+r.joined);
    assert.equal(r.first,r.heldBoth+r.dropped);
    assert.equal(r.later,r.heldBoth+r.joined);
    for(const [arm,count] of [['first',r.first],['later',r.later]]){
      const s=a.pooled[(arm==='first'?'fresh':'five')+suffix];
      assert.equal(r.n,s.n);
      assert.equal(Math.round(s.held*s.n),count);
    }
  }
  for(const n of [48,1000,6000]){
    const base=continuous[n+'-'+shape],test=active[n+'-'+shape];
    assert.deepEqual(base.pooled.round1,test.pooled.round1);
    assert.equal(test.pooled['repeat/all'].n,test.starts*3*n);
    for(const data of [base,test]){
      const p=data.pooled;
      assert.equal(p.round6.held,p['repeat/all'].held);
      assert.equal(p.round6.heard,p['repeat/all'].hears);
      assert.equal(p['repeat/prior'].n,p['muted/prior'].n);
    }
  }
  const one=individual[shape];
  assert.equal(one.pooled['none/all'].called,0);
  assert.equal(one.pooled['oneOnly/audience'].called,0);
  assert.equal(one.pooled['oneOnly/audience'].n,47*one.pooled.single.n);
}
const locations=report('placement');
for(const offset of [0,12,24]){
  const entry=locations['offset-'+offset];
  assert.equal(entry.runs.length,seeds.length*8);
  assert.equal(entry.source.start[0],4+offset);
  for(const [key,name] of [['calls','repeat/all'],['muted','muted/all']]){
    for(const field of Object.keys(entry.perRun[name])){
      const total=entry.runs.reduce((s,r)=>s+r[key][field],0);
      assert.equal(Math.round(entry.perRun[name][field]*entry.runs.length),total);
      if(offset===0&&field in active['6000-moving'].pooled[name])
        assert.equal(entry.pooled[name][field],active['6000-moving'].pooled[name][field]);
    }
  }
}
console.log('Verified matched identities, paired contrasts, uninterrupted runs and district counts');
