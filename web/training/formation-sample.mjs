// Record every way of assigning four roles on a given start. Geometry,
// body traits, private random draws and the command sequence stay fixed.
// The player can still respond differently to different pursuers.
import assert from 'node:assert/strict';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {deals,formation,formationInputs} from '../src/formation.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {ambushTeams} from '../src/ambush.ts';
import {laboratory} from './hunt-yard.mjs';
import {batch} from './pack-search.mjs';

export const routes=[null,null,'turn',null,'sidestep',null,'hold',null,'charge',null];
export const targets=['hit','two','chain','attackers','damage','early','grip','bite',
  'pincer','upright','fall','threat','aggressive','fast','boisterous','clever'];
export const splits={train:2400,validation:400,test:400,giant:400};
const meta=['seedOffset','team','guard','route'];
const cap=x=>Math.min(1,Math.max(0,x));
export function outcomes(r){
  let sum=0,chain=0,latch=0,bite=0;
  const hits=[],struck=new Set(),roles=[0,0,0,0];
  for(const e of r.events){
    if(e.kind==='grip')latch=1;
    if(!e.damage)continue;
    if(hits.some(h=>h.i!==e.i&&Math.round((e.t-h.t)*1e6)<800000))chain=1;
    hits.push(e);sum+=e.damage;
    if(e.kind==='mouth')bite=1;
    struck.add(e.i);roles[r.identities[e.i]]=1;
    if(sum>=100)break;
  }
  const early=r.hit?cap(1-r.firstHit/r.seconds):0;
  return [r.hit,+(struck.size>=2),chain,struck.size/4,cap(sum/35),early,latch,bite,
    r.pincer,r.upright,cap(r.falls/3),r.threat,...roles];
}
export function profile(index,split,offset,start){
  const group=split==='giant'?2:index%2,guard=!!((index>>1)&1);
  const route=Math.floor(index/4)%routes.length;
  return {group,guard,route,seed:start+offset*37,offset};
}
export function readFormation(h){
  return formation(h.actors,h.pack.sims,h.traits,h.rush?.capable,h.player,h.seed,h.hunt.config.shuffle);
}
export async function openArena(){
  const rush=JSON.parse(await readFile(new URL('../public/hunt-rush.json',import.meta.url),'utf8'));
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},rush,undefined,'ambush');
  const labs=[];
  async function get(group){
    return labs[group]??=await laboratory({...config,ambush:group,clearScatter:true});
  }
  async function play(t,choose,seconds=8){
    const {group,seed,guard,route}=t;
    const lab=await get(group);
    let observed;
    const beforeTick=h=>{
      observed=readFormation(h);
      const roles=choose?.(observed,h);
      if(roles)h.hunt.roles.set(roles);
    };
    const {row,initial,startXY}=lab.run({seed,guard,beforeTick,seconds,mode:'hunt',pattern:routes[route],trace:true});
    assert.deepEqual(row.bodies.map(b=>b.id),ambushTeams[group]);
    return {observed,row,initial,startXY};
  }
  async function record(t){
    const {group,offset,guard,route}=t;
    const y=[];
    let x,start;
    for(const draw of deals){
      const {observed,row,initial}=await play(t,()=>draw);
      assert.deepEqual(row.identities,draw);
      x??=observed;start??=initial;
      assert.deepEqual(x,observed);assert.deepEqual(initial,start);
      const a=outcomes(row);
      assert.equal(a.length,targets.length);
      assert.ok(a.every(v=>v>=0&&v<=1));
      y.push(...a);
    }
    const values=Float32Array.of(offset,group,+guard,route,...x,...y);
    assert.ok(values.every(Number.isFinite));
    return values;
  }
  return {play,record,close:()=>labs.forEach(lab=>lab.close())};
}
if(workerData?.type==='formation'){
  const arena=await openArena();
  parentPort.on('message',async tasks=>{
    if(!tasks){arena.close();parentPort.close();return}
    const rows=[];
    for(const task of tasks)rows.push(await arena.record(task));
    parentPort.postMessage(rows);
  });
}
if(isMainThread&&import.meta.main){
  const [folder='results/formation1',first='120571003']=process.argv.slice(2);
  const start=+first,smoke=!!process.env.SMOKE;
  const plan=smoke?{train:4,validation:2,test:2,giant:2}:splits;
  const inputs=formationInputs,width=meta.length+inputs*4+deals.length*targets.length;
  const setup={start,smoke,plan,targets,deals,inputs,width,meta,routes,teams:ambushTeams,seconds:8};
  const jobs=+(process.env.JOBS||6);
  assert.ok(Number.isSafeInteger(start)&&Number.isInteger(jobs)&&jobs>0);
  const pool=batch(import.meta.url,'formation',jobs,{}),begin=Date.now();
  const stride=smoke?2:24;
  await mkdir(folder,{recursive:true});
  const path=join(folder,'setup.json');
  if(process.env.RESUME)assert.deepEqual(JSON.parse(await readFile(path,'utf8')),setup);
  else await writeFile(path,JSON.stringify(setup)+'\n',{flag:'wx'});
  let count=0;
  const files=[];
  try{
    for(const [split,n] of Object.entries(plan)){
      for(let index=0;index<n;index+=stride){
        const size=Math.min(n-index,stride),name=split+'-'+index+'.f32';
        const dest=join(folder,name);
        let chunk;
        if(process.env.RESUME)try{chunk=await readFile(dest)}catch(e){if(e.code!=='ENOENT')throw e}
        if(!chunk){
          const tasks=Array.from({length:size},(_,j)=>profile(index+j,split,count+j,start));
          const rows=await pool.run(tasks);
          chunk=Buffer.concat(rows.map(x=>Buffer.from(x.buffer)));
          assert.equal(chunk.length,size*width*4);
          await writeFile(dest+'.tmp',chunk);await rename(dest+'.tmp',dest);
        }
        assert.equal(chunk.length,size*width*4);
        files.push({name,split,size});
        count+=size;
        console.log(split,index+size,'/',n,count,'layouts',count*deals.length,'chases',
          Math.round((Date.now()-begin)/1000),'s');
      }
    }
    await writeFile(join(folder,'manifest.json'),JSON.stringify({...setup,files,count})+'\n');
  }finally{await pool.close()}
}
