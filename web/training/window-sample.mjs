// Randomise the response before looking at its result. Each choice lasts
// two seconds, with a separate opportunity clock on each upright runner.
import assert from 'node:assert/strict';
import {mkdir,writeFile,rename,readFile,access} from 'node:fs/promises';
import {join} from 'node:path';
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {huntRandom} from '../src/huntRandom.ts';
import {HX,HY,obstacles} from '../src/arena.ts';
import {pulseWeights} from '../src/pulseWeights.ts';
import {RushWindow,windowInputs,windowSteps,pulseChoices} from '../src/rushWindow.ts';
import {batch} from './pack-search.mjs';
import {layout,surgeArena} from './surge-arena.mjs';
import {read,save} from './surge-learn.mjs';

const kind='rush-window';
export const labels=['body','action','fall','down','rush','linked','advance','reach','touch'];
export const features=windowInputs+labels.length;
export const firstTraining=791241103,sampleCount=2400;
// Round zero reproduces the published study. Later rounds use separate
// blocks above the original training, calibration and test ranges. Reserve
// a whole block even for a short dry run, so a later extension is stable.
export function roundSeed(round){
  if(!Number.isSafeInteger(round)||round<0)throw Error('Expected a nonnegative training round');
  if(!round)return firstTraining;
  const start=1_200_000_000+(round-1)*59*sampleCount;
  if(start+59*(sampleCount-1)>0x7fffffff)throw Error('Training round exceeds the seed range');
  return start;
}
export const exercise=(i,round=0)=>layout(i,roundSeed(round),17);
export async function initialGates(){
  const path=new URL('../../evidence/hunt/surges/',import.meta.url);
  const {saved}=await read(new URL('fit.json',path));
  const {pick}=await read(new URL('tune.json',path));
  assert.equal(pick.model,'balance36');
  return saved.find(t=>t.track+t.step===pick.model).weights;
}

export function roll(lab,t,weights){
  const rng=huntRandom(t.seed^0x357d8e3),span=windowSteps*10;
  const active=new Map(),data=[];
  let h,roster;
  const window=new RushWindow(26,obstacles,HX,HY,(i,id,x)=>{
    const action=Math.floor(rng()*pulseChoices.length);
    const a=h.actors[i],dx=h.player.x-a.x,dy=h.player.y-a.y,d=Math.hypot(dx,dy);
    assert.equal(id,roster[i]);assert.ok(d>1.95&&!active.has(i)&&x.every(Number.isFinite));
    active.set(i,{i,action,tick:h.ticks,x:x.slice(),sx:a.x,sy:a.y,u:dx/d,v:dy/d,
      fall:0,low:0,rush:0,linked:0,reach:0,touch:0});
    return action;
  });
  function boundary(world,motion){
    if(world.ticks===0){
      h=world;roster=world.actors.map(a=>a.id);
      assert.equal(new Set(roster).size,26);return;
    }
    for(const [i,row] of active){
      const a=world.actors[i],k=world.ticks-row.tick;
      if(k>=span*.5&&motion.rising[i]){
        row.rush=1;
        const j=motion.near[i];
        if(j>=0&&motion.rising[j])row.linked=1;
      }
      if(k<span)continue;
      assert.equal(k,span);
      const advance=(a.x-row.sx)*row.u+(a.y-row.sy)*row.v;
      data.push(...row.x,i,row.action,row.fall,row.low/span,row.rush,row.linked,advance,row.reach,row.touch);
      active.delete(i);
    }
  }
  function step(world){
    for(const [i,row] of active){
      const a=world.actors[i];
      if(!a.up)row.fall=1;
      row.low+=+!a.up;
      row.reach|=+(a.up&&Math.hypot(world.player.x-a.x,world.player.y-a.y)<2.25);
      row.touch|=+a.touching;
    }
  }
  lab.run({...t,weights,window},boundary,step);
  // Exclude windows cut short by the end of the trial.
  assert.ok(data.length>0&&data.length%features===0&&data.every(Number.isFinite));
  return {roster,rows:Float32Array.from(data)};
}

const exists=async path=>access(path).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e});
const file=(folder,i)=>join(folder,'trial-'+String(i).padStart(4,'0')+'.f32');
if(workerData?.type===kind){
  const lab=await surgeArena();
  const {weights,folder,round}=workerData.options;
  parentPort.on('message',async jobs=>{
    if(!jobs){lab.close();parentPort.close();return}
    const out=[];
    for(const i of jobs){
      const dest=file(folder,i),t=exercise(i,round);
      if(await exists(dest)){
        const bytes=await readFile(dest);
        assert.ok(bytes.length>0&&bytes.length%(features*4)===0);
        const saved=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
        assert.ok(saved.every(Number.isFinite));
        out.push({i,n:saved.length/features});
      }else{
        const {roster,rows}=roll(lab,t,weights);
        await writeFile(dest+'.tmp',Buffer.from(rows.buffer));
        await rename(dest+'.tmp',dest);
        out.push({i,n:rows.length/features,roster});
      }
    }
    parentPort.postMessage(out);
  });
}
export async function sample(folder,n,workers,round=0){
  const first=roundSeed(round);
  assert.ok(n>0&&Number.isInteger(n)&&n<=sampleCount);
  await mkdir(folder,{recursive:true});
  const weights=await initialGates();
  const spec={n,weights,firstTraining:first,windowSteps,pulseChoices,windowInputs,labels,pulseWeights,
    layouts:Array.from({length:n},(_,i)=>exercise(i,round))};
  const root=join(folder,'setup.json');
  if(await exists(root))assert.deepEqual(await read(root),spec);else await save(root,spec);
  const rosterFile=join(folder,'bodies.json');
  let roster=await exists(rosterFile)?await read(rosterFile):undefined;
  const bank=batch(import.meta.url,kind,workers,{weights,folder,round});
  let records=0;
  try{
    const b=Math.max(workers*2,8);
    for(let from=0;from<n;from+=b){
      const tasks=Array.from({length:Math.min(n-from,b)},(_,j)=>from+j);
      const done=await bank.run(tasks);
      for(const {i,n:count,roster:names} of done){
        assert.ok(tasks.includes(i)&&count>=1);records+=count;
        if(names){
          if(!roster){roster=names;await save(rosterFile,roster)}
          assert.deepEqual(names,roster);
        }
      }
      console.log(from+tasks.length,'of',n,'new layouts',records,'complete decisions');
    }
    if(!roster){
      const lab=await surgeArena();
      try{roster=roll(lab,exercise(0,round),weights).roster;await save(rosterFile,roster)}finally{lab.close()}
    }
    await save(join(folder,'manifest.json'),{...spec,roster,records});
    return records;
  }finally{await bank.close()}
}
if(isMainThread&&import.meta.main){
  const [out='results/rush-windows',n=sampleCount,round=0]=process.argv.slice(2);
  await sample(out,+n,+(process.env.JOBS||6),+round);
}
