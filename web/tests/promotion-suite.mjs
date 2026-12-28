// Sequential CPU trial. Run from web/ with node tests/promotion-suite.mjs.
// Keep the host editor and browser free to use the rest of the machine.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {cpus} from 'node:os';
const tests=[
  [1000,20,7,'forward',2,3],[1000,20,10,'forward',2,3],
  [1000,20,1,'forward',2,3],[1000,20,7,'forward',0,1],
  [1000,20,7,'eyes',2,3],[1000,20,7,'none',0,1],
  [1000,20,7,'outclose',2,3],
  [100,20,7,'forward',2,3],[500,20,7,'forward',2,3],
  [3000,20,7,'forward',2,3],[6000,20,7,'forward',2,3],
];
const records=[];
for(const test of tests){
  const output=execFileSync(process.execPath,['tests/promotion.mjs',...test.map(String)],{encoding:'utf8'});
  const record=JSON.parse(output);
  const {events,per20ms:cost}=record;
  console.log(...test,'exchanges',events.map(e=>[e.at,e.slot,e.upAtOneSecond,e.visibleIn]),'cost',cost.flowAndHandoffs.mean.toFixed(3),'ms');
  records.push(record);
}
assert.ok(records[0].events.length>0);
assert.deepEqual(records[0].position,records[3].position);
assert.deepEqual(records[4].position,records[5].position);
const result={device:cpus()[0].model,node:process.version,platform:process.platform,records};
writeFileSync('../evidence/promotion/runs.json',JSON.stringify(result,null,2)+'\n');
