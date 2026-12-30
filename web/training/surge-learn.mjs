// Optimise only the two amplitude heads. All candidates keep the same
// recurrent graph, phase weights, learned gaits and attack policies.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {pool,start,layout} from './surge-arena.mjs';
import {evolve} from './evolve.mjs';
import {mean} from './matched.mjs';
import {huntRandom} from '../src/huntRandom.ts';
import {pulseWeights} from '../src/pulseWeights.ts';

export const curricula=['drive','balance'];
export const trainingFirst=688821419;
export const training={generations:72,pairs:8,repeats:6,seconds:12,saveEvery:12};
const demo={generations:2,pairs:2,repeats:2,seconds:6,saveEvery:1};
export function fitness(x,track){
  // Reward real pairs and correlated changes beyond the arena-wide
  // rhythm. The alternative curriculum gives extra weight to stability.
  const motion=3.5*x.paired+3*x.nearGain+36*x.excess+12*x.cov+
    .34*x.cycles-2*x.farRate-3*x.spread;
  const pressure=12*x.advance+.55*x.close+.8*x.pincer+
    .014*x.hp+.15*x.attackers+.2*x.follow-.05*x.delay;
  return motion+pressure-(track==='drive'?.15:.42)*x.falls;
}
export function generation(es,track,step,setup=training){
  const {pairs,repeats,generations,seconds}=setup;
  const sigma=.45-.23*step/generations,rate=.12-.065*step/generations;
  const pop=es.ask(pairs,sigma);
  const scenes=Array.from({length:repeats},(_,i)=>layout(step*repeats+i,
    setup===training?trainingFirst:684571783,seconds));
  const tasks=scenes.flatMap(t=>pop.map(weights=>({...t,weights})));
  function complete(results){
    assert.equal(results.length,tasks.length);
    const scores=pop.map((_,i)=>mean(scenes.map((_,j)=>fitness(results[j*pop.length+i],track))));
    es.update(pop,scores,sigma,rate,.009);
    const summary={};
    for(const k of ['paired','nearGain','advance','hp','falls','close']){
      summary[k]=mean(results.map(t=>t[k]));
    }
    return {step:step+1,average:mean(scores),best:Math.max(...scores),summary};
  }
  return {tasks,complete};
}

export async function save(path,data){
  const next=path+'.tmp';
  await writeFile(next,JSON.stringify(data)+'\n');await rename(next,path);
}
export const read=async path=>JSON.parse(await readFile(path,'utf8'));
export function initialise(track,saved){
  const w=saved?.weights||start;
  assert.equal(w.length,start.length);
  assert.ok(w.every(Number.isFinite)&&curricula.includes(track));
  const step=saved?.state?.step||0;
  // Draw a fresh perturbation stream per generation. The in-memory and
  // resumed paths see identical samples without serialising a RNG closure.
  return evolve(w.slice(),huntRandom((track==='drive'?915331:823931)+349*step),saved?.state);
}
export const snapshot=es=>({weights:es.mean.slice(),state:structuredClone(es.state())});
export async function learn(dest,quick,continueRun,workers){
  const setup=quick?demo:training;
  const path=join(dest,'state.json');
  const expected={quick,setup,trainingFirst:quick?684571783:trainingFirst,pulseWeights,start};
  await mkdir(dest,{recursive:true});
  const data=continueRun?await read(path):{spec:expected,history:[],saved:[],latest:{}};
  assert.deepEqual(data.spec,expected);
  if(!continueRun)await writeFile(path,JSON.stringify(data)+'\n',{flag:'wx'});
  const bank=pool(workers);
  try{
    for(let i=data.history.length;i<setup.generations*curricula.length;i++){
      const track=curricula[i%curricula.length],step=Math.floor(i/curricula.length);
      const es=initialise(track,data.latest[track]);
      assert.equal(es.state().step,step);
      const run=generation(es,track,step,setup);
      const record=run.complete(await bank.run(run.tasks));
      data.history.push({track,...record});
      data.latest[track]=snapshot(es);
      if(record.step%setup.saveEvery===0)data.saved.push({track,step:record.step,weights:es.mean.slice()});
      await save(path,data);
      const r=record.summary;
      console.log(track,record.step,'of',setup.generations,'mean score',record.average.toFixed(3),
        'nearest',r.paired.toFixed(3),'local gain',r.nearGain.toFixed(3),'HP',r.hp.toFixed(2),'falls',r.falls.toFixed(2));
    }
  }finally{await bank.close()}
  console.log('Saved',data.saved.length,'models from',data.history.length*2*setup.pairs*setup.repeats,'physics chases.');
}

if(import.meta.main){
  assert.ok(process.argv[2],'Choose an output directory');
  await learn(process.argv[2],process.env.SMOKE==='1',process.env.RESUME==='1',+(process.env.JOBS||6));
}
