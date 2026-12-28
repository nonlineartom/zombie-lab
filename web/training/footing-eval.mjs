import {pool} from './footing-sim.mjs';
import {readFile} from 'node:fs/promises';
import {footingWeights} from '../src/footing.ts';
const [input,seed='1',count='12']=process.argv.slice(2);
const weights=input==='-'?[]:input==='live'?footingWeights:JSON.parse(await readFile(input,'utf8')).weights;
const h=pool(Number(process.env.JOBS||3));
const ids=process.env.IDS?process.env.IDS.split(',').map(Number):[0,1,2,3,5,6,7,8,9,10];
const tests=Array.from({length:+count},(_,i)=>ids.map(who=>({who,seed:Number(seed)+i,weights,real:!!process.env.REAL,seconds:+(process.env.DURATION||3.5)}))).flat();
try{
  const rows=await h.run(tests);
  for(const r of rows)console.log(JSON.stringify(r,(k,x)=>typeof x==='number'?+x.toFixed(4):x));
}finally{await h.close()}
