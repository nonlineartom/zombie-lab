// Cross-entropy optimisation of a tiny reflex policy using paired physics trials.
// No human poses, attack times or velocities. Each candidate sees identical
// seeds, then another group of angles and characters on the next generation.
import {random,pool} from './interaction-rollout.mjs';
import {interactionSize} from '../src/interaction.ts';
import {mkdir,writeFile,appendFile,readFile} from 'node:fs/promises';
const [name='train',base]=process.argv.slice(2);
const out=new URL('../../evidence/interaction/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const seed=Number(process.env.SEED||2605),rnd=random(seed);
const normal=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd());
const pop=Number(process.env.POP||18),gens=Number(process.env.GENS||32),reps=Number(process.env.REPS||11);
const p=pool(Number(process.env.JOBS||4));
const avg=v=>v.reduce((s,f)=>s+f,0)/v.length;
const reward=r=>{
  // Contact must actually carry weight. The extra credit favours shortening
  // the distance to a bite while the grip is loaded, not resting the hands.
  const grab=Math.min(.37,r.maxHold)*3.3+Math.min(1.45,r.gripPull*1.25)+Math.min(1.3,r.claw*10);
  const strike=Math.min(1.5,.09*r.damage)+Math.min(2,1.8*r.mouths)+Math.min(.55,.48*r.hands);
  const close=1.1*Math.min(.75,Math.max(0,.52-r.near));
  const rush=Math.min(1.6,Math.max(0,r.hitSpeed-.50)*.94+Math.max(0,r.maxClosing-.96)*.5);
  const cost=.030*Math.max(0,r.power-20)+Math.max(0,r.meanPower-5)*.095+
    (r.finished?0:1.5)+2.8*(1-r.up);
  return strike+close+grab+rush-cost;
};
let center=base?JSON.parse(await readFile(base,'utf8')).weights:Array(interactionSize).fill(0);
let high=-Infinity;
const parameters={base,seed,pop,gens,reps,weights:center};
await writeFile(new URL('config.json',out),JSON.stringify(parameters));
try{
  for(let gen=0;gen<gens;gen++){
    const scale=Number(process.env.SCALE||1)*(.055+.265*((gens-gen)/gens)**1.12);
    const candidates=[center];
    while(candidates.length<pop){
      const direction=center.map(()=>normal()*scale);
      candidates.push(center.map((x,k)=>x+direction[k]));
      if(candidates.length<pop)candidates.push(center.map((x,k)=>x-direction[k]));
    }
    const scenes=Array.from({length:reps},(_,i)=>({who:(i+gen)%11,seed:Math.floor(rnd()*800000),
      stationary:rnd()<.25,seconds:3.4}));
    const trials=await p.run(candidates.flatMap(weights=>scenes.map(s=>({...s,weights}))));
    const rows=candidates.map((weights,k)=>{
      const rr=trials.slice(k*reps,(k+1)*reps);
      const score=avg(rr.map(reward))-.11*avg(weights.map(x=>x*x));
      return {weights,score,summary:Object.fromEntries(['power','hands','mouths','damage','maxHold','held','gripPull','claw','hitSpeed','up'].map(key=>[key,avg(rr.map(r=>r[key]))]))};
    });
    const start=rows[0].score;
    rows.sort((a,b)=>b.score-a.score);
    const best=rows[0],winner={gen,...best,scenes};
    if(best.score>high){high=best.score;await writeFile(new URL('best.json',out),JSON.stringify(winner))}
    const n=Math.ceil(pop*.22),elites=rows.slice(0,n);
    center=center.map((x,k)=>.22*x+.78*elites.reduce((v,e,i)=>v+e.weights[k]*(n-i),0)*2/(n*(n+1)));
    await writeFile(new URL('latest.json',out),JSON.stringify({gen,weights:center}));
    await appendFile(new URL('logs.jsonl',out),JSON.stringify({...winner,center})+'\n');
    console.log(JSON.stringify({gen,start,score:best.score,...best.summary},(k,x)=>typeof x==='number'?+x.toFixed(3):x));
  }
}finally{await p.close()}
