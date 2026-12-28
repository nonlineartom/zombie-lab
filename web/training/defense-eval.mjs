// Frozen, matched held-outs. To avoid selection bias, validation for model
// selection uses different seeds in defense-search. Raw events for yard replays.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {pool,summarize} from './defense-lab.mjs';
import {random} from './interaction-rollout.mjs';
import {defenseWeights} from '../src/defense.ts';

const [name='eval',scenario='yard',count,seed,model]=process.argv.slice(2);
if(!['solo','yard','advanced','combined','scatter'].includes(scenario))throw Error('Expected solo, yard, advanced, combined or scatter');
const out=new URL('../../evidence/defense/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const weights=model?JSON.parse(await readFile(model,'utf8')).weights:defenseWeights;
const compact=scenario==='combined',yard=scenario!=='solo',advanced=compact||scenario==='advanced',scatter=scenario==='scatter';
const start=Number(seed??(yard?compact?970:advanced?851:scatter?920:800:880000));
const scenes=Array.from({length:Number(count??(yard?32:24*11))},(_,i)=>({
  who:i%11,seed:start+i,seconds:yard?16:3.6,yard,advanced,compact,scatter,trace:yard,
}));
const p=pool(Number(process.env.JOBS||3));
const modes=['none','simple','learned'];
const results={},summary={};
try{
  // Pair all modes on the same initial conditions. Rotate modes between
  // workers to expose accidental state carried over by reset.
  const tasks=scenes.flatMap((s,i)=>modes.map((_,j)=>({...s,mode:modes[(j+i)%3],weights})));
  const rows=await p.run(tasks);
  for(const mode of modes){
    const r=results[mode]=rows.filter(x=>x.mode===mode);
    summary[mode]=summarize(r);
    console.log(mode,summary[mode]);
  }
  const paired={};
  for(const mode of modes.slice(0,2)){
    const pairs=results.learned.map((r,i)=>results[mode][i].damage-r.damage);
    const rnd=random(544),n=pairs.length,B=5000;
    const draws=Array.from({length:B},()=>{
      let sum=0;
      for(let j=0;j<n;j++)sum+=pairs[Math.floor(rnd()*n)];
      return sum/n;
    }).sort((a,b)=>a-b);
    paired[mode]={
      savedPerTrial:pairs.reduce((a,b)=>a+b,0)/n,
      bootstrap95:[draws[Math.floor(.025*B)],draws[Math.floor(.975*B)]],
      better:pairs.filter(x=>x>0).length,tied:pairs.filter(x=>x===0).length,worse:pairs.filter(x=>x<0).length,
    };
  }
  console.log(paired);
  await writeFile(new URL(scenario+'.json',out),JSON.stringify({scenario,start,weights,summary,paired},null,2)+'\n');
  await writeFile(new URL(scenario+'.jsonl',out),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
}finally{await p.close()}
