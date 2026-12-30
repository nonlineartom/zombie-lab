// Collect only the instants when sight has been lost. The true player
// position supplies the label after the local evidence has been frozen.
// JOBS=4 node training/search-sample.mjs results/search1 720 41170201
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {SearchMap,searchInputs,offsets} from '../src/searchMap.ts';
import {HX,HY,obstacles} from '../src/arena.ts';
import {controls,patterns} from './yard-input.mjs';
import {batch} from './pack-search.mjs';
const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
export const names=['pilot','pilot','pilot','pilot','pilot',...patterns];
const width=searchInputs+2;
if(workerData?.type==='search-sample'){
  const {out}=workerData.options;
  const [mj,assets,student,rush]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f)),
    asset('student.json').then(JSON.parse),asset('hunt-rush.json').then(JSON.parse)]);
  const hunt={...liveHunt({mix:'mixed',quiet:false,shuffle:0},rush),
    pincer:undefined,styles:undefined,search:undefined,sight:false};
  const h=new Horde(mj,assets,1,undefined,true,0,true,student,true,true,
    {hunt,autoDefense:true,scheduledTouch:true,clearScatter:true});
  const {actors,player,pack,hunt:mind}=h,f=mind.flock,eyes=new SearchMap(obstacles,HX,HY);
  const guard=h.defense,sense=mind.sense.bind(mind);
  let rows;
  mind.sense=(...args)=>{
    sense(...args);
    for(const [i,z] of actors.entries()){
      const s=pack.sims[i];
      if(f.seen[i]||!f.confidence[i]||(!z.up&&!z.crawler)||s.out>0)continue;
      const r=s.pelvisR();
      const state=eyes.read(i,z,Math.atan2(r[3],r[0]),f);
      const dx=player.x-f.goalX[i],dy=player.y-f.goalY[i];
      rows.push(...state,dx*eyes.u+dy*eyes.v,dy*eyes.u-dx*eyes.v);
    }
  };
  const collect=async ({j,seed})=>{
    const path=join(out,'chase-'+String(j).padStart(5,'0')+'.f32');
    if(process.env.RESUME){
      try{
        const bytes=await readFile(path);
        assert.equal(bytes.length%(width*4),0);return bytes.length/(4*width);
      }catch(e){if(e.code!=='ENOENT')throw e}
    }
    const name=names[j%names.length],pilot=name==='pilot',defended=!!((j+Math.floor(j/10))%2);
    h.defense=defended?guard:undefined;
    hunt.mix=(j+Math.floor(j/20))%3===0?'wild':'mixed';
    hunt.shuffle=j%4;
    h.reset(seed,pilot&&!!(Math.floor(j/10)%2));
    assert.ok(!h.overlapAtRest());
    const input=pilot?null:controls(name,seed,h.spec.player);
    rows=[];
    for(let k=0;k<800;k++)h.tick(input?input(k,defended):null);
    assert.equal(pack.sims[0].warningCount(),0);
    assert.ok(rows.every(Number.isFinite));
    await writeFile(path+'.tmp',Buffer.from(Float32Array.from(rows).buffer));
    await rename(path+'.tmp',path);
    return rows.length/width;
  };
  parentPort.on('message',async tasks=>{
    if(!tasks){h.dispose();parentPort.close();return}
    try{
      const result=[];
      for(const t of tasks)result.push(await collect(t));
      parentPort.postMessage(result);
    }catch(error){throw new Error('Search chase failed',{cause:error})}
  });
}
if(isMainThread&&import.meta.main){
  const [out='results/search1',n='720',start='41170201']=process.argv.slice(2);
  const count=Number(n),jobs=+(process.env.JOBS||4);
  await mkdir(out,{recursive:true});
  const config={n:count,start:+start,names,width,inputs:searchInputs,offsets};
  const setup=join(out,'setup.json');
  if(process.env.RESUME)assert.deepEqual(JSON.parse(await readFile(setup,'utf8')),config);
  else await writeFile(setup,JSON.stringify(config)+'\n',{flag:'wx'});
  const lab=batch(import.meta.url,'search-sample',jobs,{out});
  let records=0;
  try{
    for(let i=0;i<count;i+=4*jobs){
      const tasks=Array.from({length:Math.min(4*jobs,count-i)},(_,j)=>({j:i+j,seed:+start+83*(i+j)}));
      const rows=await lab.run(tasks);
      records+=rows.reduce((a,b)=>a+b,0);
      console.log(i+tasks.length,'/',count,'chases,',records,'lost sightings');
    }
  }finally{await lab.close()}
  await writeFile(join(out,'manifest.json'),JSON.stringify({...config,records})+'\n');
}
