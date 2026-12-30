// Transfer four-body tactics to the eleven-body yard or the evasive
// player's four-body ambush (ARENA=ambush). Evolve a
// population with different specialties and spend more starts on the
// survivors. The last round is a new yard validation set. A neutral
// policy is present in every round, including in the selection rule.
import {isMainThread,workerData,parentPort} from 'node:worker_threads';
import {mkdir,writeFile,readFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {pincerSize} from '../src/pincer.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {laboratory} from './hunt-yard.mjs';
import {batch} from './pack-search.mjs';
import {random} from './interaction-rollout.mjs';
import {patterns} from './yard-input.mjs';
import {mean,differences,rounded} from './matched.mjs';

const ambush=process.env.ARENA==='ambush';
const zero=Array(pincerSize).fill(0);
const keys=['pincer','threat','nearby','hit','attackers','reached','damage','upright','falls','latches'];
const fields=(x,f)=>Object.fromEntries(x.map(k=>[k,f(k)]));
const sat=v=>Math.min(1,Math.max(0,v));
function metrics(r){
  const far=r.bodies.reduce((s,b)=>s+b.falls-b.fallenNear,0);
  if(ambush){
    // A pursuer who circles too widely can get two-sided pressure
    // without ever catching a player. Preserve real contact and balance.
    const sides=5.1*r.pincer+1.25*r.threat+.42*r.nearby;
    const contact=1.32*r.hit+1.18*sat(r.damage/14)+.95*sat(r.attackers/2)+.3*sat(r.latches);
    const balance=6.7*r.upright-.15*r.falls-.34*far;
    return {...fields(keys,k=>r[k]),far,sides,contact,balance,score:sides+contact+balance};
  }
  const sides=6.4*r.pincer+1.6*r.threat+.57*r.nearby+.28*sat(r.reached/4);
  const contact=.83*r.hit+.79*sat(r.damage/32)+.83*sat(r.attackers/3)+.3*sat(r.latches);
  const balance=5.6*r.upright-.046*r.falls-.079*far;
  const score=sides+contact+balance;
  return {...fields(keys,k=>r[k]),far,sides,contact,balance,score};
}
if(workerData?.type==='pack-scale'){
  const rush=JSON.parse(await readFile(new URL('../public/hunt-rush.json',import.meta.url),'utf8'));
  const base=liveHunt({mix:'mixed',quiet:false,shuffle:0},rush);
  // Training preceded the cross-body posture tests. Keep these fixed.
  const styles=workerData.options.release?base.styles:undefined;
  const lab=await laboratory({...base,styles,pincer:zero,ambush:ambush?'rotate':undefined});
  parentPort.on('message',tasks=>{
    if(!tasks){lab.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>metrics(lab.run(t).row)));
  });
}
function fixtures(n,round,seed,final){
  const rng=random(seed+round*8811);
  return Array.from({length:n},(_,i)=>{
    if(ambush)return {seed:seed+round*100000+i*127,guard:i%2===0,
      scatter:false,seconds:10};
    const pattern=!final&&i%4===3?patterns[(round+(i>>2))%patterns.length]:null;
    return {seed:seed+round*100000+i*127,pattern,
      scatter:!pattern&&rng()<.5,guard:((i+round+(i>>2))&1)===0,
      seconds:final?16:round===0?10:12};
  });
}
export function population(best,parents,round,n){
  const rng=random(930331+round*17001);
  const noise=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng());
  const pool=[{name:'independent',weights:zero},...parents];
  const base=(speed,turn)=>best.weights.map((v,k)=>v*(k<20?speed:k>=60?turn:1));
  if(!round)for(const [a,b] of [[1,1],[.5,.5],[.1,.3],[0,1],[1,0],[0,.3],[.3,0],[-.25,.32]])
    pool.push({name:'gain-'+a+'-'+b,weights:base(a,b)});
  while(pool.length<n){
    const k=pool.length;
    const pick=()=>pool[Math.floor(rng()*(round?parents.length+1:9))];
    const one=pick(),two=pick(),blend=.24+.52*rng(),sigma=(.085+.48*rng())/(1+round*.48);
    const weights=one.weights.map((p,j)=>{
      // Cross whole heads as well as interpolating within a head.
      const value=k%2?(blend*p+(1-blend)*two.weights[j]):
        ((j<20||j>=40&&j<60||j>=72)?p:two.weights[j]);
      const shift=noise()*sigma;
      return Math.max(-3,Math.min(3,value+shift));
    });
    pool.push({name:'r'+round+'-'+k,parents:[one.name,two.name],weights});
  }
  return pool;
}
// Preserve different winners until the final round. Each specialty
// includes the joint score, so ignoring the other objectives still costs.
function keep(rows,n){
  const picked=[];
  const value=(r,j)=>{
    const m=r.summary;
    return m.score+[0,.65*m.sides,.9*m.contact,.55*m.balance][j%4];
  };
  for(let j=0;j<n;j++){
    const top=rows.filter(r=>r.name!=='independent'&&!picked.includes(r))
      .sort((a,b)=>value(b,j)-value(a,j))[0];
    assert.ok(top);picked.push(top);
  }
  return picked.map(({name,weights,parents})=>({name,weights,parents}));
}
if(isMainThread&&import.meta.main){
  const [out,checkpoint,mode]=process.argv.slice(2);
  const resume=mode==='resume',small=!!process.env.SMOKE;
  const load=async p=>JSON.parse(await readFile(p,'utf8'));
  const best=await load(checkpoint);
  assert.equal(best.weights.length,pincerSize);
  await mkdir(out,{recursive:true});
  const save=async (key,obj)=>{
    const p=join(out,key+'.json');
    await writeFile(p+'.tmp',JSON.stringify(obj)+'\n');await rename(p+'.tmp',p);
  };
  const latest=resume?await load(join(out,'latest.json')):null;
  const schedule=small?[[9,3,3],[4,4,0]]:ambush?
    [[84,18,16],[46,36,12],[20,66,8],[10,108,5],[6,204,0]]:
    [[64,12,12],[40,20,10],[20,36,7],[8,72,4],[5,144,0]];
  const seed=small?36290393:ambush?31820511:25401347;
  if(latest){assert.equal(!!latest.ambush,ambush);assert.equal(best.step,latest.start);assert.deepEqual(schedule,latest.schedule)}
  const lab=batch(import.meta.url,'pack-scale',+(process.env.JOBS||5),{});
  let parents=latest?.parents??[];
  const history=latest?.history??[];
  try{
    for(let round=latest?latest.round+1:0;round<schedule.length;round++){
      const [n,repeats,survive]=schedule[round],final=!survive;
      const jobs=fixtures(repeats,round,seed,final);
      const candidates=population(best,parents,round,n);
      assert.equal(candidates.length,n);
      const rows=candidates.map(c=>({...c,runs:[]}));
      for(let k=0;k<repeats;k+=4){
        const chunk=jobs.slice(k,k+4);
        const values=await lab.run(chunk.flatMap(s=>rows.map(r=>({...s,flank:r.weights}))));
        for(const [j,v] of values.entries())rows[j%n].runs.push(v);
        console.log('Round',round,rows[0].runs.length+'/'+repeats,'starts x',n);
      }
      for(const r of rows)r.summary=fields(Object.keys(r.runs[0]),k=>mean(r.runs.map(q=>q[k])));
      const off=rows[0],b=off.summary;
      const eligible=rows.filter(({summary:a})=>a.pincer>=b.pincer&&a.hit>=b.hit-.015&&
        a.damage>=b.damage*.975&&a.upright>=b.upright-.01&&a.attackers>=b.attackers-.03);
      if(ambush)for(let i=eligible.length-1;i>=0;i--){
        if(eligible[i].summary.far>b.far+.084)eligible.splice(i,1);
      }
      const winner=eligible.sort((a,b)=>b.summary.score-a.summary.score)[0];
      parents=survive?keep(rows,survive):[];
      const report={round,starts:jobs,neutral:b,selected:winner.name,
        kept:parents.map(r=>r.name),scores:rows.map(({name,summary,parents})=>({name,parents,...summary}))};
      if(final){
        report.delta=differences(winner.runs.map((a,i)=>({a,b:off.runs[i]})),
          fields(Object.keys(b),k=>r=>r.a[k]-r.b[k]));
        await save('best',{name:winner.name,weights:winner.weights,validation:winner.summary});
      }
      history.push(report);
      console.log('Selection',round,winner.name,JSON.stringify(winner.summary,rounded));
      await save('latest',{ambush,start:best.step,round,schedule,parents,history});
    }
  }finally{await lab.close()}
}
