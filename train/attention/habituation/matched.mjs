import assert from 'node:assert/strict';
import {matched,compare,B,near} from './trial.mjs';
import {load,seeds,sensitised} from './weights.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const h={history:5}, l={...h,rate:.96,leaders:true};
export const options={
  fresh:{}, one:{history:1},two:{history:2},three:{history:3},four:{history:4},five:h,six:{history:6},
  sameKey:{...h,sameKey:true},similar:{...h,sound:near},novel:{...h,sound:B},
  elsewhere:{...h,shift:14},missing:{...h,noSignature:true},unchecked:{...h,unchecked:true},
  confirmed:{...h,found:true},oneHit:{...h,lastHits:1},twoHits:{...h,lastHits:2},
  threeHits:{...h,lastHits:3},gap30:{...h,gap:30},gap90:{...h,gap:90},gap180:{...h,gap:180},
  zero:{...h,rate:0},quick:{...h,rate:.96},persistent:{...h,rate:.02},
  quietPersistent:{...h,mute:'persistent'},leaders:l,muted:{...l,mute:'leaders'},
  partial:{...l,partial:true},partialMute:{...l,partial:true,mute:'leaders'}
};
const fields=['ever','held','called','diverted','committed','peer','direct','seen','calls','away','closer','expected'];
const byBand=['fresh','one','two','three','four','five','six','gap180','novel','unchecked','quietPersistent'];
export function aggregate(rows){
  const result={n:rows.length};
  for(const key of fields)result[key]=rows.reduce((s,r)=>s+r[key],0);
  return result;
}
export function paired(rows,control){
  const r={n:rows.length,gained:0,lost:0,gainedBoth:0,lostBoth:0};
  for(const x of rows){
    const y=control[x.id];
    assert(x.profile===y.profile&&x.rate===y.rate);
    r.gained+=x.held*(1-y.held);r.lost+=y.held*(1-x.held);
    r.gainedBoth+=x.committed*(1-y.committed);r.lostBoth+=y.committed*(1-x.committed);
  }
  return r;
}

export function run(seed,w,shape='moving'){
  const quiet=matched(seed,w,{silent:true}),by={},rows={};
  assert(!quiet.rows.some(x=>x.ever));
  for(const [arm,opt] of Object.entries(options)){
    const test=matched(seed,arm==='zero'?{...w,renewal:undefined}:w,{...opt,fixed:shape==='fixed'});
    const r=rows[arm]=compare(test,quiet);
    assert(r.every(x=>x.history===(x.hears?opt.history??0:0)));
    by[arm]=aggregate(r);
    if(byBand.includes(arm)){
      for(const name of ['quick','persistent','gradual']){
        by[arm+'/'+name]=aggregate(r.filter(x=>x.band===name));
      }
    }
    if(['fresh','five','quietPersistent','leaders','muted','partial','partialMute','quick'].includes(arm)){
      for(const name of ['social','instigator','others','quickSocial']){
        by[arm+'/'+name]=aggregate(r.filter(x=>name==='others'?x.profile!=='instigator':
          name==='quickSocial'?x.profile==='social'&&x.band==='quick':x.profile===name));
      }
    }
    if(['fresh','five','quietPersistent'].includes(arm)){
      for(const p of ['impulsive','obsessive','suspicious'])by[arm+'/'+p]=aggregate(r.filter(x=>x.profile===p));
    }
    if(arm==='fresh')by.initial=test.mid;
    if(arm==='five')by.last=test.mid;
    if(arm==='sameKey')assert.deepEqual(test.mid,by.last);
    if(arm==='zero')assert.deepEqual(test.mid,by.initial);
  }
  delete by.initial;delete by.last;
  for(const [on,off] of [['five','quietPersistent'],['leaders','muted'],['partial','partialMute']]){
    for(const [key,filter] of Object.entries({
      all:()=>true,other:r=>r.profile!=='instigator',social:r=>r.profile==='social',
      quick:r=>r.band==='quick',quickSocial:r=>r.band==='quick'&&r.profile==='social',
    }))by['paired/'+on+'/'+key]=paired(rows[on].filter(filter),rows[off]);
  }
  return {seed,by};
}

export const starts=128;
if(import.meta.main){
  const [out,s,n,shape='moving',variant='recall']=process.argv.slice(2);
  assert(['fixed','moving'].includes(shape));
  mkdirSync(out,{recursive:true});
  assert(['both','recall'].includes(variant));
  const fit=Number(s),w=variant==='both'?sensitised(fit):load(fit),records=[];
  assert(seeds.includes(fit));
  for(let i=0;i<Number(n??starts);i++)records.push(run(82000+i,w,shape));
  writeFileSync(join(out,(shape==='fixed'?'fixed':'matched')+'-'+fit+'.json'),JSON.stringify({fit,records})+'\n');
  console.log(fit,records.length,'matched starts x',Object.keys(options).length+1,'arms');
}
