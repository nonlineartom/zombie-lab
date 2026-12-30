// Transfer a frozen close-range policy from paired trials into whole
// yards. None of the positions, first roles or physics settings change.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {participants} from './contact-arena.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';
import {model as presenceModel} from './presence-check.mjs';
import {patterns} from './yard-input.mjs';

const modes=['stock','new'];
const fields=['hit','hp','multi','chain','triple','hits','follows','attackers','first','grips','bites','falls',
  'upright','nearby','exposed','changed','active','changes','opportunities'];
const arenas=['ambush','yard','cast'];
const seeds={presence:247519009,follow:254571191,reply:312180611,together:259193209};
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const archive=async name=>load(new URL('../../evidence/hunt/'+name+'.json',import.meta.url));
const obj=(names,f)=>Object.fromEntries(names.map((k,j)=>[k,f(k,j)]));
const avg=rows=>obj(modes,m=>obj(fields,k=>mean(rows.map(r=>r[m][k]))));
// Recheck the individual measurements even if the rows came from disk.
export function sanity(r,names,arena,seconds){
  assert.ok(names.every(k=>Number.isFinite(r[k])));
  assert.ok(Number.isInteger(r.hp)&&r.hp>=0&&r.hp<=100);
  assert.equal(r.hit,+(r.hp>0));assert.equal(r.hit,+(r.attackers>0));
  assert.equal(r.multi,+(r.attackers>1));assert.ok((r.chain===0||r.chain===1)&&r.chain<=r.multi);
  const size={ambush:4,yard:11,cast:26}[arena];
  assert.ok(Number.isInteger(r.attackers)&&r.attackers>=0&&r.attackers<=size);
  assert.ok(r.first>=0&&r.first<=seconds+1e-6);
  if(!r.hit)assert.equal(r.first,seconds);
  assert.ok(r.upright>=0&&r.upright<=1&&r.falls>=0);
}
export function transfers(report){
  const d=report.combined.vs;
  const tolerance={ambush:[.28,.12],yard:[1,.35],cast:[2.25,.64]};
  return d.hp.delta>.3&&(d.hp.lo>0||d.chain.lo>0)&&d.hit.delta>=-.006&&
    d.chain.delta>=0&&d.first.delta<=.07&&d.upright.delta>=-.006&&
    arenas.every(k=>{
      const v=report[k].vs;
      return v.hp.delta>=-tolerance[k][0]&&v.falls.delta<=tolerance[k][1]&&
        v.hit.delta>=-.022&&v.chain.delta>=-.028;
    });
}
if(workerData?.type==='contact-check'){
  const {arena,models}=workerData.options;
  const lab=await participants(arena,models);
  function trial(t){
    const a=lab.play(t,false),b=lab.play(t,true);
    assert.deepEqual(a.initial,b.initial);
    assert.deepEqual(a.identities,b.identities);
    if(models.clean){
      // No change is allowed until damage has already been scored.
      assert.equal(a.stats.hit,b.stats.hit);assert.equal(a.stats.first,b.stats.first);
      const first=events=>events.findIndex(e=>e.damage>0);
      const end=first(a.events)+1;
      assert.deepEqual(a.events.slice(0,end),b.events.slice(0,end));
      if(!end)assert.equal(b.stats.opportunities,0);
    }
    if(!b.stats.changed){
      assert.deepEqual(a.pose,b.pose);
      assert.deepEqual(a.events,b.events);
    }
    if(t.replay){
      assert.deepEqual(lab.play(t,true),b);
      assert.deepEqual(lab.play(t,false),a);
    }
    return {...t,stock:a.stats,new:b.stats};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}
function describe(rows){
  const starts=[...Map.groupBy(rows,r=>r.seed).values()];
  const matched=starts.map(pair=>{
    assert.equal(pair.length,2);assert.notEqual(pair[0].guard,pair[1].guard);
    return avg(pair);
  });
  const vs=differences(matched,obj(fields,k=>r=>r.new[k]-r.stock[k]));
  return {layouts:matched.length,summary:avg(rows),vs,
    guarded:avg(rows.filter(r=>r.guard)),open:avg(rows.filter(r=>!r.guard)),
    pilot:avg(rows.filter(r=>!r.pattern)),commands:avg(rows.filter(r=>r.pattern))};
}
export function tasks(arena,start,k,n){
  const seconds=arena==='ambush'?10:16;
  return Array.from({length:n},(_,j)=>j+k).flatMap(i=>{
    const pattern=i%4===3?patterns[Math.floor(i/4)%patterns.length]:null;
    const mode=arena==='ambush'?'hunt':Math.floor(i/4)%2?'wild':'hunt';
    const scatter=!pattern&&arena!=='ambush'&&!!((i+Math.floor(i/8))%2);
    return [true,false].map(guard=>({seed:start+37*i,guard,scatter,mode,pattern,seconds,replay:i===0&&guard}));
  });
}
if(isMainThread&&import.meta.main){
  const [type,dir='results/contact-'+type,out=join(dir,'report.json')]=process.argv.slice(2);
  assert.ok(Object.hasOwn(seeds,type));
  const smoke=!!process.env.SMOKE,readOnly=!!process.env.READ_ONLY;
  const models={},conditions={};
  if(type==='presence'||type==='together'){
    models.presence=await presenceModel();
    conditions.presence=!smoke&&(await archive('presence-check')).eligible;
  }
  if(type!=='presence'){
    models.follow=await archive('follow-weights');
    if(type==='reply')models.clean=true;
    conditions.follow=!smoke&&(await archive(type==='reply'?'reply':'follow-check')).eligible;
    assert.equal(models.follow.name,'follow');
  }
  const cfg={smoke,type,conditions,start:seeds[type]+(smoke?0:17),n:smoke?4:96,arenas};
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json');
  if(readOnly||process.env.RESUME)assert.deepEqual(await load(setup),{...cfg,models});
  else await writeFile(setup,JSON.stringify({...cfg,models})+'\n',{flag:'wx'});
  const all=[],report={...cfg};
  for(const [j,arena] of arenas.entries()){
    const lab=readOnly?null:batch(import.meta.url,'contact-check',+(process.env.JOBS||4),{arena,models});
    const rows=[];
    try{
      for(let k=0;k<cfg.n;k+=12){
        const path=join(dir,arena+'-'+k+'.json');
        const jobs=tasks(arena,cfg.start+j*100003,k,Math.min(12,cfg.n-k));
        let data;
        if(readOnly||process.env.RESUME)try{data=await load(path)}catch(e){if(readOnly||e.code!=='ENOENT')throw e}
        if(!data){
          data=await lab.run(jobs);
          await writeFile(path+'.tmp',JSON.stringify(data)+'\n');await rename(path+'.tmp',path);
        }
        assert.equal(data.length,jobs.length);
        for(const [i,t] of jobs.entries()){
          const row=data[i];
          assert.deepEqual(obj(Object.keys(t),k=>row[k]),t);
          for(const m of modes){
            const r=row[m];
            sanity(r,fields,arena,t.seconds);
            assert.equal(r.chain,+(r.follows>0));assert.equal(r.hit,+(r.hits>0));
            assert.ok(r.hits>=r.attackers&&r.changes<=r.opportunities);
            assert.ok(r.changed<=r.exposed);
          }
          if(models.clean||!row.new.changed){
            assert.equal(row.stock.first,row.new.first);assert.equal(row.stock.hit,row.new.hit);
          }
          if(!row.new.changed){
            for(const k of fields.slice(0,fields.indexOf('exposed')))assert.equal(row.stock[k],row.new[k]);
          }
        }
        rows.push(...data);
        console.log(type,arena,rows.length/2,'/',cfg.n,'layouts');
      }
    }finally{await lab?.close()}
    report[arena]=describe(rows);all.push(...rows);
  }
  report.combined=describe(all);
  report.eligible=!smoke&&Object.values(conditions).every(Boolean)&&transfers(report);
  await writeFile(out+'.tmp',JSON.stringify(report,rounded)+'\n');await rename(out+'.tmp',out);
  console.log(type,'eligible',report.eligible,'damage',report.combined.vs.hp);
}
