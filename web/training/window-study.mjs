// Select one learned and one fixed rule for joining the pack. Both
// inherit the frozen balance36 response. Use the original release tests.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';
import {WindowNet,windowChoice,windowHeads} from '../src/windowNet.ts';
import {pulseWeights} from '../src/pulseWeights.ts';
import {collect,validate} from './surge-match.mjs';
import {schedule,compare,tidy,summary} from './surge-metrics.mjs';
import {layout} from './surge-arena.mjs';
import {read,save,training,trainingFirst} from './surge-learn.mjs';
import {initialGates,sampleCount,exercise} from './window-sample.mjs';

export const folder='../evidence/hunt/windows';
export const fixed=['always','gentle','nearby','flock','careful'];
const rule=(risk,cost,minGain,near)=>({risk,cost,minGain,near});
export const learned={
  open:rule(2,.20,.01,false),
  guard:rule(4,1.4,.03,false),
  local:rule(3,.60,.015,true),
  reserve:rule(6,2.4,.04,true),
  secure:rule(3,3.5,.08,false),
  patient:rule(9,5,.08,true),
  selective:rule(10,7,.10,true),
};
export const tests=(test,quick=false)=>{
  const n=quick?4:test?1600:480;
  const first=quick?(test?813461301:810443783):test?871232881:831322823;
  return Array.from({length:n},(_,i)=>layout(i,first,quick?7:16));
};
const mapKeys=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
function segregate(){
  const seeds=[];
  for(let i=0;i<training.generations*training.repeats;i++)seeds.push(trainingFirst+59*i);
  for(let i=0;i<sampleCount;i++)seeds.push(exercise(i).seed);
  for(const quick of [true,false])for(const test of [true,false]){
    for(const t of [...schedule(test,quick),...tests(test,quick)])seeds.push(t.seed);
  }
  assert.equal(new Set(seeds).size,seeds.length);
}
function configs(weights,model){
  const out={usual:{weights:null},previous:{weights},
    ...mapKeys(fixed,fixed=>({weights,policy:{fixed}}))};
  if(model){
    assert.deepEqual(model.gates,weights);
    Object.assign(out,mapKeys(Object.keys(learned),k=>({weights,policy:{model,rule:learned[k]}})));
  }
  return out;
}
const bounded=(x,a)=>Math.max(-a,Math.min(a,x));
// Reward movement up to a useful level. Cap rewards for noisy differences
// in damage. Leave a buffer for falls on the independent test layouts.
export function utility(x,b){
  const damage=x.hp-b.hp,falls=x.falls-b.falls;
  const motion=6*Math.min(x.paired,.18)+4*Math.min(x.nearGain,.05)+
    4*Math.min(x.rush,.06)+5*x.cov;
  const pressure=9*(x.advance-b.advance)+.35*(x.close-b.close)+
    .22*(x.attackers-b.attackers)+.15*(x.follow-b.follow)-
    .20*(x.delay-b.delay)+1.5*(x.hit-b.hit);
  const margin=.045*bounded(damage,1.5)-.16*Math.max(0,-1-damage)-
    .17*bounded(falls,.4)-.95*Math.max(0,falls-.28);
  return motion+pressure+margin;
}
export function pick(rows){
  const names=Object.keys(rows),totals=mapKeys(names,k=>summary(rows[k]));
  const scores=mapKeys(names,k=>utility(totals[k],totals.usual));
  const best=list=>list.slice().sort((a,b)=>scores[b]-scores[a])[0];
  const model=best(Object.keys(learned)),simple=best(fixed);
  return {totals,scores,model,simple,primary:scores[model]>=scores[simple]?'model':'simple'};
}
export function choosePlan(selected,grid){
  const model=grid[selected.model],simple=grid[selected.simple];
  assert.ok(model.policy.model&&simple.policy.fixed);
  return {usual:grid.usual,model,private:{...model,linked:false},simple,
    individual:{...simple,linked:false},previous:grid.previous};
}

export async function readNet(dir,quick=false){
  const [model,reference,scores]=await Promise.all(['model','reference','scores'].map(k=>read(join(dir,k+'.json'))));
  assert.equal(model.limited,quick);assert.equal(scores.limited,quick);
  assert.equal(model.layouts,scores.layouts);
  if(!quick){
    assert.equal(model.layouts,sampleCount);
    assert.equal(scores.epochs,32);
  }
  assert.deepEqual(model.gates,await initialGates());
  assert.deepEqual(scores.heads,windowHeads);
  assert.equal(scores.first,exercise(0).seed);
  assert.equal(scores.history.length,scores.epochs);
  assert.ok(scores.best>0&&scores.best<=scores.epochs);
  assert.equal(scores.history[scores.best-1][0],Math.min(...scores.history.map(row=>row[0])));
  const net=new WindowNet(model);
  assert.equal(reference.x.length,32);assert.equal(reference.y.length,32);
  for(const [i,row] of reference.x.entries()){
    const v=net.predict(model.roster[row.at(-1)],Float32Array.from(row.slice(0,-1)));
    const want=reference.y[i].flat();
    assert.ok(want.length===v.length&&v.every((y,j)=>Math.abs(y-want[j])<.00002));
  }
  return {model,scores,reference};
}
export async function fetchWindows(dir=folder,quick=false){
  const [net,tune,test]=await Promise.all([readNet(dir,quick),read(join(dir,'tune.json')),read(join(dir,'test.json'))]);
  return {...net,tune,test};
}
export function verifyWindows(study,quick=false){
  segregate();
  const {model,tune,test}=study;
  assert.equal(model.limited,quick);
  const grid=configs(model.gates,model);
  assert.deepEqual(tune.profiles,{fixed,learned});
  assert.deepEqual(Object.keys(tune.rows),Object.keys(grid));
  for(const r of Object.values(tune.rows))validate(r,tests(false,quick));
  assert.deepEqual(tidy(pick(tune.rows)),tune.pick);
  const plan=choosePlan(tune.pick,grid);
  assert.deepEqual(Object.keys(test.rows),Object.keys(plan));
  for(const r of Object.values(test.rows))validate(r,tests(true,quick));
  assert.deepEqual(tidy(compare(test.rows,tune.pick,quick,'previous')),test.report);
  return plan;
}
export function source(study,plan){
  const {test,tune}=study;
  const name=test.report.release;
  assert.ok(name&&test.report.tests[name].passed&&!study.model.limited);
  const choice=plan[name].policy;
  windowChoice(choice);
  return '// Generated by training/window-study.mjs. '+tune.pick[name]+' on the full cast.\n'+
    'import type {WindowPolicy} from \'./windowNet.ts\';\n'+
    'export const rushPolicy:WindowPolicy='+JSON.stringify(choice)+';\n'+
    'export const surgeWeights:readonly number[]='+JSON.stringify(plan[name].weights)+';\n';
}

async function run(command,dir,archive,quick,workers){
  if(quick)assert.notEqual(archive,folder);
  if(command==='verify'||command==='export'){
    const study=await fetchWindows(archive,quick);
    const plan=verifyWindows(study,quick);
    const file='src/surgeWeights.ts';
    if(command==='export')await writeFile(file,source(study,plan));
    else if(study.test.report.release&&archive===folder)
      assert.equal(await readFile(file,'utf8'),source(study,plan));
    console.log('Checked all window choices. Release',study.test.report.release);
    return;
  }
  segregate();
  if(command==='network'){
    const net=await readNet(dir,quick);
    await mkdir(archive,{recursive:true});
    // The PyTorch fixture can include signed zero. Preserve its source bytes.
    for(const k of Object.keys(net))await copyFile(join(dir,k+'.json'),join(archive,k+'.json'));
    assert.deepEqual(await readNet(archive,quick),net);
    console.log('Verified the model for',net.scores.train,'training decisions.');
    return;
  }
  assert.ok(['controls','tune','test'].includes(command));
  const held=command==='test';
  const grid=configs(await initialGates(),command==='controls'?null:(await readNet(archive,quick)).model);
  const tasks=tests(held,quick);
  const root=join(dir,held?'test':'calibration');
  const path=join(archive,'tune.json');
  if(!held){
    const rows=await collect(root,grid,false,quick,workers,tasks);
    if(command==='controls')return;
    const result={profiles:{fixed,learned},rows,pick:tidy(pick(rows))};
    await save(path,result);assert.deepEqual(await read(path),result);
    console.log('Selected',result.pick.model,result.pick.simple,'priority',result.pick.primary);
    return;
  }
  const tune=await read(path);
  assert.deepEqual(tune.profiles,{fixed,learned});
  assert.deepEqual(tune.pick,tidy(pick(tune.rows)));
  for(const [k,config] of Object.entries(grid)){
    assert.deepEqual(await read(join(dir,'calibration',k+'.json')),{config,rows:tune.rows[k]});
  }
  const plan=choosePlan(tune.pick,grid);
  const rows=await collect(root,plan,true,quick,workers,tasks);
  const report=tidy(compare(rows,tune.pick,quick,'previous'));
  for(const [k,config] of Object.entries(plan)){
    assert.deepEqual(await read(join(root,k+'.json')),{config,rows:rows[k]});
  }
  for(const final of [false,true]){
    assert.deepEqual(await read(join(dir,final?'test':'calibration','setup.json')),
      {tasks:tests(final,quick),pulseWeights,quick,final});
  }
  const study={...await readNet(archive,quick),tune,test:{rows,report}};
  verifyWindows(study,quick);
  await save(join(archive,'test.json'),study.test);
  assert.deepEqual(await fetchWindows(archive,quick),study);
  console.log('Release',report.release);
}
if(import.meta.main){
  const [command='verify',dir='results/window-match',archive=folder]=process.argv.slice(2);
  await run(command,dir,archive,process.env.SMOKE==='1',+(process.env.JOBS||6));
}
