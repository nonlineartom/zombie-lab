import {pileLab} from './pile.mjs';
import {readFileSync} from 'node:fs';
const opts=JSON.parse(process.argv[2]||'{}');
const load=name=>readFileSync(new URL('../../evidence/pile/'+name,import.meta.url),'utf8');
const ranked=load((opts.source??'ridge1')+'.jsonl').trim().split('\n').map(JSON.parse);
ranked.sort((a,b)=>a.error-b.error);
const seeds=(opts.files??['low-46','low-48','low-3114436873','low-1977272317','step-high','low-2563786481']).map(i=>JSON.parse(load(i+'.json')));
for(const {i,layout} of ranked.slice(opts.begin??0,(opts.begin??0)+(opts.count??30))){
 try{
  const hOpts={...seeds[0],layout,height:opts.height??.60,damp:opts.damp??1,friction:opts.friction??1};
  const {run,h}=await pileLab(hOpts);
  try{for(const a of seeds){
   const d=run({...a,ground:opts.ground??a.ground},opts.seconds??5.8);
   console.log(JSON.stringify({i,...d}));
  }}finally{h.dispose()}
 }catch(e){if(!e.message.startsWith('Initial overlaps '))throw e}
}
