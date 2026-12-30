import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {TrailAdvisor} from '../../../web/src/trailAdvisor.ts';
import {simple,measure} from './measure.mjs';
import {scenario,reference,paths,finish} from './world.mjs';

const [folder,index='0',shards='4',weights='evidence/hunt/attention/guidance/advisor.json']=process.argv.slice(2);
assert(folder&&+index>=0&&+index<+shards);
const d=JSON.parse(readFileSync(weights,'utf8'));
const advisor=new TrailAdvisor(d);
let err=0;
for(const [i,row] of d.check.x.entries()){
  const y=advisor.estimate(Float32Array.from(row));
  err=Math.max(err,...y.map((v,k)=>Math.abs(v-d.check.y[i][k])));
}
assert(err<1e-5);
console.log('Node prediction parity',d.check.x.length,'rows, max error',err);
assert.throws(()=>new TrailAdvisor({...d,schema:0}));
assert.throws(()=>new TrailAdvisor({...d,outputs:['wrong']}));
assert.throws(()=>new TrailAdvisor({...d,weights:{}}));

mkdirSync(folder,{recursive:true});
for(const [n,first,count] of [[1000,57001,96],[6000,58001,36]]){
  for(let k=+index;k<count;k+=+shards){
    const seed=first+k;
    const flow=scenario(seed,n),candidates=paths(flow,seed,24);
    const sight=flow.swarm.flock.seen.slice(),seen=sight.reduce((a,b)=>a+b,0);
    const state=[flow.x.slice(),flow.y.slice(),flow.attention.focus.slice(),flow.hunt.roles.slice()];
    assert.throws(()=>advisor.forecast(flow,reference,{...candidates[0],radius:-1}));
    const order=advisor.rank(flow,reference,candidates);
    const rows=candidates.map(path=>{
      const {gain,inward,value,diverted}=order.find(row=>row.path===path);
      return {forecast:value,predictedGain:gain,predictedInward:inward,predictedTurns:diverted,
        ...simple(flow,path)};
    });
    assert.deepEqual(state,[flow.x,flow.y,flow.attention.focus,flow.hunt.roles]);
    const silent=finish(flow,null);
    for(const [i,p] of candidates.entries()){
      const fresh=scenario(seed,n);
      assert.deepEqual(sight,fresh.swarm.flock.seen);
      Object.assign(rows[i],measure(fresh,silent,sight,p));
    }
    const data={seed,n,seen,fitIndex:seed%3,rows};
    writeFileSync(join(folder,seed+'.json'),JSON.stringify(data)+'\n');
    if(Math.floor(k/+shards)%3===0)console.log(n,seed,rows.length,'candidates evaluated');
  }
}
