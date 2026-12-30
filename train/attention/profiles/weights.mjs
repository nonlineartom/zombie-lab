import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {AttentionModel,HIDDEN} from '../../../web/src/attentionModel.ts';

export const seeds = [661,947,1511];
export const folder = 'evidence/hunt/attention/profiles';
export const weights = (seed, from=folder) =>
  JSON.parse(readFileSync(from+'/profiles-'+seed+'.json','utf8'));

export function verify(d){
  const net=new AttentionModel(d);
  let max=0,count=0;
  const check=(out,ref)=>{
    assert.equal(out.length,ref.length);
    for(let i=0;i<ref.length;i++){
      max=Math.max(max,Math.abs(out[i]-ref[i]));
      count++;
    }
  };
  for(const [i,seq] of d.check.x.entries()){
    const h=new Float32Array(HIDDEN*3);
    for(const [t,obs] of seq.entries()){
      net.sensor.set(obs);
      check(net.observe(h,i*HIDDEN),d.check.y[i][t]);
      assert(h.slice(0,i*HIDDEN).every(x=>x===0));
      assert(h.slice((i+1)*HIDDEN).every(x=>x===0));
    }
  }
  for(const [i,x] of d.examples.x.entries()){
    net.input.set(x);
    check(net.score(),d.examples.y[i]);
  }
  assert(max<1e-5,String(max));
  assert.throws(()=>new AttentionModel({...d,schema:20}));
  assert.throws(()=>new AttentionModel({...d,policy:{}}));
  assert.throws(()=>new AttentionModel({...d,profiles:d.profiles.slice().reverse()}));
  return {seed:d.seed,count,max};
}
if(import.meta.main)for(const s of seeds){
  const d=weights(s,process.argv[2]);
  assert.equal(d.seed,s);
  console.log(verify(d));
}
