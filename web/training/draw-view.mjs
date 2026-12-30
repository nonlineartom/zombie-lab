// A compact offline companion to the 26-body chases. Deliberately keep
// this free of worker code, models, textures and external requests.
// From web/ after running training/pack-variety.mjs:
// node training/draw-view.mjs results/pack-variety/summary.json results/Eight_draws.html
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {nameOf} from '../src/roster.ts';
import {rushPolicy} from '../src/surgeWeights.ts';
import {verify} from './pack-variety.mjs';
import {read} from './surge-learn.mjs';
export async function render(rows){
  const template=await readFile(new URL('./draw-view.html',import.meta.url),'utf8');
  const names=rushPolicy.model.roster.map(nameOf);
  assert.equal(new Set(names).size,26);
  const raw=JSON.stringify({...rows,names}).replaceAll('<','\\u003c');
  return template.replace('TRIAL_DATA',()=>raw);
}
if(import.meta.main){
  const [cmd='../evidence/hunt/variety.json',dest='../evidence/hunt/Eight_draws.html']=process.argv.slice(2);
  const rows=await read(cmd==='--verify'?'../evidence/hunt/variety.json':cmd);
  verify(rows);
  const html=await render(rows);
  if(cmd==='--verify'){
    assert.ok(await readFile(dest,'utf8')===html,'The saved view differs from the timings or current renderer');
    console.log('Matched all saved draws to the published offline view.');
  }else{
    await writeFile(dest,html);
    console.log('Saved',dest);
  }
}
