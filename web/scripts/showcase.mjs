// Render edited shots from the live solver. Run from web/. Pass --proof for
// the low resolution take, or shot IDs for individual re-renders.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
const root='../evidence/showcase',args=process.argv.slice(2),proof=args.includes('--proof');
const settings=JSON.parse(await readFile(root+'/cuts.json'));
const selected=args.filter(v=>!v.startsWith('--')),names=Object.keys(settings.takes);
for(const name of selected)assert(names.includes(name));
const wanted=selected.length?selected:settings.edit||names;
const queue=[...new Set(wanted)];
const dest=root+(proof?'/preview':'/shots');
await mkdir(dest,{recursive:true});
const jobs=args.includes('--serial')?1:args.includes('--trio')?3:2;
async function render(id){
  const [src,start,duration,lens,extra='']=settings.takes[id];
  assert.equal(basename(id),id);
  const params=new URLSearchParams(settings.sources[src]+'&'+extra);
  assert(params.has('node')||params.has('ramp')||params.has('crowd'));
  assert(!['meters','trace','traceid','label','steps','density','chain','pulse','reveal','signals','paths','brains','falls','handout','focus','isolate'].some(k=>params.has(k)));
  params.set('frames',String(duration));
  params.set('start',String(start));params.set('cine',JSON.stringify({id,...lens}));
  if(proof)params.set('proof','');
  const file=dest+'/'+id;
  const log=createWriteStream(file+'.log',{flags:'w'});
  const child=spawn(process.execPath,['--no-wasm-tier-up','scripts/film-horde.mjs',file+'.render.mp4',params.toString()],{stdio:['ignore','pipe','pipe']});
  child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  const [code]=await once(child,'exit');log.end();
  if(code!==0){console.error('Failed',file);process.exitCode=1;return}
  await rename(file+'.render.mp4',file+'.mp4');
  await writeFile(file+'.take.json',JSON.stringify({id,frames:duration,start,source:settings.sources[src],extra,lens},null,2)+'\n');
  console.log('Rendered',id,duration+' frames');
}
await Promise.all(Array.from({length:jobs},async()=>{while(queue.length)await render(queue.shift())}));
