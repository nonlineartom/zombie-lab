// Generate a read-only 50 Hz inspection of an actual trial, starting at rest.
// Physics is never driven by a recording. A separate browser viewer loads this
// file explicitly to inspect a run even on engines with different math rounding.
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {strict as assert} from 'node:assert';
import {resources,makeTrial} from '../training/evaluate.mjs';
const seed=22133,root=new URL('../public/',import.meta.url);
const lift=process.argv.includes('lift');
const {weights}=JSON.parse(await readFile(new URL(lift?'lift.json':'platform.json',root),'utf8'));
const h=await makeTrial(...await resources());
const binding=h.binding(),events=[],poses=[];
const save=()=>{
  const {pos,rot,...stats}=h.frame();
  events.push(stats);poses.push(Buffer.from(pos.buffer),Buffer.from(rot.buffer));
};
try{
  h.reset(seed,false,weights);save();
  for(let i=0;i<600;i++){h.tick();save()}
  const hit=h.trial.strike,base=lift?h.trial.assisted:h.trial.pushOff;
  assert.ok(hit&&base&&base.on!==hit.i&&hit.i===base.i);
  if(lift)assert.ok(h.trial.supportPoint.up>30&&h.trial.supportPoint.normal>1);
  assert.ok(hit.force>1&&hit.z>=2.90&&base.link>=.034);
  assert.equal(h.pack.sims[0].warningCount(),0);
  binding.rest={pos:[...binding.rest.pos],rot:[...binding.rest.rot]};
  const details=Buffer.from(JSON.stringify({v:1,binding,seed,events}));
  const head=Buffer.alloc(4);head.writeUInt32LE(details.length);
  const data=gzipSync(Buffer.concat([head,details,...poses]),{level:6});
  await writeFile(new URL(lift?'lift.zlr':'first-touch.zlr',root),data);
  console.log({seed,bytes:data.length,samples:events.length,hit,base});
}finally{h.dispose()}
