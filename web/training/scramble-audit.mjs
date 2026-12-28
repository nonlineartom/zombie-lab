// Re-run selected policies from a clean reset and verify solved contact forces
// at the physics rate. Includes matched no-residual and empty-floor controls.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {Scramble} from '../src/scramble.ts';
import {audit} from './pile-audit.mjs';
import {liveLab} from './scramble-live.mjs';
import {read,root} from './scramble-lab.mjs';
const [tag='verified',...models]=process.argv.slice(2);
const selected=models.length?models:['step60','grip60'];
const shipped=JSON.parse(await readFile(new URL('../public/scramble.json',import.meta.url)));
const results=[];
for(const name of selected){
 const {weights,...o}=await read(name+'.json');
 if(name==='grip60')assert.deepEqual(weights,shipped.weights);
 const scramble=new Scramble(weights);
 const test=async (layout,brain)=>{
   const r=await audit({...o,layout,scramble:brain},9,liveLab);
   assert.equal(r.maxPassiveMotorNm,0);assert.equal(r.externalForce,0);assert.equal(r.warnings,0);
   return r;
 };
 const enabled=await test(o.layout,scramble);
 const disabled=await test(o.layout,undefined);
 const bare=await test('empty',scramble);
 assert.ok(enabled.standing&&enabled.loadedOnTopSeconds>2&&enabled.firstStrike?.force>0);
 assert.ok(enabled.bodyIndices50Hz.length>=2);
 if(name==='grip60'){
   assert.equal(enabled.firstStrike.part,'r_hand');
   assert.equal(enabled.deckSamples50Hz,252);
 }
 if(name==='step60')assert.equal(enabled.deckSamples50Hz,258);
 const report={name,enabled,disabled,bare};
 results.push(report);
 for(const [key,t] of Object.entries(report))if(key!=='name')console.log(name,key,t.loadedOnTopSeconds.toFixed(3),t.standing,t.firstStrike?.part,t.firstStrike?.t,t.peakWPerKg,t.bodyIndices50Hz);
}
await writeFile(new URL(tag+'.json',root),JSON.stringify(results,null,2));
