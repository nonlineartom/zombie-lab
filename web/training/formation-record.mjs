// Record all 24 choices, not just successful contacts. The first scene
// matches the film. The rest are fixed before running any model.
import assert from 'node:assert/strict';
import {writeFile,rename} from 'node:fs/promises';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {deals} from '../src/formation.ts';
import {letters,persona} from '../src/persona.ts';
import {nameOf} from '../src/roster.ts';
import {batch} from './pack-search.mjs';
import {openArena} from './formation-sample.mjs';

const encode=row=>row.map(i=>letters[i]).join('');
const cm=v=>Math.round(v*100);
if(workerData?.type==='formation-record'){
  const lab=await openArena();
  async function record({group,seed}){
    let first,start,ids,x;
    const routes={};
    let events=0;
    for(const guard of [true,false]){
      const table=routes[+guard]={};
      for(const roles of deals){
        const t={group,guard,seed,route:0};
        const {row,initial,startXY,observed}=await lab.play(t,()=>roles,10);
        first??=initial;x??=observed;start??=startXY;ids??=row.bodies.map(t=>t.id);
        assert.deepEqual(row.identities,roles);assert.deepEqual(startXY,start);
        assert.deepEqual(initial,first);assert.deepEqual(x,observed);
        assert.deepEqual(row.bodies.map(t=>t.id),ids);assert.equal(row.route.length,50);
        const positions=row.route.flat();
        assert.ok(positions.every(Number.isFinite)&&positions.length===500);
        assert.equal(row.damage,row.events.reduce((a,e)=>a+e.damage,0));
        // The 2,000th accumulated 5 ms substep may be a fraction of a
        // nanosecond over 10. Check the tick and the clock error separately.
        for(const e of row.events){
          const step=Math.round(e.t*200);
          assert.ok(step>=0&&step<=2000&&Math.abs(e.t-step/200)<1e-8&&e.i>=0&&e.i<4);
        }
        events+=row.events.length;
        table[encode(roles)]={roles,xy:positions.map(cm),
          events:row.events.map(e=>[Math.round(1000*e.t),e.i,e.kind,e.damage,cm(e.x),cm(e.y)])};
      }
    }
    const mixed=encode(ids.map((_,j)=>persona(seed,j)));
    return {seed,team:group,mixed,events,start:start.map(cm),seconds:10,
      names:ids.map(nameOf),routes,formation:[...x]};
  }
  parentPort.on('message',async tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    const rows=[];
    for(const t of tasks){
      try{rows.push(await record(t))}
      catch(error){console.error('Recording failed',t,error.stack);throw error}
    }
    parentPort.postMessage(rows);
  });
}
if(isMainThread&&import.meta.main){
  const [out='results/formation-record.json']=process.argv.slice(2);
  const jobs=+(process.env.JOBS||3);
  const arena=batch(import.meta.url,'formation-record',jobs,{});
  const entries=[];
  try{
    for(let j=0;j<12;j+=3){
      const rows=await arena.run([1,0,2].map((group,k)=>({
        group,seed:j+k===0?63133726:147801331+137*(j+k),
      })));
      entries.push(...rows);
      console.log('Recorded',entries.length,'starts,',entries.length*48,'chases');
    }
    const modes=deals.map(encode);
    const pack={title:'Swap roles',n:4,modes,entries,edit:true};
    await writeFile(out+'.tmp',JSON.stringify(pack)+'\n');await rename(out+'.tmp',out);
  }finally{await arena.close()}
}
