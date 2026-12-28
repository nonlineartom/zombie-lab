// Export only the coefficients. Saved bodies, time stamps and replay frames
// from the training lab are never available to this controller.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const read=async n=>JSON.parse(await readFile(new URL('../../evidence/sprint/'+n+'.json',import.meta.url)));
const {cfg,weights}= (await read('published')).find(s=>s.cfg.rig===5);
const recovery=(await read('recovery')).find(s=>s.opts.rig===5);
const drive={...cfg,weights,catch:{weights:recovery.weights,gate:recovery.gate,decay:recovery.opts.decay}};
assert.equal(drive.weights.length,drive.reflex.units.length*26);
assert.equal(drive.catch.gate.w.length,23);
for(const w of [drive.boost.base,drive.reflex.base,drive.catch.weights]){
  assert.equal(w.length,191);assert(w.every(Number.isFinite));
}
const file=new URL('../public/teen-surge.json',import.meta.url),output=JSON.stringify(drive)+'\n';
if(process.argv.includes('--install'))await writeFile(file,output);
assert.equal(output,await readFile(file,'utf8'));
console.log('Teenager · sprint, fast steps and balance weights verified');
