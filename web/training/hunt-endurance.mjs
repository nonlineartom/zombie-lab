// A minute of continuous pursuit. Every run uses the normal evasive
// player and automatic defence. Stop the combat score at the last HP.
// Keep the simulator running to check for late stalls and instability.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {join} from 'node:path';
import {laboratory} from './hunt-yard.mjs';
import {score} from './hunt-assists.mjs';
import {batch} from './pack-search.mjs';
import {mean,differences,rounded} from './matched.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {HX,HY} from '../src/arena.ts';

const arenas=['ambush','yard','cast'];
const size={ambush:4,yard:11,cast:26};
const settings=arena=>['baseline','hunt',arena==='ambush'?'shuffle':'wild'];
const stats=['first','hit','hp','attackers','multi','chain','triple','out','life','timeToHalf',
  'uptime','falls','travel','nearby','threat','pincer','longestClear','clear10','maxForce','maxHold'];
const slices=['survival','hp','travel','upright','nearby','threat','pincer'];
const obj=(keys,fn)=>Object.fromEntries(keys.map((k,i)=>[k,fn(k,i)]));
const avg=(rows,fields)=>obj(fields,k=>mean(rows.map(r=>r[k])));
const load=async file=>JSON.parse(await readFile(file,'utf8'));
const policy=name=>load(new URL('../public/'+name+'.json',import.meta.url));
const first=187220471,groups=6;

export function survival(events,seconds){
  let damage=0,life=seconds,timeToHalf=seconds;
  const ids=new Set();
  for(const e of events){
    if(!e.damage)continue;
    const t=Math.round(e.t*200)/200;
    assert.ok(t>=0&&t<=seconds);
    ids.add(e.i);damage+=e.damage;
    if(damage>=50)timeToHalf=Math.min(timeToHalf,t);
    if(damage>=100){life=t;break}
  }
  return {out:+(damage>=100),life,timeToHalf,attackers:ids.size};
}

export function monitor(seconds){
  const width=seconds*50/groups;
  assert.ok(Number.isInteger(width));
  let last,clear=0,longest=0,walking=0;
  const bins=Array.from({length:groups},(_,j)=>({seconds:seconds*(j+1)/groups,travel:0,upright:0,
    nearby:0,threat:0,pincer:0,survival:0,hp:0}));
  let measure;
  return {
    beforeTick(h){
      last=[h.player.x,h.player.y];walking=h.actors.filter(a=>!a.crawler).length;
      measure=h.fight.measure;
    },
    afterTick(h,k,count,flanked){
      const a=bins[Math.floor(k/width)],p=h.player;
      assert.ok(Math.abs(p.x)<HX+.5&&Math.abs(p.y)<HY+.5,'Escaped yard');
      let up=0;
      for(const b of h.actors){
        assert.ok(Math.abs(b.x)<HX+.5&&Math.abs(b.y)<HY+.5,'Actor escaped yard');
        up+=+(!b.crawler&&b.up);
      }
      a.upright+=up/(walking*width);
      a.travel+=Math.hypot(p.x-last[0],p.y-last[1]);
      last[0]=p.x;last[1]=p.y;
      a.nearby+=count/width;
      a.threat+=+(count>0)/width;
      a.pincer+=+flanked/width;
      a.hp=Math.min(100,measure.damage);a.survival=+(a.hp<100);
      clear=count?0:clear+1;longest=Math.max(longest,clear);
    },
    result(r){
      const {hit,multi,chain,triple,hp}=score(r);
      assert.equal(bins.at(-1).hp,hp);
      for(const k of ['threat','upright','nearby','pincer'])
        assert.ok(Math.abs(mean(bins.map(a=>a[k]))-r[k])<1e-8);
      assert.ok(Math.abs(bins.reduce((s,b)=>s+b.travel,0)-r.travel)<1e-7);
      return {first:r.firstHit??seconds,hit,hp,multi,chain,triple,...survival(r.events,seconds),
        uptime:r.upright,falls:r.falls,travel:r.travel,nearby:r.nearby,threat:r.threat,pincer:r.pincer,
        longestClear:longest/50,clear10:+(longest>=500),
        maxForce:measure.maxForce,maxHold:measure.maxHold,bins};
    },
  };
}
if(workerData?.type==='endurance'){
  const {arena,seconds}=workerData.options,all=arena==='cast';
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},await policy('hunt-rush'),
    all?await policy('hunt-dash'):undefined,arena);
  const lab=await laboratory({...config,ambush:arena==='ambush'?'rotate':undefined,all,clearScatter:true});
  function play(t){
    const result={...t};
    let initial;
    for(const mode of settings(arena)){
      const {seed,scatter}=t;
      const attempt=()=>{
        const observer=monitor(seconds);
        const run=lab.run({mode,seconds,seed,guard:true,scatter,trace:true,...observer});
        assert.equal(run.row.actors,size[arena]);
        return {stats:observer.result(run.row),pose:run.pose,start:run.initial,events:run.row.events};
      };
      const trial=attempt();
      initial??=trial.start;
      assert.deepEqual(trial.start,initial);
      if(t.replay)assert.deepEqual(attempt(),trial);
      result[mode]=trial.stats;
    }
    return result;
  }
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(play));
  });
}

function report(arena,rows,seconds){
  const modes=settings(arena);
  const summary=obj(modes,m=>{
    const all=rows.map(r=>r[m]);
    const bins=all[0].bins.map(({seconds},j)=>({seconds,...avg(all.map(a=>a.bins[j]),slices)}));
    return {...avg(all,stats),peakForce:Math.max(...all.map(t=>t.maxForce)),
      longestHold:Math.max(...all.map(t=>t.maxHold)),bins};
  });
  const paired=obj(modes.slice(1),m=>differences(rows,obj(stats,k=>r=>r[m][k]-r.baseline[k])));
  return {layouts:rows.length,actors:size[arena],seconds,summary,paired};
}

if(isMainThread&&import.meta.main){
  const [dir='results/endurance',out=join(dir,'summary.json')]=process.argv.slice(2);
  const smoke=!!process.env.SMOKE;
  const n=smoke?3:48,seconds=smoke?3:60,jobs=+(process.env.JOBS||4);
  const cfg={first,smoke,n,seconds,guard:true,arenas};
  await mkdir(dir,{recursive:true});
  const setup=join(dir,'setup.json');
  if(process.env.RESUME)assert.deepEqual(await load(setup),cfg);
  else await writeFile(setup,JSON.stringify(cfg)+'\n',{flag:'wx'});
  const summaries={...cfg};
  for(const [id,arena] of arenas.entries()){
    const lab=batch(import.meta.url,'endurance',Math.min(jobs,n),{arena,seconds});
    const rows=[];
    try{
      for(let offset=0;offset<n;offset+=12){
        const tasks=Array.from({length:Math.min(n-offset,12)},(_,j)=>j+offset).map(i=>({
          seed:first+id*100003+43*i,scatter:arena!=='ambush'&&i%4>=2,replay:i===0}));
        const path=join(dir,arena+'-'+offset+'.json');
        let data;
        if(process.env.RESUME)try{data=await load(path)}catch(e){if(e.code!=='ENOENT')throw e}
        if(!data){
          data=await lab.run(tasks);
          await writeFile(path+'.tmp',JSON.stringify(data)+'\n');await rename(path+'.tmp',path);
        }
        assert.equal(tasks.length,data.length);
        for(const [j,t] of tasks.entries())assert.deepEqual(obj(Object.keys(t),k=>data[j][k]),t);
        rows.push(...data);
        console.log(arena,rows.length,'/',n,'layouts');
      }
    }finally{await lab.close()}
    summaries[arena]=report(arena,rows,seconds);
    for(const [m,r] of Object.entries(summaries[arena].summary))
      console.log(arena,m,'HP loss',r.hp.toFixed(2),'life',r.life.toFixed(2),'threat',r.threat.toFixed(3));
  }
  await writeFile(out+'.tmp',JSON.stringify(summaries,rounded)+'\n');await rename(out+'.tmp',out);
}
