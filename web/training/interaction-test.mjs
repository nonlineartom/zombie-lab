import {pool} from './interaction-rollout.mjs';
import {interactionWeights} from '../src/interaction.ts';
import {readFile} from 'node:fs/promises';
const [count='8',src='',defense='']=process.argv.slice(2);
const weights=src?src==='-'?[]:JSON.parse(await readFile(src,'utf8')).weights:interactionWeights;
const p=pool(Number(process.env.JOBS??3));
const which=process.env.WHO?process.env.WHO.split(',').map(Number):Array.from({length:11},(_,i)=>i);
const tasks=which.flatMap(who=>Array.from({length:Number(count)},(_,k)=>({
  who,seed:Number(process.env.SEED||900000)+k*51+who,weights,
  seconds:Number(process.env.LENGTH??3.6),trace:!!process.env.TRACE,
  stationary:!!process.env.STILL,close:!!process.env.CLOSE,far:!!process.env.FAR,defense
})));
const lines=await p.run(tasks);
for(const r of lines)console.log(JSON.stringify(r,(k,x)=>typeof x==='number'?+x.toFixed(5):x));
await p.close();
