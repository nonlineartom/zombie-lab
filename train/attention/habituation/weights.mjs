import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {RecallNet,WIDTH} from '../../../web/src/recallNet.ts';
import {weights as attention,seeds as previous} from '../profiles/weights.mjs';

export const seeds=[317,593,883];
export const archive='evidence/hunt/attention/habituation';
export function load(seed,dir=archive){
  const recall=JSON.parse(readFileSync(join(dir,'recall-'+seed+'.json'),'utf8'));
  assert.equal(recall.seed,seed);
  return {recall,attention:attention(previous[seeds.indexOf(seed)])};
}
export function verify(data){
  const net=new RecallNet(data);
  let max=0,n=0;
  for(const test of data.fixtures){
    const z=new Float32Array(WIDTH);
    for(const pair of test.pairs){net.comparison.set(pair);net.accumulate(z)}
    const y=net.score(z,...test.context);
    for(let i=0;i<y.length;i++){
      max=Math.max(max,Math.abs(y[i]-test.expected[i]));
      n++;
    }
  }
  assert(max<1e-5,String(max));
  assert.throws(()=>new RecallNet({...data,slots:1}));
  assert.throws(()=>new RecallNet({...data,context:[]}));
  assert.throws(()=>new RecallNet({...data,weights:{}}));
  return {seed:data.seed,n,max};
}
if(import.meta.main)for(const seed of seeds){
  const {recall}=load(seed,process.argv[2]);
  console.log(verify(recall));
}
