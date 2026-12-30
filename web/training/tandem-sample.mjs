// Replay the identical approach with each timing choice. Whole body
// pairings, including both defence settings, stay in one partition.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {batch} from './pack-search.mjs';
import {experiment,moves,labels} from './tandem-arena.mjs';
import {pairInputs,waitTicks} from '../src/tandem.ts';

// Use the solver's definition of crawler. The one-legged soldier also
// travels on the floor. These four may lead but never defer a hand plan.
export const followers=Array.from({length:26},(_,i)=>i).filter(i=>![4,20,21,22].includes(i));
export const offsets=[1,6,9,15,24,3,18];
export const pairs=offsets.flatMap((shift,k)=>followers.map(i=>({
  pair:[i,(i+shift)%26],split:k<5?'train':k===5?'validation':'test',
})));
const meta=['index','tick','guard','move','role','partner'];
const width=meta.length+pairInputs+labels.length*waitTicks.length;
if(workerData?.type==='tandem-sample'){
  const arena=await experiment();
  parentPort.on('message',tasks=>{
    if(!tasks){arena.close();parentPort.close();return}
    const out=tasks.map(t=>{
      const r=arena.match({...t,move:moves[t.move]});
      if(!r)return null;
      const values=Float32Array.of(t.index,r.k,+t.guard,t.move,...r.roles,...r.x,...r.y.flat());
      assert.equal(values.length,width);assert.ok(values.every(Number.isFinite));
      return values;
    });
    parentPort.postMessage(out);
  });
}
export async function samplePairs(url,type,[dir,size,first],spec){
  const {width}=spec;
  const n=+size,start=+first;
  assert.ok(n>0&&n%12===0&&Number.isSafeInteger(start));
  assert.equal(new Set(pairs.map(t=>t.pair.join())).size,pairs.length);
  // Ensure the reverse order of a test pair is not in the fitting bank.
  const unique=new Set(pairs.map(t=>t.pair.slice().sort((a,b)=>a-b).join()));
  assert.equal(unique.size,pairs.length);
  const teams=process.env.SMOKE?pairs.slice(0,3):pairs;
  const options={pairs:teams,n,start,moves,...spec};
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json'),resume=!!process.env.RESUME;
  if(resume)assert.deepEqual(JSON.parse(await readFile(setup,'utf8')),options);
  else await writeFile(setup,JSON.stringify(options)+'\n',{flag:'wx'});
  const lab=batch(url,type,+(process.env.JOBS||4),{});
  const counts=[];
  let records=0;
  try{
    for(const [i,{pair}] of teams.entries()){
      const path=join(dir,'pair-'+i+'.f32');
      let kept;
      if(resume)try{
        const file=await readFile(path);
        assert.equal(file.byteLength%(4*width),0);kept=file.byteLength/(4*width);
      }catch(e){if(e.code!=='ENOENT')throw e}
      if(kept===undefined){
        const rows=await lab.run(Array.from({length:n},(_,j)=>({
          pair,index:j,seed:start+n*i+j,guard:!!(j%2),move:Math.floor(j/2)%moves.length,
        })));
        const valid=rows.filter(Boolean);
        kept=valid.length;
        assert.ok(kept>0);
        await writeFile(path+'.tmp',Buffer.concat(valid.map(v=>Buffer.from(v.buffer))));
        await rename(path+'.tmp',path);
      }
      assert.ok(kept>0&&kept<=n);
      counts.push(kept);records+=kept;
      console.log(i+1,'/',teams.length,'pair',pair.join('/'),'matched',kept,'/',n,'total',records);
    }
    await writeFile(join(dir,'manifest.json'),JSON.stringify({...options,records,counts})+'\n');
  }finally{await lab.close()}
}

if(isMainThread&&import.meta.main){
  const [dir='results/tandem1',size='336',first='91603391']=process.argv.slice(2);
  await samplePairs(import.meta.url,'tandem-sample',[dir,size,first],{labels,width,waitTicks,inputs:pairInputs,meta});
}
