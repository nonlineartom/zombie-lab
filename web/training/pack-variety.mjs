// Replay one full cast eight times with each button. Both series begin
// with draw zero, and the same draw number gives the same private inputs.
// Each worker owns one solver and saves complete layouts atomically.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {liveHunt} from '../src/huntPolicy.ts';
import {letters,roleSeed} from '../src/persona.ts';
import {laboratory} from './hunt-yard.mjs';
import {batch} from './pack-search.mjs';
import {patterns} from './yard-input.mjs';
import {read,save} from './surge-learn.mjs';
import {summarize} from './variety-report.mjs';

const kind='pack-variety',published='../evidence/hunt/variety.json';
export function schedule(short=false){
  // Cross mode, scatter and player on each block of eight. Two complete
  // repetitions of each of the five button sequences per combination.
  return Array.from({length:short?2:80},(_,i)=>({
    seed:(short?924031099:933271307)+59*i,
    mode:i%2?'wild':'hunt',scatter:!!(i&2),guard:true,
    pattern:(short?i:i&4)?patterns[Math.floor(i/8)%patterns.length]:null,
    seconds:short?7:16,draws:short?3:8,repeat:i<8,
  }));
}

export function describe(row){
  const hits=[];
  let hp=100;
  for(const e of row.events){
    if(!hp)break;
    if(e.damage>0){
      const loss=Math.min(hp,e.damage);
      hits.push([Math.round(1000*e.t),e.i,e.kind,loss]);
      hp-=loss;
    }
  }
  assert.equal(100-hp,Math.min(100,row.damage));
  assert.equal(+!!hits.length,row.hit);
  return {roles:row.identities.map(n=>letters[n]).join(''),hits,falls:row.falls};
}

export async function playground(){
  const asset=k=>readFile(new URL('../public/hunt-'+k+'.json',import.meta.url),'utf8').then(JSON.parse);
  const game=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),await asset('dash'),'cast');
  assert.ok(game.rushPolicy?.model);
  const lab=await laboratory({...game,all:true,clearScatter:true});
  function play(task){
    const {draws,repeat,seed}=task;
    const result={task},personal=[];
    let poses,traits,order;
    for(const key of ['usual','surges']){
      const rhythm=key==='surges';
      function run(shuffle,lineup){
        const sample=lab.run({...task,rhythm,trace:true,
          beforeReset(h){Object.assign(h.hunt.config,{shuffle,lineup})},
          beforeTick(h){
            const m=h.hunt;
            assert.equal(m.seed,roleSeed(seed,shuffle));
            assert.equal(!!m.pulse,rhythm);assert.ok(m.surge.window);
            const values=h.traits.map(t=>({...t.values}));
            traits??=values;assert.deepEqual(values,traits);
            const inputs=[m.side,m.bold,m.stamina,m.impulse].map(a=>a.slice());
            personal[shuffle]??=inputs;
            assert.deepEqual(inputs,personal[shuffle]);
            if(shuffle)assert.notDeepEqual(inputs,personal[0]);
          }});
        poses??=sample.initial;
        assert.deepEqual(sample.initial,poses);
        const record=describe(sample.row);
        if(lineup)assert.equal(record.roles,lineup);
        return {sample,record};
      }
      const {sample,record:initial}=run(0);
      order??=initial.roles;assert.equal(initial.roles,order);
      const fixed=[],shuffled=[];
      for(let j=1;j<draws;j++){
        fixed.push(run(j,order).record);
        shuffled.push(run(j).record);
      }
      if(repeat){
        // Check for stale contacts, gate state and RNG drift after all
        // seven changes. Draw zero with an explicit lineup is identical.
        const check=run(0,order).sample;
        assert.deepEqual(check.row,sample.row);
        assert.deepEqual(check.pose,sample.pose);
      }
      result[key]={initial,fixed,shuffled};
    }
    return result;
  }
  return {play,close:lab.close};
}

if(workerData?.type===kind){
  const lab=await playground();
  parentPort.on('message',async tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    const out=[];
    for(const task of tasks){
      const file=join(workerData.options.dir,task.seed+'.json');
      let row;
      try{row=await read(file);assert.deepEqual(row.task,task)}
      catch(e){
        if(e.code!=='ENOENT')throw e;
        row=lab.play(task);
        await save(file,row);
      }
      out.push(row);
    }
    parentPort.postMessage(out);
  });
}

export function verify({data,report},short=false){
  assert.deepEqual(data.map(x=>x.task),schedule(short));
  assert.deepEqual(report,summarize(data));
  console.log('Verified',data.length,'starts and',report.chases,'full-cast chases.');
}

if(isMainThread&&import.meta.main){
  const [cmd='results/pack-variety',dest=cmd==='--verify'?published:join(cmd,'summary.json')]=process.argv.slice(2);
  const short=process.env.SMOKE==='1';
  if(short)assert.notEqual(dest,published);
  if(cmd!=='--verify'){
    const tasks=schedule(short);
    await mkdir(cmd,{recursive:true});
    const workers=Math.min(tasks.length,+(process.env.JOBS||4));
    const pool=batch(import.meta.url,kind,workers,{dir:cmd});
    const data=[];
    try{
      for(let i=0;i<tasks.length;i+=workers){
        data.push(...await pool.run(tasks.slice(i,i+workers)));
        console.log(data.length,'of',tasks.length,'full casts');
      }
    }finally{await pool.close()}
    await save(dest,{data,report:summarize(data)});
  }
  verify(await read(dest),short);
}
