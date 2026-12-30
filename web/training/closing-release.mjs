// Package the predictor even when a full-chase release criterion fails.
// The recorded choices remain useful for testing and further training.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {closingChoices,closingInputs} from '../src/closingStep.ts';
import {closingHeads,closingSize} from '../src/closingNet.ts';
import {scenario,labels} from './closing-sample.mjs';
import {report,select,schedule,splitStudy,profiles} from './closing-match.mjs';
import {rounded} from './matched.mjs';
import {parity} from '../tests/closing-net.mjs';

import {cutMoves,cutChoices} from '../src/cutMoves.ts';
import {cutSize} from '../src/cutNet.ts';
import {cutParity} from '../tests/cut-net.mjs';

const split=process.env.SPLIT==='1';
const [source,count]=split?[410573731,3600]:[339147001,2400];
const study=split?splitStudy:undefined;
const choices=split?cutChoices:closingChoices;
const check=split?cutParity:parity;
const root=split?'../evidence/hunt/cut':'../evidence/hunt/closing';
const load=async (dir,file)=>JSON.parse(await readFile(join(dir,file+'.json'),'utf8'));
const fixed=x=>JSON.parse(JSON.stringify(x,rounded));
export function verifyFit({model,report:r,parity:p}){
  assert.equal(model.weights.length,split?cutSize:closingSize);
  assert.ok(model.weights.every(Number.isFinite));
  assert.equal(r.development,false);
  assert.equal(r.inputs,closingInputs);
  assert.deepEqual(r.actions,choices);
  if(split)assert.deepEqual(r.moves,cutMoves);
  assert.deepEqual(r.outputs,closingHeads);
  assert.deepEqual(r.hidden,[64,40]);
  assert.equal(r.trace.length,split?36:40);
  assert.equal(r.best,r.trace.slice().sort((a,b)=>a.validation-b.validation)[0].epoch);
  assert.deepEqual(p.x.map(x=>x.length),Array(24).fill(closingInputs));
  const parts=[r.fit,r.validation,r.test];
  assert.deepEqual(parts.map(v=>v.chases),[count*6/8,count/8,count/8]);
  for(const t of parts){
    assert.ok(t.active<=t.chases&&t.windows>t.active);
    assert.equal(choices.reduce((s,k)=>s+t.choices[k].n,0),t.windows);
    assert.deepEqual(Object.keys(t.quality),closingHeads);
    assert.deepEqual(Object.keys(t.controls),['hitByRange','hitByMotion','fallByPreviousRisk']);
    assert.ok(Object.values(t.controls).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    for(const record of Object.values(t.quality)){
      assert.ok(Number.isFinite(record.mean)&&Number.isFinite(record.forecast)&&record.rmse>=0);
      if('auc' in record)assert.ok(record.auc>=0&&record.auc<=1);
    }
  }
  return parts.reduce((s,t)=>s+t.windows,0);
}
export function verifyOutcomes({tune,test}){
  const {rows:a,...pick}=tune,{rows:b,...result}=test;
  assert.deepEqual(fixed(report(a,false,null,study)),pick);
  assert.deepEqual(fixed(report(b,false,select(a,study),study)),result);
  const seeds=Array.from({length:count},(_,j)=>scenario(j,source).seed);
  const all=[...seeds,...a.map(r=>r.seed),...b.map(r=>r.seed)];
  if(split){
    for(const t of [...schedule(false),...schedule(true)])all.push(t.seed);
    for(let i=0;i<2400;i++)all.push(scenario(i,339147001).seed);
    for(let i=0;i<96;i++)all.push(390321023+61*i);
  }
  assert.equal(new Set(all).size,all.length);
}

if(import.meta.main){
  const [data,fit,tune,test,dest=root]=process.argv.slice(2);
  if(data==='--verify'){
    const home=fit||root;
    const files=Object.fromEntries(await Promise.all(['model','parity','report','tune','test'].map(async name=>[name,await load(home,name)])));
    verifyOutcomes(files);
    await check(home);
    console.log(verifyFit(files),'labelled approaches and',files.tune.rows.length+files.test.rows.length,'complete layout comparisons checked.');
  }else{
    const files={model:await load(fit,'model'),parity:await load(fit,'parity'),report:await load(fit,'report'),
      tune:await load(tune,'report'),test:await load(test,'report')};
    const setup=await load(data,'setup');
    assert.equal(setup.width,closingInputs+labels.length);assert.deepEqual(setup.labels,labels);
    assert.deepEqual(setup.closingChoices,choices);
    if(split)assert.deepEqual(setup.moves,cutMoves);
    assert.deepEqual(setup.tasks,Array.from({length:count},(_,i)=>scenario(i,source)));
    for(const [i,dir] of [tune,test].entries()){
      const trials=await load(dir,'setup');
      assert.deepEqual(trials.weights,files.model.weights);
      assert.deepEqual(trials.tasks,schedule(!!i,false,study));
      if(split){
        assert.deepEqual(trials.moves,cutMoves);
        if(i){
          assert.deepEqual(trials.prior,(await load('../evidence/hunt/closing','model')).weights);
          assert.deepEqual(trials.previous,profiles[study.previous]);
        }
      }
    }
    await check(fit);
    verifyOutcomes(files);
    const windows=verifyFit(files);
    const totals=choices.map(()=>0);
    for(let j=0;j<count;j++){
      const buf=await readFile(join(data,'chase-'+String(j).padStart(5,'0')+'.f32'));
      assert.equal(buf.length%(4*setup.width),0);
      for(let k=4*(closingInputs+1);k<buf.length;k+=4*setup.width){
        const action=buf.readFloatLE(k);
        assert.ok(Number.isInteger(action)&&action>=0&&action<totals.length);
        totals[action]++;
      }
    }
    const groups=['fit','validation','test'];
    assert.deepEqual(totals,choices.map(c=>groups.reduce((s,g)=>s+files.report[g].choices[c].n,0)));
    await mkdir(dest,{recursive:true});
    for(const [k,v] of Object.entries(files)){
      await writeFile(join(dest,k+'.json'),JSON.stringify(v)+'\n');
    }
    console.log(windows,'training and evaluation windows saved. Full chase criteria',files.test.criteria);
  }
}
