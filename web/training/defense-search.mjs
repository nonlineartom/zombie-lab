// Evolutionary policy search. Candidates face the same opponents and inputs
// within each generation. Separate, fixed validation episodes pick checkpoints.
import {mkdir,writeFile,appendFile,readFile} from 'node:fs/promises';
import {pool,summarize} from './defense-lab.mjs';
import {random} from './interaction-rollout.mjs';
import {defenseSize} from '../src/defense.ts';
const [name='first',seed=7287,gens=50,pop=19,effort=0,base]=process.argv.slice(2);
const out=new URL('../../evidence/defense/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const rnd=random(+seed),normal=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd());
const p=pool(Number(process.env.JOBS||3));
const valid=Array.from({length:55},(_,i)=>({seed:210000+i,who:i%11,seconds:3.2}));
let center=Array(defenseSize).fill(0);
if(base){
  // Let a useful push reflex also compete as the starting parry response.
  const {weights:w}=JSON.parse(await readFile(base,'utf8'));
  const push=w.slice(defenseSize/2);
  center=push.concat(push);
}
let best=Infinity,count=0;
const config={seed:+seed,gens:+gens,pop:+pop,effort:+effort,base,initial:center};
await writeFile(new URL('config.json',out),JSON.stringify(config));
await writeFile(new URL('logs.jsonl',out),'');
async function evaluate(candidates,scenes){
  const trials=await p.run(candidates.flatMap(weights=>scenes.map(s=>({...s,weights}))));
  count+=trials.length;
  return candidates.map((weights,k)=>{
    const summary=summarize(trials.slice(k*scenes.length,(k+1)*scenes.length));
    return {weights,score:(summary.cost+effort*summary.e)/scenes.length+.006*weights.reduce((v,x)=>v+x*x,0),summary};
  });
}
const fmt=obj=>JSON.stringify(obj,(k,x)=>typeof x==='number'?+x.toFixed(4):x);
try{
  for(let gen=0;gen<+gens;gen++){
    const scale=.05+.66*(1-gen/gens)**1.35;
    const candidates=[center];
    while(candidates.length<pop){
      const noise=center.map(()=>normal()*scale);
      candidates.push(center.map((x,j)=>x+noise[j]));
      if(candidates.length<pop)candidates.push(center.map((x,j)=>x-noise[j]));
    }
    const scenes=Array.from({length:11},(_,i)=>({who:i,seed:1000+Math.floor(rnd()*180000)}));
    const rows=await evaluate(candidates,scenes);
    const start=rows[0].score;
    rows.sort((a,b)=>a.score-b.score);
    const n=Math.ceil(pop*.20),elites=rows.slice(0,n);
    center=center.map((x,j)=>.16*x+.84*elites.reduce((v,e,i)=>v+e.weights[j]*(n-i),0)*2/(n*(n+1)));
    let validation;
    if(gen%5===0||gen===+gens-1){
      validation=(await evaluate([center,rows[0].weights],valid)).sort((a,b)=>a.score-b.score)[0];
      if(validation.score<best){
        best=validation.score;
        await writeFile(new URL('best.json',out),JSON.stringify({gen,...validation}));
      }
    }
    await appendFile(new URL('logs.jsonl',out),JSON.stringify({gen,start,winner:rows[0],center,validation,count})+'\n');
    console.log(fmt({gen,start,score:rows[0].score,best,count,...(validation?{validation:validation.summary}:{})}));
  }
}finally{await p.close()}
