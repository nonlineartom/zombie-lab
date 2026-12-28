// Pick illustrative cases only after the entire held-out suite is complete.
// Each selection is an exact row of the saved experiment and is replayed
// from the original floor with no branches, hand anchors or recorded poses.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {read,save} from './palms-pool.mjs';
import {toLive} from './palms-export.mjs';
const examples=[
 {file:'transfer',suite:'choice1-holdout',grade:'switch',index:17,seed:4067118522},
 {file:'transfer-rise',suite:'choice1-holdout',grade:'banks',index:80,seed:3039513396},
 {file:'transfer-load',suite:'load2-holdout',grade:'launch',index:52,seed:3583823439},
 {file:'transfer-brace',suite:'load2-holdout',grade:'banks',index:19,seed:2647960592}
];
for(const {file,suite,grade,index,seed} of examples){
 const run=await read(suite);
 const {weights,response,push,elevated,route,flank,...scene}=await read(run.source);
 assert.equal(run.pilot,false);
 assert.equal(Object.values(run.suites).reduce((n,t)=>n+t.rows.length,0),640);
 const {start,learned}=run.suites[grade].rows[index];
 assert.equal(start.seed,seed);
 assert.ok(learned.assisted&&learned.finish&&learned.before.plant>=.15);
 const cfg={...scene,...start,...run.policies.learned,seconds:run.seconds};
 const live=toLive(cfg),url=new URL('../public/'+file+'.json',import.meta.url);
 if(process.argv.includes('--check')){
   assert.equal(await readFile(url,'utf8'),JSON.stringify(live)+'\n');
 }else{
   await save(file,cfg);
   await writeFile(url,JSON.stringify(live)+'\n');
 }
 console.log(file,live.seed,live.height,learned.first,learned.hitTime,learned.before);
}
