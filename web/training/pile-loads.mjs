// Test how quickly the estimate of local ground follows actual measured
// pressure. Only this observation filter changes. All sleepers stay simulated.
import {pileLab} from './pile.mjs';
import {readFileSync} from 'node:fs';
const opts=JSON.parse(process.argv[2]||'{}');
const read=stem=>JSON.parse(readFileSync(new URL('../../evidence/pile/'+stem+'.json',import.meta.url)));
const seeds=(opts.files??['step-high','low-48','low-46','low-3114436873','low-1977272317']).map(read);
for(const source of opts.sources??['low-46','lip40','lip162','wide-46']){
 const {run,h}=await pileLab({...read(source),height:opts.height??.6,...(opts.playerX?{playerX:opts.playerX}:{})});
 try{
  for(const groundAlpha of opts.alpha??[.055,.12,.22,.3,.45,.68,.85,1])for(const a of seeds){
   const d=run({...a,groundAlpha},opts.seconds??6.3,true);
   console.log(JSON.stringify({source,...d}));
  }
 }finally{h.dispose()}
}
