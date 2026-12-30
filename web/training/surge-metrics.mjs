// Select on calibration layouts only. Keep the strongest fixed-amplitude
// alternative in the final comparison, with its own independent control.
import assert from 'node:assert/strict';
import {mean,differences,rounded} from './matched.mjs';
import {layout,transfer,start} from './surge-arena.mjs';
import {curricula,training,trainingFirst} from './surge-learn.mjs';
import {pulseWeights} from '../src/pulseWeights.ts';

export const tidy=x=>JSON.parse(JSON.stringify(x,rounded));
const entries=(names,f)=>Object.fromEntries(names.map(k=>[k,f(k)]));
export const columns=['rush','rate','paired','expected','nearGain','excess','cov','farRate','spread','cycles',
  'advance','meanRising','hp','hit','falls','attackers','delay','follow','close','pincer'];
export function schedule(final,quick=false){
  const count=quick?4:final?1000:200;
  const first=quick?(final?711822781:710243791):(final?744621151:716301883);
  return Array.from({length:count},(_,i)=>layout(i,first,quick?6:16));
}
const fixed=(up,down)=>transfer.map((v,i)=>v?(i===0?up:down):0);
export const constants={mild:fixed(1.65,-.5),even:fixed(.65,.65),coast:fixed(1.3,.2),sharp:fixed(2.5,.8)};
export const controls={usual:null,transfer,...constants,start};

export function checkpoints(fit,quick=false){
  assert.equal(fit.spec.quick,quick);
  assert.deepEqual(fit.spec.pulseWeights,pulseWeights);
  assert.deepEqual(fit.spec.start,start);
  const p=fit.spec.setup;
  if(!quick){
    assert.deepEqual(p,training);
    assert.equal(fit.spec.trainingFirst,trainingFirst);
  }
  const names=[];
  for(let j=p.saveEvery;j<=p.generations;j+=p.saveEvery){
    for(const track of curricula)names.push(track+j);
  }
  assert.deepEqual(fit.saved.map(t=>t.track+t.step),names);
  assert.equal(fit.history.length,p.generations*curricula.length);
  for(const [i,h] of fit.history.entries()){
    assert.equal(h.track,curricula[i%curricula.length]);assert.equal(h.step,1+Math.floor(i/curricula.length));
    assert.ok([h.average,h.best,...Object.values(h.summary)].every(Number.isFinite));
  }
  for(const track of curricula){
    assert.deepEqual(fit.latest[track].weights,fit.saved.find(t=>t.track===track&&t.step===p.generations).weights);
    assert.equal(fit.latest[track].state.step,p.generations);
  }
  for(const t of fit.saved)assert.ok(t.weights.length===start.length&&t.weights.every(Number.isFinite));
  return Object.fromEntries(fit.saved.map(t=>[t.track+t.step,t.weights]));
}
export function summary(rows){
  assert.ok(rows.length);
  const out=entries(columns,k=>mean(rows.map(r=>r[k])));
  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  out.pooled=sum('pairs')/Math.max(1,sum('fast'));
  out.triggered=rows.filter(t=>t.fast>0).length;
  out.count=rows.length;
  return out;
}
export function utility(r,b){
  // Saturate the reward for synchrony, then prefer the more mobile,
  // better-balanced pack. Large penalties protect the actual chase.
  return 4*Math.min(.24,r.paired)+4*Math.min(.07,r.nearGain)+8*r.cov+
    7*(r.advance-b.advance)+.45*(r.close-b.close)+.04*(r.hp-b.hp)+
    .24*(r.attackers-b.attackers)+1.2*(r.hit-b.hit)-.27*(r.falls-b.falls)-
    .22*(r.delay-b.delay)-.8*Math.max(0,r.falls-b.falls-.42)-
    .11*Math.max(0,b.hp-r.hp-1)-2*Math.max(0,.065-r.rush);
}
export function choose(rows,learned){
  const totals=entries(Object.keys(rows),k=>summary(rows[k]));
  const scores=entries(Object.keys(rows),k=>utility(totals[k],totals.usual));
  const best=names=>names.slice().sort((a,b)=>scores[b]-scores[a])[0];
  const model=best(Object.keys(learned));
  const simple=best(['transfer',...Object.keys(constants)]);
  return {totals,scores,model,simple,primary:scores[model]>=scores[simple]?'model':'simple'};
}
export function cases(pick,learned){
  const model=learned[pick.model],simple=controls[pick.simple];
  assert.ok(model&&simple);
  return {usual:{weights:null},model:{weights:model},private:{weights:model,linked:false},
    simple:{weights:simple},individual:{weights:simple,linked:false},transfer:{weights:transfer}};
}

function paired(rows,a,b){
  const trials=rows[a].map((x,i)=>[x,rows[b][i]]);
  const fields=entries(columns,k=>([u,v])=>u[k]-v[k]);
  const landed=trials.filter(([u,v])=>u.hit&&v.hit);
  return {against:b,both:landed.length,changed:landed.filter(([u,v])=>u.first!==v.first).length,
    diff:differences(trials,fields)};
}

export function criteria(base,actual,usual,privateRun){
  const b=usual.diff,p=privateRun.diff;
  return {
    together:p.paired.delta>=.04&&p.paired.lo>0&&p.excess.lo>0&&p.cov.lo>0,
    movement:b.rush.delta>=.01&&b.cycles.delta>0&&actual.advance>=base.advance*.97,
    pressure:actual.close>=base.close*.93&&b.delay.delta<=.30&&b.hit.delta>=-.02,
    pack:b.attackers.delta>=-.20&&b.follow.delta>=-.04,
    damage:b.hp.delta>=-1.5&&b.hp.lo>=-3.5,
    balance:b.falls.delta<=.65,
  };
}

export function compare(rows,pick,quick=false,previous='transfer'){
  const totals=entries(Object.keys(rows),k=>summary(rows[k]));
  const check=(k,alone)=>{
    const baseline=paired(rows,k,'usual'),privateRun=paired(rows,k,alone);
    const gates=criteria(totals.usual,totals[k],baseline,privateRun);
    return {baseline,privateRun,gates,passed:!quick&&Object.values(gates).every(Boolean)};
  };
  const tests={model:check('model','private'),simple:check('simple','individual')};
  // Both hypotheses and the priority order were fixed before opening test results.
  const order=pick.primary==='model'?['model','simple']:['simple','model'];
  return {totals,tests,order,modelVsFixed:paired(rows,'model','simple'),
    [previous==='transfer'?'modelVsTransfer':'modelVsPrevious']:paired(rows,'model',previous),release:order.find(k=>tests[k].passed)??null};
}
