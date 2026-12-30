// Resample entire trials, not frames or attack substeps. Pass one row per
// independent start. Keep every matched comparison in the same resample.
import assert from 'node:assert/strict';
import {random} from './interaction-rollout.mjs';
export const mean=a=>a.reduce((v,b)=>v+b,0)/a.length;
export function differences(rows,fields,samples=2000){
  assert.ok(rows.length>1);
  const rng=random(20497291);
  const out={};
  for(const [name,field] of Object.entries(fields)){
    const x=rows.map(field);
    assert.ok(x.every(Number.isFinite));
    const dist=new Float64Array(samples);
    for(let j=0;j<samples;j++){
      let total=0;
      for(let k=0;k<x.length;k++)total+=x[Math.floor(x.length*rng())];
      dist[j]=total/x.length;
    }
    dist.sort();
    out[name]={delta:mean(x),lo:dist[Math.floor(samples*.025)],hi:dist[Math.ceil(samples*.975)-1],
      plus:x.filter(a=>a>0).length,minus:x.filter(a=>a<0).length};
  }
  return out;
}
export const rounded=(_,v)=>typeof v==='number'?+v.toFixed(6):v;
