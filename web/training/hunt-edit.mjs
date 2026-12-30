// A single personality edit in a complete 26-body yard. Preserve every
// starting position, trait, private draw and the other 25 assignments.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {isMainThread,parentPort,workerData} from 'node:worker_threads';
import {personas,letters} from '../src/persona.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from './hunt-yard.mjs';
import {patterns} from './yard-input.mjs';
import {batch} from './pack-search.mjs';
import {differences,mean,rounded} from './matched.mjs';

const load=async file=>JSON.parse(await readFile(file,'utf8'));
const obj=(keys,f)=>Object.fromEntries(keys.map((k,i)=>[k,f(k,i)]));
const firstTicks=200;
const keys=[...letters];
const fields=['pace','advance','turn','call','pressure','falls','hit','hp','bites','grips','first','pack'];
const pairs=keys.flatMap((a,i)=>keys.slice(i+1).map(b=>[a,b]));

export function schedule(smoke=false){
  // Sixteen different starts per body. Balance every combination of
  // Mixed or Wild, defender, placement and choice of player controller.
  return Array.from({length:smoke?4:26*16},(_,k)=>{
    const i=k%26,c=(Math.floor(k/26)+5*i)%16;
    return {i,seed:(smoke?327104081:327218573)+37*k,
      guard:!!(c&1),scatter:!!(c&2),mode:c&4?'wild':'hunt',
      pattern:c&8?patterns[(3*i+(c&7))%patterns.length]:null,
      seconds:smoke?3:16};
  });
}

export function tally(events,i){
  let mask=0,hp=0,pack=0,grips=0,bites=0,opener=-1;
  for(const e of events){
    if(e.i===i&&e.kind==='grip')grips++;
    if(!e.damage)continue;
    if(opener<0)opener=e.i;
    const damage=Math.min(100-pack,e.damage);
    if(e.i===i){
      hp+=damage;
      if(e.kind==='mouth')bites++;
    }else mask|=1<<e.i;
    pack+=damage;
    if(pack===100)break;
  }
  return {hit:+!!hp,hp,bites,grips,first:+(opener===i),pack,opener,mask};
}

if(workerData?.type==='one-edit'){
  const asset=f=>load(new URL('../public/hunt-'+f+'.json',import.meta.url));
  const policy=liveHunt({mix:'mixed',shuffle:0,quiet:false},await asset('rush'),await asset('dash'),'cast');
  const lab=await laboratory({...policy,all:true,clearScatter:true});
  const settings=new Map();
  function trial(t){
    const {i}=t,key=t.mode+'/'+t.guard;
    let opts=settings.get(key),initial,traits,base,body,original;
    function play(lineup){
      if(opts)opts.lineup=lineup;
      let x,y,px,py,pace=0,advance=0,turn=0,call=0;
      const beforeTick=h=>{
        if(!opts)settings.set(key,opts=h.hunt.config);
        assert.equal(opts,h.hunt.config);assert.equal(opts.lineup,lineup);
        assert.equal(opts.shuffle,0);assert.equal(h.actors.length,26);
        const values=h.traits.map(p=>({...p.values}));
        traits??=values;
        assert.deepEqual(values,traits);
        ({x,y}=h.actors[i]);px=h.player.x;py=h.player.y;
      };
      const afterTick=(h,k)=>{
        if(k>=firstTicks)return;
        const a=h.actors[i],dx=a.x-x,dy=a.y-y;
        // Displacement of this pursuer along its previous line of sight.
        // The player's own movement cannot count as the zombie's speed.
        pace+=Math.hypot(dx,dy);
        advance+=(dx*(px-x)+dy*(py-y))/Math.max(1e-6,Math.hypot(px-x,py-y));
        turn+=Math.abs(h.hunt.angle[i]);call+=+(h.hunt.call[i]>.55);
        x=a.x;y=a.y;px=h.player.x;py=h.player.y;
      };
      const run=lab.run({...t,trace:true,beforeTick,afterTick}),r=run.row;
      initial??=run.initial;assert.deepEqual(run.initial,initial);
      const order=r.identities.map(k=>letters[k]).join('');
      if(lineup)assert.equal(order,lineup);
      base??=order;body??=r.bodies[i].id;
      assert.equal(r.bodies[i].id,body);
      assert.equal(order.slice(0,i)+order.slice(i+1),base.slice(0,i)+base.slice(i+1));
      const n=Math.min(firstTicks,50*t.seconds);
      const data={pace:pace*50/n,advance:advance*50/n,turn:turn/n,call:call/n,
        pressure:r.bodies[i].pressure/50,falls:r.bodies[i].falls,...tally(r.events,i)};
      assert.equal(data.pack,Math.min(100,r.damage));
      return {run,data};
    }
    original=play(undefined);
    const outcomes=obj(keys,k=>k===base[i]?original.data:play(base.slice(0,i)+k+base.slice(i+1)).data);
    if(t.seed===workerData.options.first){
      const copy=play(base);
      assert.deepEqual(copy.run.row,original.run.row);assert.deepEqual(copy.run.pose,original.run.pose);
      assert.deepEqual(copy.data,original.data);
    }
    return {...t,body,base,outcomes};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(trial));
  });
}

export function contrast(row){
  const x=keys.map(k=>row.outcomes[k]);
  const changes=fn=>+(new Set(x.map(fn)).size>1);
  const onPair=fn=>mean(pairs.map(([a,b])=>+fn(row.outcomes[a],row.outcomes[b])));
  return {
    self:changes(t=>t.hit),team:changes(t=>t.mask),damage:changes(t=>t.pack),
    pairSelf:onPair((a,b)=>a.hit!==b.hit),pairTeam:onPair((a,b)=>a.mask!==b.mask),
    pairDamage:onPair((a,b)=>a.pack!==b.pack),gap:onPair((a,b)=>Math.abs(a.pack-b.pack))
  };
}
function summarize(rows){
  const roles=obj(personas,(_,i)=>obj(fields,k=>mean(rows.map(t=>t.outcomes[letters[i]][k]))));
  const changes=rows.map(contrast),n=rows.length;
  const switches=differences(changes,obj(Object.keys(changes[0]),k=>r=>r[k]));
  const comparisons=obj(personas,(_,i)=>differences(rows,obj(fields,k=>r=>{
    const s=keys.map(letter=>r.outcomes[letter][k]);
    return s[i]-mean(s.filter((_,j)=>j!==i));
  })));
  return {n,roles,switches,comparisons};
}
export function report(rows,smoke=false){
  const tasks=schedule(smoke);
  assert.equal(rows.length,tasks.length);
  const owners=new Map();
  for(const [j,t] of rows.entries()){
    const {base,outcomes,body,...spec}=t;
    assert.deepEqual(spec,tasks[j]);
    assert.match(base,/^[afbc]{26}$/);assert.ok(body);
    owners.set(t.i,owners.get(t.i)??body);assert.equal(body,owners.get(t.i));
    assert.deepEqual(Object.keys(outcomes),keys);
    for(const r of Object.values(outcomes)){
      assert.ok(fields.every(k=>Number.isFinite(r[k])));
      assert.ok(r.hit===+!!r.hp&&r.hp>=0&&r.hp<=r.pack&&r.pack<=100);
      assert.ok(Number.isInteger(r.mask)&&r.mask>=0&&r.mask<2**26&&!(r.mask&(1<<t.i)));
      assert.ok(r.first===+(r.opener===t.i)&&r.first<=r.hit);
      assert.equal(!!r.pack,r.opener>=0);
      if(r.opener>=0&&!r.first)assert.ok(r.mask&(1<<r.opener));
      assert.ok(Math.abs(r.advance)<=r.pace+1e-6&&r.call>=0&&r.call<=1);
    }
  }
  assert.equal(new Set(owners.values()).size,smoke?4:26);
  return {all:summarize(rows),pilot:summarize(rows.filter(t=>!t.pattern)),
    commands:summarize(rows.filter(t=>t.pattern))};
}

if(isMainThread&&import.meta.main){
  const [dir='results/one-edit',out=join(dir,'report.json')]=process.argv.slice(2);
  const smoke=!!process.env.SMOKE,tasks=schedule(smoke);
  const setup={smoke,tasks};
  await mkdir(dir,{recursive:true});
  const file=join(dir,'setup.json');
  if(process.env.RESUME||process.env.READ_ONLY)assert.deepEqual(await load(file),setup);
  else await writeFile(file,JSON.stringify(setup)+'\n',{flag:'wx'});
  const rows=[],pool=process.env.READ_ONLY?null:
    batch(import.meta.url,'one-edit',+(process.env.JOBS||4),{first:tasks[0].seed});
  try{
    for(let i=0;i<tasks.length;i+=16){
      const path=join(dir,i+'.json'),jobs=tasks.slice(i,i+16);
      let data;
      if(process.env.RESUME||!pool)try{data=await load(path)}catch(e){if(!pool||e.code!=='ENOENT')throw e}
      if(!data){
        data=await pool.run(jobs);
        await writeFile(path+'.tmp',JSON.stringify(data,rounded)+'\n');await rename(path+'.tmp',path);
        data=await load(path);
      }
      assert.equal(data.length,jobs.length);
      rows.push(...data);
      console.log('Single edit',rows.length,'/',tasks.length,'starts');
    }
  }finally{await pool?.close()}
  const result=report(rows,smoke);
  await writeFile(out+'.tmp',JSON.stringify({smoke,...result,rows},rounded)+'\n');await rename(out+'.tmp',out);
  console.log('Roles',JSON.stringify(result.all.roles,rounded));
}
