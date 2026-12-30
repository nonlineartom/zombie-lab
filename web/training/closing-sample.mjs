// Randomise one-second approaches separately for each Clever pursuer.
// Score complete two-second windows, split by chase in the trainer.
// JOBS=6 node training/closing-sample.mjs results/closing 2400
import assert from 'node:assert/strict';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {closingInputs,closingPeriod,closingChoices} from '../src/closingStep.ts';
import {cutChoices,cutMoves} from '../src/cutMoves.ts';
import {huntRandom} from '../src/huntRandom.ts';
import {closingLab} from './closing-lab.mjs';
import {patterns} from './yard-input.mjs';
import {batch} from './pack-search.mjs';

export const labels=['body','action','early','advance','close','ready','stumble','fall','hit','hp','assist'];
const width=closingInputs+labels.length;
const ticks=closingPeriod*10,horizon=ticks*2;
export function scenario(index,first,seconds=16){
  // Oversample packs with more Clever bodies during exploration. The
  // release test returns to the game's normal mixture of personalities.
  const mode=['hunt','mostly-clever','wild','mostly-clever','hunt','clever'][index%6];
  return {index,seed:first+47*index,mode,guard:!!(index%5),scatter:!!(index%4<2),
    pattern:index%7===6?patterns[Math.floor(index/7)%patterns.length]:null,seconds};
}

export function collect(lab,t,choices=closingChoices){
  const rng=huntRandom(t.seed^0x5748149);
  const ready=[],pending=[];
  let picked=0;
  const choose=(i,x,h)=>{
    const action=Math.floor(choices.length*rng());
    const a=h.actors[i];
    assert.equal(h.hunt.roles[i],3);
    assert.equal(x[0],1);
    assert.ok(a.up&&!a.crawler&&!a.touching&&x[51]>=.09999);
    picked++;
    if(h.ticks+horizon<=t.seconds*50&&h.fight.measure.damage<100){
      pending.push({i,x:x.slice(),action,tick:h.ticks,bx:a.x,by:a.y,close:0,ready:0,stumble:0,fall:0});
    }
    return action;
  };
  const afterTick=(h,k)=>{
    const p=h.player;
    for(let j=pending.length-1;j>=0;j--){
      const r=pending[j],elapsed=k+1-r.tick,a=h.actors[r.i];
      const d=Math.hypot(a.x-p.x,a.y-p.y);
      const down=!a.up||h.pack.sims[r.i].out>0;
      if(down){r.fall=1;if(elapsed<=ticks)r.stumble=1}
      if(a.up&&d<2.25)r.close++;
      if(!down&&d<1.42)r.ready=1;
      if(elapsed===ticks||elapsed===horizon){
        // Against the *eventual* position, how many metres did the
        // zombie itself save? A player running at it gains no credit.
        const gain=Math.hypot(r.bx-p.x,r.by-p.y)-d;
        if(elapsed===ticks)r.early=gain;
        else{
          r.advance=gain;pending.splice(j,1);ready.push(r);
        }
      }
    }
  };
  const run=lab.play({...t,choose,afterTick});
  assert.equal(pending.length,0);
  const shots=[];
  let total=0;
  for(const e of run.row.events){
    if(!e.damage)continue;
    const amount=Math.min(e.damage,100-total);
    shots.push({tick:Math.round(e.t*200),i:e.i,amount});
    total+=amount;
    if(total>=100)break;
  }
  const values=[];
  for(const r of ready){
    const start=4*r.tick,end=4*(r.tick+horizon);
    let hp=0,assist=0;
    for(const e of shots){
      if(e.tick<=start||e.tick>end)continue;
      if(r.i===e.i)hp+=e.amount;
      else if(r.ready)assist=1;
    }
    values.push(...r.x,r.i,r.action,r.early,r.advance,r.close/horizon,r.ready,r.stumble,r.fall,+!!hp,hp,assist);
  }
  assert.ok(values.every(Number.isFinite)&&values.length===width*ready.length);
  return {data:Float32Array.from(values),count:ready.length,picked,run};
}

if(workerData?.type==='closing-sample'){
  const {out,split}=workerData.options;
  const choices=split?cutChoices:closingChoices;
  const lab=await closingLab(split?cutMoves:undefined);
  async function play(t){
    const name=join(out,'chase-'+String(t.index).padStart(5,'0')+'.f32');
    if(process.env.RESUME){
      try{
        const buf=await readFile(name);
        assert.equal(buf.length%(4*width),0);
        return buf.length/(4*width);
      }catch(e){if(e.code!=='ENOENT')throw e}
    }
    const a=collect(lab,t,choices);
    if(t.index===0){
      const b=collect(lab,t,choices);
      assert.deepEqual(a.data,b.data);
      assert.deepEqual(a.run.row,b.run.row);
      assert.deepEqual(a.run.pose,b.run.pose);
    }
    await writeFile(name+'.tmp',Buffer.from(a.data.buffer));await rename(name+'.tmp',name);
    return a.count;
  }
  parentPort.on('message',async tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    const rows=[];
    for(const task of tasks)rows.push(await play(task));
    parentPort.postMessage(rows);
  });
}

if(isMainThread&&import.meta.main){
  const split=process.env.SPLIT==='1';
  const [out=split?'results/cut':'results/closing',size=split?'3600':'2400',
    start=split?'410573731':'339147001']=process.argv.slice(2);
  const n=+size,jobs=+(process.env.JOBS||4),seconds=process.env.SMOKE?4:16;
  assert.ok(n>0&&Number.isInteger(n)&&Number.isInteger(+start)&&+start>=0);
  const tasks=Array.from({length:n},(_,k)=>scenario(k,+start,seconds));
  const config={tasks,closingInputs,ticks,horizon,closingChoices:split?cutChoices:closingChoices,width,labels};
  if(split)config.moves=cutMoves;
  await mkdir(out,{recursive:true});
  const setup=join(out,'setup.json');
  if(process.env.RESUME)assert.deepEqual(JSON.parse(await readFile(setup)),config);
  else await writeFile(setup,JSON.stringify(config)+'\n',{flag:'wx'});
  const lab=batch(import.meta.url,'closing-sample',jobs,{out,split});
  let total=0;
  try{
    for(let j=0;j<n;j+=jobs*2){
      const group=tasks.slice(j,j+2*jobs);
      const counts=await lab.run(group);
      total+=counts.reduce((a,b)=>a+b,0);
      console.log('Chases',j+group.length,'/',n,'closing decisions',total);
    }
  }finally{await lab.close()}
}
