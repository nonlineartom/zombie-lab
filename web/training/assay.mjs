// node training/assay.mjs SEEDS SECONDS [weights.json] [solo]
import {readFile} from 'node:fs/promises';
import {pool} from './evaluate.mjs';
const [seeds='1,2,3,4',len='12',file,who]=process.argv.slice(2);
const weights=file&&file!=='-'?JSON.parse(await readFile(file,'utf8')).weights:[];
const p=pool();
const range=seeds.includes('..')?Array.from({length:Number(seeds.split('..')[1])-Number(seeds.split('..')[0])+1},(_,i)=>i+Number(seeds.split('..')[0])):seeds.split(',').map(Number);
try{
  const tasks=(who==='solo'?Array.from({length:11},(_,i)=>i):[who?.includes(',')?who.split(',').map(Number):Number(who??-1)]).flatMap(id=>range.map(seed=>({seed,seconds:+len,who:id,weights,wide:!!process.env.WIDE,h:process.env.HEIGHT?Number(process.env.HEIGHT):undefined,series:!!process.env.SERIES})));
  const lines=await p.map(tasks);
  for(let i=0;i<lines.length;i++)console.log(JSON.stringify({who:tasks[i].who,...lines[i]},(k,v)=>typeof v==='number'?+v.toFixed(5):v));
}finally{await p.close()}
