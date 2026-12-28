// Search naturally occurring launch conditions with all eleven live actors.
// The other ten keep their deployed motor policies. No poses are recorded.
// The seed alone determines all positions, attitudes and player placement.
import {parentPort,workerData,Worker} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {resources} from './evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {closeStarts,platformStarts} from '../src/platform.ts';
const root=new URL('../../evidence/reach/',import.meta.url);

const read=async key=>JSON.parse(await readFile(new URL('../public/'+key+'.json',import.meta.url)));
const stream=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const bound=x=>Math.max(0,Math.min(1,x));
export const teen=5;
export async function field({base='brace',height=2.9,dense=true,cast,solo=false},res=resources()){
  const [mj,all]=await res;
  const c=cast?cast.map(i=>all.cast[i]):all.cast,ids=c.map(z=>z.id),i=ids.indexOf('hoodie_teen');
  assert.ok(i>=0&&ids.lastIndexOf('hoodie_teen')===i);
  const pressure=['brace','pressure','walking'].includes(base)?(await read(base==='walking'?'pressure':base)).weights:undefined;
  const weights=['raw','walking'].includes(base)?[]:(await read(base==='lift'?'lift':'platform')).weights;
  const assets={...all,cast:solo?[all.cast[teen]]:c};
  const h=new Horde(mj,assets,0,{h:height,dense,weights},false,0,false,undefined,false,false,{pressure,scheduledTouch:true});
  const {pack,trial}=h,{sims,model:m,data:d}=pack,who=solo?0:i,n=sims.length,s=sims[who];
  const geo=seed=>(dense?closeStarts:platformStarts)(ids,stream(seed));
  const shoulder=['l_','r_'].map(k=>3*mj.mj_name2id(m,1,k+'upper_arm'+s.suffix));
  const toes=['l_','r_'].map(k=>3*mj.mj_name2id(m,1,k+'foot'+s.suffix));
  assert.ok(shoulder.every(j=>j>0)&&toes.every(j=>j>0));
  function reset(seed){
    h.reset(seed);
    const {player,spawns}=geo(seed);
    if(solo){
      pack.reset(player.x,player.y,[spawns[i]],height,true);
      h.traits[who].apply(s);h.sense();
    }
    assert.equal(h.actors[who].x,spawns[i].x);
    assert.equal(h.actors[who].y,spawns[i].y);
    assert.equal(h.player.y,player.y);
    const c=d.contact;
    try{
      for(let j=0;j<d.ncon;j++){
        const r=c.get(j);
        try{
          const a=s.bodyRoot[s.geomBody[r.geom1]],b=s.bodyRoot[s.geomBody[r.geom2]];
          if(a!==b&&a&&b&&r.dist<-.00001)throw Error('Overlapping spawn '+seed+' '+r.dist);
        }finally{r.delete()}
      }
    }finally{c.delete()}
  }
  function probes(){
    const a=h.actors[who],p=d.xpos,q=d.qpos,x=a.x,y=a.y,z=q[s.rootQ+2]-s.restPelvis;
    const dist=Math.hypot(x-h.player.x,y-h.player.y),u=s.pelvisR()[8],t=h.time;
    const bottom=p[3*s.playerBody+2]+.15;
    let reach=9,rise=0;
    for(const j of shoulder){
      const gap=Math.hypot(Math.max(0,Math.hypot(p[j]-h.player.x,p[j+1]-h.player.y)-.22),Math.max(0,bottom-p[j+2]));
      if(gap<reach){rise=p[j+2];reach=gap}
    }
    let bw=0,on=-1,core=0,link=0,high=0;
    for(let j=0;j<n;j++)if(j!==who){
      const idx=who*n+j,load=trial.core[idx];
      if(load>0){
        core+=load;
        if(load>bw){bw=load;on=j;high=trial.heights[idx];link=trial.history.reduce((v,row)=>v+row[idx],0)*.02}
      }
    }
    const scale=bound((u-.1)*1.9)*bound((z+.28)*4);
    const merit=scale*(3*bound((2.4-reach)*.5)+2.1*bound(z+.20)+1.2*bound(.96-dist*.45)+
      .64*bound(core*2)+.72*bound(link*10)+.62*bound(high*2));
    return {t,x,y,z,u,dist,reach,rise,bw,core,on,high,link,merit,up:a.up,feet:Math.min(...toes.map(j=>p[j+2]))};
  }
  function run(seed,seconds,trace=false){
    reset(seed);
    const start=geo(seed);
    let peak=-1,high=0,power=0,close=null,best=null,first=null,strict=0,any=0;
    for(let k=0;k<Math.round(seconds*50);k++){
      h.tick();
      const a=probes();power=Math.max(power,s.effort().power);peak=Math.max(peak,a.z);
      if(a.up&&a.core>.1){
        any+=.02;
        if(a.link>=.034&&a.z>.085){strict+=.02;high=Math.max(high,a.z);first??=a.t}
        if(!best||a.merit>best.merit)best=a;
        if(!close||a.reach<close.reach)close=a;
      }
      if(trace&&k%5===4)console.log(JSON.stringify(a));
      if(s.out>0&&h.time>2&&!trace)break;
    }
    assert.ok(sims.every(j=>j.warningCount()===0)&&d.qpos.every(Number.isFinite));
    return {seed,who,front:start.spawns[i].x,peak,power,strict,any,high,first,close,best,hit:trial.strike};
  }
  return {h,geo,reset,run,probes,who,s,trial};
}

if(workerData?.mission==='teen-field'){
  const res=resources(),pool=new Map();
  parentPort.on('message',async task=>{
    try{
      const {cfg,seed}=task;
      if(!pool.has(cfg.base))pool.set(cfg.base,await field(cfg,res));
      const lab=pool.get(cfg.base);
      const row=lab.run(seed,cfg.seconds);
      parentPort.postMessage({row:{base:cfg.base,...row}});
    }catch(e){parentPort.postMessage({err:e.stack})}
  });
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,arg='{}']=process.argv.slice(2),opts=JSON.parse(arg);
  const {seed=92388,threads=5,bases=['walking','brace','lift','raw'],height=2.9,seconds=4.6,
    dense=true,samples=72,focus='near',list,cast}=opts;
  assert.ok(threads>=1&&threads<=10&&height>=2&&seconds>=1);
  const [,assets]=await resources(),ids=(cast?cast.map(i=>assets.cast[i]):assets.cast).map(z=>z.id);
  const idx=ids.indexOf('hoodie_teen');
  const accept=(v)=>{
    if(!focus)return true;
    const {spawns,player}=(dense?closeStarts:platformStarts)(ids,stream(v));
    const a=spawns[idx],b=spawns[ids.indexOf('legless')];
    if(Math.abs(a.y-player.y)>(dense?.35:1.08)||a.x< -3.1)return false;
    const ahead=spawns.filter(c=>c.x>a.x&&Math.abs(c.y-a.y)<.85);
    if(focus==='near')return ahead.length>0&&ahead.length<=2;
    if(focus==='front')return ahead.length===0;
    if(focus==='low')return b&&ahead.length&&b.x>a.x&&Math.abs(b.y-a.y)<.45;
    if(focus==='behind')return ahead.length===2;
    throw Error('Unknown focus');
  };
  const seeds=list||[];
  if(!list)for(let i=0;seeds.length<samples;i++){
    assert.ok(i<samples*20000);
    if(accept(i+seed))seeds.push(i+seed);
  }
  const rows=[],cases=seeds.flatMap(seed=>bases.map(base=>({seed,cfg:{base,height,dense,cast,seconds}})));
  let pos=0;
  const workers=Array.from({length:threads},()=>new Worker(new URL(import.meta.url),{workerData:{mission:'teen-field'}}));
  const start=Date.now();
  const next=async worker=>{
    while(pos<cases.length){
      const task=cases[pos++];
      const {err,row}=await new Promise((resolve,reject)=>{
        const fail=e=>{worker.off('message',receive);reject(e)};
        const receive=r=>{worker.off('error',fail);resolve(r)};
        worker.once('error',fail);worker.once('message',receive);
        worker.postMessage(task);
      });
      if(err)throw Error(err);
      rows.push(row);
      if(row.high>.085)console.log(row.base,row.seed,'height',row.high.toFixed(3),'s',row.strict.toFixed(2),'shoulder gap',row.close.reach.toFixed(3),'on',row.best.on);
      if(rows.length%40===0)console.log(rows.length,'/',cases.length,((Date.now()-start)/1000).toFixed(1),'s');
    }
  };
  try{
    await Promise.all(workers.map(next));
    const ranking=(a,b)=>(b.best?.merit??-1)-(a.best?.merit??-1)||a.seed-b.seed||a.base.localeCompare(b.base);
    await writeFile(new URL(name+'.json',root),JSON.stringify({opts,seeds,rows:rows.sort(ranking)}));
    for(const key of bases){
      const q=rows.filter(x=>x.base===key),r=q.filter(x=>x.best);
      console.log(key,q.length,r.length,r.filter(x=>x.strict>0).length,Math.max(...q.map(x=>x.peak)),r[0]?.seed);
    }
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
