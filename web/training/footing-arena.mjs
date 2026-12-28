// Refine feedback against the original pursuit and escape agents. Remove some
// distant actors for a cheaper first stage with GROUP. No scripted trajectories.
import {fork} from 'node:child_process';
import {readFile,writeFile,mkdir,appendFile} from 'node:fs/promises';
import {random} from './footing-sim.mjs';
import {footingSize} from '../src/footing.ts';
const [name,...sources]=process.argv.slice(2);
const out=new URL('../../evidence/footing/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const {JOBS=3,SEED=712677,GENS=12,REPS=4,POP=10,SCALE=.06,GROUP='',DURATION=7,TRIALS=18}=process.env;
const rng=random(+SEED),normal=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng());
const avg=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
const candidates=await Promise.all(sources.map(async file=>{
  const w=JSON.parse(await readFile(file,'utf8')).weights;
  if(!w.length)throw Error('Empty source '+file);
  if(w.length===footingSize)return w;
  const n=w.length/5;
  return Array.from({length:5},(_,i)=>[...w.slice(n*i,n*(i+1)),...Array(footingSize/5-n).fill(0)]).flat();
}));
let center=candidates[0];
const workers=Array.from({length:+JOBS},()=>fork(new URL('footing-yard.mjs',import.meta.url),[],{serialization:'advanced'}));
await Promise.all(workers.map(w=>new Promise((done,reject)=>{w.once('error',reject);w.once('message',done)})));
const score=r=>{
  const cost=.32*Math.max(0,r.mean-4.7)+.048*Math.max(0,avg(r.peaks)-20)+.008*Math.max(0,Math.max(...r.peaks)-35);
  const completed=r.climbs.reduce((sum,c)=>sum+2+3*Math.min(1,c.stable)+Math.min(.65,c.coast)*6+
    (c.stable>=.6&&c.coast>=.19?6:0),0);
  return completed+1.3*r.progress-.23*r.falls-3*(1-r.upright)+.12*r.reached+.02*r.travel-cost;
};
async function evaluate(pop,seeds){
  const trials=pop.flatMap(weights=>seeds.map(seed=>({weights,seed,seconds:+DURATION,score:true})));
  let next=0;
  const result=[];
  await Promise.all(workers.map(async w=>{
    while(next<trials.length){
      const i=next++;
      result[i]=await new Promise((resolve,reject)=>{
        const fail=()=>reject(Error('solver process exited'));
        w.once('exit',fail);w.once('message',r=>{w.off('exit',fail);resolve(r)});
        w.send(trials[i]);
      });
    }
  }));
  return pop.map((weights,k)=>{
    const rows=result.slice(k*seeds.length,(k+1)*seeds.length),events=rows.flatMap(r=>r.climbs.map(c=>({...c,seed:r.seed})));
    return {k,weights,score:avg(rows.map(score)),passes:events.length,saved:events.filter(c=>c.stable>=.6&&c.coast>=.19).length,events,
      progress:avg(rows.map(r=>r.progress)),falls:avg(rows.map(r=>r.falls)),power:avg(rows.map(r=>r.mean)),upright:avg(rows.map(r=>r.upright))};
  }).sort((a,b)=>b.score-a.score);
}
const compact=(k,x)=>typeof x==='number'?+x.toFixed(3):k==='weights'||k==='center'?undefined:x;
const scenes=n=>Array.from({length:+n},()=>Math.floor(1e6*rng())+22001);
await writeFile(new URL('start.json',out),JSON.stringify({JOBS,SEED,GENS,REPS,POP,SCALE,GROUP,DURATION,TRIALS,sources,center}));
try{
  for(let g=0;g<+GENS;g++){
    const sigma=SCALE*(1-.72*g/GENS),pop=[center];
    while(pop.length<+POP){
      const noise=center.map(()=>normal()*sigma);
      pop.push(center.map((x,j)=>x+noise[j]));
      if(pop.length<+POP)pop.push(center.map((x,j)=>x-noise[j]));
    }
    const seeds=scenes(REPS),rows=await evaluate(pop,seeds);
    const k=Math.min(3,+POP);
    center=center.map((x,i)=>x*.29+.71*rows.slice(0,k).reduce((s,v,j)=>s+(k-j)*v.weights[i],0)*2/(k*(k+1)));
    if(g%4===3||g===GENS-1)candidates.push(center);
    const info={g,seeds,center,best:rows[0],start:rows.find(r=>r.k===0)};
    for(const row of rows.filter(r=>r.passes))await appendFile(new URL('passages.jsonl',out),JSON.stringify({g,...row})+'\n');
    console.log(JSON.stringify(info,compact));
    await appendFile(new URL('log.jsonl',out),JSON.stringify(info)+'\n');
    await writeFile(new URL('latest.json',out),JSON.stringify({g,weights:center}));
  }
  const seeds=scenes(TRIALS),ranking=await evaluate([[],...candidates],seeds);
  console.log(JSON.stringify({seeds,ranking},compact));
  await writeFile(new URL('selection.json',out),JSON.stringify({seeds,ranking}));
  await writeFile(new URL('selected.json',out),JSON.stringify(ranking[0]));
}finally{
  await Promise.all(workers.map(w=>new Promise(resolve=>{w.once('exit',resolve);w.send(null)})));
}
