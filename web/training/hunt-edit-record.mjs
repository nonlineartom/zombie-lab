// Select illustrative cases after scoring the entire single-edit study.
// Re-run each of four roles with BOTH defence settings. The original
// guard-on results are also an independent check of these recordings.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {workerData,parentPort,isMainThread} from 'node:worker_threads';
import {letters} from '../src/persona.ts';
import {nameOf} from '../src/roster.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {batch} from './pack-search.mjs';
import {laboratory} from './hunt-yard.mjs';
import {tally,report} from './hunt-edit.mjs';
import {rounded} from './matched.mjs';

const modes=[...letters];
const pairs=modes.flatMap((a,i)=>modes.slice(i+1).map(b=>[a,b]));
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const cm=x=>Math.round(x*100);
const bits=x=>x.toString(2).replaceAll('0','').length;

// Prefer an attacker changing from a hit to a miss, then more changes
// among the other 25 attackers, then a bigger change in damage. Never
// use these examples for estimates of how frequently each thing happens.
export function selectScenes(rows){
  const groups=Map.groupBy(rows.filter(t=>t.guard),t=>t.i);
  const scenes=[];
  for(const trials of groups.values()){
    const options=trials.flatMap(t=>pairs.map(focus=>{
      const [x,y]=focus.map(key=>t.outcomes[key]);
      return {t,focus,self:+(x.hit!==y.hit),peers:bits(x.mask^y.mask),
        damage:Math.abs(x.hp-y.hp),gap:Math.abs(x.pack-y.pack)};
    }));
    options.sort((a,b)=>b.self-a.self||b.peers-a.peers||b.damage-a.damage||
      b.gap-a.gap||a.t.seed-b.t.seed);
    const {t,focus}=options[0];scenes.push({...t,focus});
  }
  return scenes.sort((a,b)=>a.i-b.i);
}

if(workerData?.type==='edit-record'){
  const asset=file=>load(new URL('../public/hunt-'+file+'.json',import.meta.url));
  const policy=liveHunt({mix:'mixed',shuffle:0,quiet:false},await asset('rush'),await asset('dash'),'cast');
  const lab=await laboratory({...policy,all:true,clearScatter:true});
  const settings=new Map();
  function record(t){
    const {i,seconds,base,mode,seed,scatter,pattern,focus}=t;
    const routes={};
    let pose,names,start,traits;
    for(const guard of [true,false]){
      const which=mode+'/'+guard,table=routes[+guard]={};
      for(const k of [base[i],...modes.filter(x=>x!==base[i])]){
        const order=base.slice(0,i)+k+base.slice(i+1);
        const config=settings.get(which);
        if(config)config.lineup=order===base?undefined:order;
        const beforeTick=h=>{
          const opts=h.hunt.config;
          assert.equal(opts.lineup??base,order);assert.equal(opts.shuffle,0);
          settings.set(which,opts);
          const values=h.traits.map(p=>({...p.values}));
          traits??=values;assert.deepEqual(values,traits);
        };
        const {row:r,initial,startXY}=lab.run({...t,guard,trace:true,beforeTick});
        assert.equal(r.identities.map(j=>letters[j]).join(''),order);
        assert.equal(r.bodies[i].id,t.body);
        const ids=r.bodies.map(b=>nameOf(b.id));
        names??=ids;pose??=initial;start??=startXY.map(cm);
        assert.deepEqual(ids,names);assert.deepEqual(initial,pose);assert.deepEqual(startXY.map(cm),start);
        if(guard){
          const outcome=t.outcomes[k];
          const scores={...tally(r.events,i),falls:r.bodies[i].falls,pressure:r.bodies[i].pressure/50};
          for(const [key,v] of Object.entries(scores))assert.equal(v,outcome[key],seed+' '+k+' '+key);
        }
        assert.equal(r.route.length,seconds*5);
        const xy=r.route.flat().map(cm);
        assert.ok(xy.length===seconds*5*54&&xy.every(Number.isFinite));
        table[k]={roles:r.identities,xy,events:r.events.map(e=>[
          Math.round(e.t*1000),e.i,e.kind,e.damage,cm(e.x),cm(e.y)])};
      }
    }
    return {seed,seconds,scatter,pattern,mode,who:i,base,focus,start,names,routes};
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(record));
  });
}

export function verifyScenes(scenes,selected){
  assert.equal(scenes.n,26);assert.ok(scenes.single);assert.deepEqual(scenes.modes,modes);
  assert.equal(scenes.entries.length,selected.length);
  for(const [index,scene] of scenes.entries.entries()){
    const t=selected[index];
    const {who,base,seconds,start}=scene;
    assert.equal(who,t.i);assert.equal(base,t.base);assert.equal(scene.names[who],nameOf(t.body));
    assert.equal(scene.names.length,26);assert.equal(start.length,54);
    assert.deepEqual(scene.focus,t.focus);
    for(const k of ['seed','seconds','scatter','pattern','mode'])assert.equal(scene[k],t[k]);
    for(const guard of [0,1])for(const code of modes){
      const data=scene.routes[guard][code];
      assert.equal(data.roles.map(j=>letters[j]).join(''),base.slice(0,who)+code+base.slice(who+1));
      assert.equal(data.xy.length,seconds*5*start.length);assert.ok(data.xy.every(Number.isFinite));
      const events=data.events.map(([ms,i,kind,damage])=>({ms,i,kind,damage}));
      assert.ok(events.every((e,j)=>e.ms>=0&&e.ms<=seconds*1000&&e.ms%5===0&&
        (!j||events[j-1].ms<=e.ms)&&e.i>=0&&e.i<26&&e.damage>=0));
      if(guard)for(const [k,v] of Object.entries(tally(events,who)))assert.equal(v,t.outcomes[code][k]);
    }
  }
}

if(isMainThread&&import.meta.main){
  const [source='../evidence/hunt/edit.json',dest='results/one-edit-record.json']=process.argv.slice(2);
  const {smoke,rows,...saved}=await load(source);
  if(smoke)assert.ok(process.env.SMOKE);
  else assert.deepEqual(JSON.parse(JSON.stringify(report(rows),rounded)),saved);
  const tasks=selectScenes(rows);
  if(!smoke)assert.equal(tasks.length,26);
  const pool=batch(import.meta.url,'edit-record',Math.min(tasks.length,+(process.env.JOBS||4)));
  const scenes={title:'Edit one role',n:26,single:true,modes,entries:[]};
  try{
    for(let j=0;j<tasks.length;j+=8){
      scenes.entries.push(...await pool.run(tasks.slice(j,j+8)));
      console.log('Reproduced',scenes.entries.length,'of',tasks.length,'single-edit layouts');
    }
  }finally{await pool.close()}
  verifyScenes(scenes,tasks);
  await writeFile(dest+'.tmp',JSON.stringify(scenes)+'\n');await rename(dest+'.tmp',dest);
}
