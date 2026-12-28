import {readFile} from 'node:fs/promises';
import {pool,rng} from './assist-lab.mjs';
import {footingWeights} from '../src/footing.ts';
const [stage='line',cast='8,4',base='raw',source='foot',count='200',seconds='3',start='2']=process.argv.slice(2);
const p=pool(),r=rng(+start);
const ids=cast==='all'?Array.from({length:11},(_,i)=>i):cast.split(',').map(Number);
const weights=source==='-'?[]:source==='foot'?footingWeights:JSON.parse(await readFile(source,'utf8')).weights;
try{
 for(let i=0;i<Number(count);i+=100){
  const seeds=Array.from({length:Math.min(+count-i,100)},(_,j)=>process.env.PLAIN?+start+j+i:Math.floor(1e8*r()));
  const rows=await p.run(seeds.map(seed=>({ids,stage,seed,base,weights,seconds:+seconds,trace:!!process.env.TRACE})));
  for(const row of rows)console.log(JSON.stringify(row,(k,v)=>typeof v==='number'?+v.toFixed(6):v));
 }
}finally{await p.close()}
