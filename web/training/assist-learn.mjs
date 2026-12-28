// Common random numbers within each cohort. Shared, bilateral motor feedback
// is optimized over independent randomized groups, with novelty bonuses for
// new positions bearing verified lower-body weight.
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {pool,rng} from './assist-lab.mjs';
import {footingWeights} from '../src/footing.ts';
const [name,source='foot']=process.argv.slice(2);
const out='../evidence/assists/'+name,env=process.env;
await mkdir(out,{recursive:true});
const seed=+(env.SEED??49691),r=rng(seed),n=+(env.POP??17),gens=+(env.GENS??65),reps=+(env.REPS??8),seconds=+(env.DURATION??3.2);
const wide=+(env.WIDE??.23),stage=env.STAGE??'line',base=env.BASE??'launch',cast=env.CAST?.split(',').map(Number)??[8,4];
const scale=+(env.SCALE??.28),carry=+(env.CARRY??.56);
const third=+(env.THREE??0),rear=env.REAR?.split(',').map(Number)??[6,1,5,9],joint=!!env.JOINT;
const bell=()=>Math.sqrt(-2*Math.log(1-r()))*Math.sin(2*Math.PI*r());
const save=(f,x)=>writeFile(out+'/'+f+'.json',JSON.stringify(x));
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const sq=x=>x*x;
let center=source==='foot'?footingWeights.slice():JSON.parse(await readFile(source,'utf8')).weights;
const init=center.slice(),archive=new Map(),p=pool(),cap=x=>Math.min(1,Math.max(0,x));
const bins=t=>t.lifted? [t.top.i,t.top.on,Math.floor(t.feet*10),Math.floor(t.bestPeriod*5),Math.floor(t.support.gap*4)].join('/'):null;
function value(t){
  const fresh=t.lifted?.55/Math.sqrt(1+(archive.get(bins(t))?.visits??0)):0;
  const caught=t.assisted?22:t.launch?15:0;
  const pressure=.26*cap(t.pressure/.16)+.90*t.quality+1.15*cap(t.aggregate/.32);
  const height=3.8*t.maxProgress+1.6*cap(t.lifted/.21)+.55*Number(!!t.viable);
  const sustained=1.6*cap(t.bestPeriod/.58)+.55*cap(t.bearing);
  const proximity=t.lifted?cap(1.8-t.support.gap)*1.15:0;
  const cost=.8*(1-t.up)+1.75*(1-t.standing)+.05*Math.max(0,t.energy-6)+.01*Math.max(0,t.peak-33);
  if(joint){
    const seconds=cap(t.bestPeriod/.4);
    // Saturate duration so one balanced perch cannot outweigh several
    // independent successes in the same randomized population.
    return caught+pressure*.42+height*.77+1.75*Number(!!t.viable)+1.9*seconds+
      proximity*.85+fresh*.55-cost-.05*Math.max(0,t.peak-22);
  }
  return caught+height+pressure+sustained+proximity+fresh-cost;
}
let best=-100,high=0,closest=20,long=0;
try{
 await save('init',{seed,n,gens,reps,seconds,wide,stage,base,cast,scale,carry,init,third,rear,joint});
 for(let g=1;g<=gens;g++){
  const scenes=Array.from({length:reps},(_,j)=>{
    if(third&&r()<third)return {ids:[...cast,rear[Math.floor(r()*rear.length)]],base,stage:'three',seconds,seed:Math.floor(1e8*r())};
    return {ids:cast,base,stage:r()<wide?'wide':stage,seconds,seed:Math.floor(1e8*r())};
  });
  const bank=[...archive.values()].sort((a,b)=>b.score-a.score).slice(0,10);
  const genomes=[center];
  const sigma=scale*(.22+.78*((gens-g)/gens)**.85);
  while(genomes.length<n){
    const parent=bank.length&&r()<.17?bank[Math.floor(bank.length*r())].weights:center;
    const step=sigma*(.45+1.5*r()),prob=.32+.68*r(),focus=r()<.38?Math.floor(r()*5):-1;
    const mask=joint?r():0;
    const noise=parent.map((_,j)=>{
      if(joint&&(j>=120&&mask<.66||j<120&&mask>.90))return 0;
      if(joint&&j>=120)return r()<prob?bell()*step*.64:0;
      return r()<prob&&(focus<0||Math.floor(j/24)===focus)?bell()*step:0;
    });
    genomes.push(parent.map((x,j)=>x+noise[j]));
    if(genomes.length<n)genomes.push(parent.map((x,j)=>x-noise[j]));
  }
  const runs=await p.run(genomes.flatMap(weights=>scenes.map(s=>({...s,weights}))));
  const ranked=genomes.map((weights,k)=>{
    const tally=runs.slice(k*reps,(k+1)*reps);
    const score=avg(tally.map(value))-.13*avg(weights.map((x,j)=>sq(x-init[j])));
    return {score,weights,rows:tally};
  });
  const baseline=ranked[0].score;
  ranked.sort((a,b)=>b.score-a.score);
  for(const {weights,score,rows} of ranked)for(const run of rows)if(run.lifted){
    const key=bins(run),old=archive.get(key),entry={g,weights,score,run,visits:1+(old?.visits??0)};
    if(!old||old.score<score)archive.set(key,entry);else old.visits++;
    if(run.lifted>high){high=run.lifted;await save('high',entry)}
    if(run.bestPeriod>long){long=run.bestPeriod;await save('long',entry)}
    if(run.support.gap<closest){closest=run.support.gap;await save('near',entry)}
    if(run.reached)await appendFile(out+'/strikes.jsonl',JSON.stringify(entry)+'\n');
  }
  if(ranked[0].score>best){best=ranked[0].score;await save('best',{g,...ranked[0]})}
  const q=Math.ceil(n*.21),elite=ranked.slice(0,q);
  center=center.map((x,j)=>carry*x+(1-carry)*elite.reduce((s,a,k)=>s+a.weights[j]*(q-k),0)*2/(q*(q+1)));
  await save('center',{g,weights:center});
  if(g%5===0)await save('step-'+g,{g,weights:center});
  const line={g,baseline,best:ranked[0].score,rate:avg(runs.map(x=>+!!x.lifted)),strict:avg(runs.map(x=>+!!x.viable)),standing:avg(runs.map(x=>x.standing)),max:Math.max(...runs.map(x=>x.lifted)),high,long,closest,bins:archive.size};
  console.log(JSON.stringify(line,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
  await appendFile(out+'/records.jsonl',JSON.stringify({g,scenes,weights:ranked[0].weights,score:ranked[0].score,summary:line})+'\n');
 }
}finally{await p.close()}
