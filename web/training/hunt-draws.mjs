// On a fixed start, cross the pack's role order with its private neural
// inputs. A player's button sequence can be locked independently of both.
// Each of these four cases has a corresponding ordinary game URL.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {letters} from '../src/persona.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from './hunt-yard.mjs';
import {batch} from './pack-search.mjs';
import {patterns} from './yard-input.mjs';
import {random} from './interaction-rollout.mjs';
import {mean,rounded} from './matched.mjs';

const modes=['hunt','wild'];
const names=['original','shuffled','roles','private'];
const pairings={shuffle:[[0,1]],roles:[[0,2],[3,1]],private:[[0,3],[2,1]]};
const obj=(names,fn)=>Object.fromEntries(names.map(k=>[k,fn(k)]));
const load=async path=>JSON.parse(await readFile(path,'utf8'));

function describe({row:r}){
  const hit=r.events.find(e=>e.damage>0);
  let hp=0,mask=0;
  for(const e of r.events){
    if(e.damage>0)mask|=1<<e.i;
    hp=Math.min(100,hp+e.damage);
    if(hp>=100)break;
  }
  assert.equal(hp,Math.min(100,r.damage));
  assert.equal(+!!hit,r.hit);
  return {order:r.identities.map(i=>letters[i]).join(''),first:hit?.i??-1,time:hit?Math.round(hit.t*200)/200:null,
    attack:hit?.kind??null,mask,hp};
}

export function separate(x,y){
  const {order:a,first:i}=x,{order:b,first:j}=y;
  const both=+(i>=0&&j>=0);
  // A miss and a simultaneous double miss never count as a changed
  // first attacker. Report a hit turning into a miss separately.
  return {differentRoles:[...a].filter((r,k)=>r!==b[k]).length,both,onlyOne:+((i<0)!==(j<0)),
    body:both*+(i!==j),kind:both*+(x.attack!==y.attack),time:both?Math.abs(x.time-y.time):0,
    team:+(x.mask!==y.mask),hp:+(x.hp!==y.hp),gap:Math.abs(x.hp-y.hp)};
}

function displacement(a,b){
  const x=a.row.route.at(-1),y=b.row.route.at(-1);
  assert.equal(x.length,24);assert.equal(y.length,24);
  const gap=k=>Math.hypot(x[2*k]-y[2*k],x[2*k+1]-y[2*k+1]);
  return {player:gap(0),zombie:mean(Array.from({length:11},(_,k)=>gap(k+1)))};
}

if(workerData?.type==='draws'){
  const rush=await load(new URL('../public/hunt-rush.json',import.meta.url));
  const policy=liveHunt({mix:'mixed',shuffle:0,quiet:false},rush);
  const lab=await laboratory({...policy,clearScatter:true});
  const settings=new Map();
  function play(t,mode){
    const id=mode+'-'+t.guard;
    let poses,values;
    function run(shuffle,lineup){
      // Lab worlds are reused by mode and guard. Install the normal
      // share-link settings *before* the next complete physics reset.
      const opts=settings.get(id);
      if(opts)Object.assign(opts,{shuffle,lineup});
      const result=lab.run({...t,mode,trace:true,beforeTick(h){
        const c=h.hunt.config;
        if(opts)assert.equal(c,opts);
        else settings.set(id,c);
        assert.equal(c.shuffle,shuffle);assert.equal(c.lineup,lineup);
        const traits=h.traits.map(t=>({...t.values}));
        values??=traits;
        assert.deepEqual(traits,values);
      }});
      poses??=result.initial;
      assert.deepEqual(result.initial,poses);
      return result;
    }
    const original=run(0),shuffled=run(1);
    const a=describe(original),b=describe(shuffled);
    const trials=[original,shuffled,run(0,b.order),run(1,a.order)];
    const record=trials.map(describe);
    assert.equal(record[2].order,b.order);assert.equal(record[3].order,a.order);
    if(t.repeat){
      const test=run(0,a.order);
      assert.deepEqual(test.row,original.row);assert.deepEqual(test.pose,original.pose);
    }
    const by=obj(Object.keys(pairings),which=>pairings[which].map(([i,j])=>
      ({...separate(record[i],record[j]),...displacement(trials[i],trials[j])})));
    return {record,by};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>({...t,...obj(modes,m=>play(t,m))})));
  });
}

// Resample layouts. Retain both guard variants and both orientations of
// a one-factor switch in each draw. Conditional ratios use the sum of
// the joint counts in each resample, not an average over survivors.
export function summarize(rows,reps=2000){
  const groups=[...Map.groupBy(rows,t=>t.seed).values()];
  for(const pair of groups){
    assert.equal(pair.length,2);assert.notEqual(pair[0].guard,pair[1].guard);
  }
  const rng=random(173109);
  const samples=Array.from({length:reps},()=>Int32Array.from(groups,()=>Math.floor(rng()*groups.length)));
  const compare=(mode,which)=>{
    const blocks=groups.map(g=>g.flatMap(r=>r[mode].by[which]));
    const width=2*pairings[which].length;
    for(const block of blocks)assert.equal(block.length,width);
    const total=width*blocks.length;
    const sum=k=>blocks.map(b=>b.reduce((s,v)=>s+v[k],0));
    const both=sum('both');
    function estimate(key){
      const conditional=['body','time','kind'].includes(key);
      const den=conditional?both:blocks.map(()=>width),values=sum(key);
      const n=den.reduce((a,b)=>a+b,0),count=values.reduce((a,b)=>a+b,0);
      if(n===0)return {n,mean:null,lo:null,hi:null};
      const draws=[];
      for(const sample of samples){
        let a=0,b=0;
        for(const i of sample){a+=values[i];b+=den[i]}
        if(b)draws.push(a/b);
      }
      draws.sort((a,b)=>a-b);
      return {n,mean:count/n,lo:draws[Math.floor(draws.length*.025)],hi:draws[Math.ceil(draws.length*.975)-1]};
    }
    return {total,...obj(Object.keys(blocks[0][0]),estimate)};
  };
  return {layouts:groups.length,...obj(modes,m=>obj(Object.keys(pairings),k=>compare(m,k)))};
}

if(isMainThread&&import.meta.main){
  const [dir='results/draws',dest=join(dir,'summary.json')]=process.argv.slice(2);
  const smoke=!!process.env.SMOKE,n=smoke?4:160,seconds=smoke?3:12,start=193824307;
  const cfg={start,n,seconds,patterns,modes,names,pairings,smoke};
  const setup=join(dir,'setup.json');
  await mkdir(dir,{recursive:true});
  if(process.env.RESUME)assert.deepEqual(await load(setup),cfg);
  else await writeFile(setup,JSON.stringify(cfg)+'\n',{flag:'wx'});
  const pool=batch(import.meta.url,'draws',Math.min(n*2,+(process.env.JOBS||4)),{});
  const rows=[];
  try{
    for(let offset=0;offset<n;offset+=8){
      const batchPath=join(dir,'batch-'+offset+'.json');
      const tasks=Array.from({length:Math.min(8,n-offset)},(_,j)=>offset+j).flatMap(i=>
        [false,true].map(guard=>({seed:start+i*43,guard,scatter:i%4===2,seconds,
          pattern:i%2?patterns[(i>>1)%patterns.length]:null,repeat:i===0})));
      let data;
      if(process.env.RESUME)try{data=await load(batchPath)}catch(e){if(e.code!=='ENOENT')throw e}
      if(!data){
        data=await pool.run(tasks);
        await writeFile(batchPath+'.tmp',JSON.stringify(data)+'\n');await rename(batchPath+'.tmp',batchPath);
      }
      assert.equal(data.length,tasks.length);
      for(const [j,t] of tasks.entries())assert.deepEqual(obj(Object.keys(t),k=>data[j][k]),t);
      rows.push(...data);
      console.log(rows.length/2,'/',n,'layouts',rows.length*8,'chases');
    }
  }finally{await pool.close()}
  const columns=['seed','guard','scatter','pattern','mix','draw','order','first','time','attack','mask','hp'];
  const samples=rows.flatMap(r=>modes.flatMap(m=>r[m].record.map((a,i)=>
    [r.seed,r.guard,r.scatter,r.pattern,m,names[i],a.order,a.first,a.time,a.attack,a.mask,a.hp])));
  assert.equal(samples.length,16*n);
  const report={...cfg,chases:samples.length,columns,samples,all:summarize(rows),
    pilot:summarize(rows.filter(r=>!r.pattern)),commands:summarize(rows.filter(r=>r.pattern))};
  await writeFile(dest+'.tmp',JSON.stringify(report,rounded)+'\n');await rename(dest+'.tmp',dest);
  for(const mode of modes)for(const [key,t] of Object.entries(report.all[mode]))
    console.log(mode,key,t.body.n,'both hit',t.body.mean,'first attacker changed');
}
