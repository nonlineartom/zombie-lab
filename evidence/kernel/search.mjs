import {emitDense} from '../../web/tests/emitDense.mjs';
import {Policy} from '../../web/src/policy.ts';
import {stripTypeScriptTypes} from 'node:module';
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
const files = ['lab/policies/family_preview','student'];
const models = await Promise.all(files.map(async file=>new Policy(JSON.parse(await readFile(new URL('../../web/public/'+file+'.json',import.meta.url),'utf8')))));
const original=await readFile(new URL('./base.ts',import.meta.url),'utf8');
let state=13741;
const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
const inputs=models.map(({bundle:b})=>Array.from({length:64},(_,i)=>Float32Array.from(b.obs_mean,(m,j)=>m+b.obs_std[j]*(random()-.5)*(i%2?3:52))));
const testcases=inputs.map((arr,i)=>arr.map(v=>models[i].act(v).slice()));
const cases = [];
async function add(opt) {
  let name='stock', source=original;
  if(opt) {
    const {tile,unroll:u,fma,fp32}=opt;
    const d=fp32?4:8;
    name=tile+'-'+u+'-'+(fma?'fma':'mul')+'-'+(d*8);
    source=source.replace(/const KERNEL = '[^']*';/,"const KERNEL = '"+Buffer.from(emitDense(opt)).toString('base64')+"';")
      .replace('const TILE = 16','const TILE = '+tile)
      .replace('let count = 2 * lanes;', 'let count = 2 * lanes * '+(8/d)+';')
      .replace('(l.in + 1)', '(Math.ceil(l.in / '+u+')*'+u+' + 1)')
      .replace('inputs: l.in', 'inputs: Math.ceil(l.in / '+u+')')
      .replace('count * 8','count * '+d)
      .replace('all = new Float64Array(memory.buffer), x = all.subarray(0, lanes), y = all.subarray(lanes, lanes * 2)', 'all = new Float'+(8*d)+'Array(memory.buffer), xy = new Float64Array(memory.buffer), x = xy.subarray(0,lanes), y = xy.subarray(lanes,lanes*2)')
      .replace('(l.in + 1)', '(Math.ceil(l.in / '+u+')*'+u+' + 1)')
      .replace('start * 8','start * '+d);
  }
  const {createFastPolicy}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  const engines=models.map(createFastPolicy);
  for(const [i,engine] of engines.entries()) {
    if(engine===models[i])throw Error('No SIMD '+name);
    for(let n=0;n<inputs[i].length;n++)assert.deepEqual(engine.act(inputs[i][n]),testcases[i][n],name);
  }
  cases.push({name,engines,measures:[[],[]]});
}
await add(null);
for(const tile of (process.env.TILES??'8,12,16,24,32').split(',').map(Number))
 for(const unroll of (process.env.UNROLL??'1,2,4').split(',').map(Number))
  for(const fp32 of [false,true])
   for(const fma of [true,false])await add({tile,unroll,fp32,fma});
const reps=Number(process.env.REPS??128), rounds=Number(process.env.ROUNDS??10);
let sum=0;
for(let r=-3;r<rounds;r++){
  for(let k=cases.length-1;k>0;k--){
    const j=Math.floor(random()*(k+1));[cases[k],cases[j]]=[cases[j],cases[k]];
  }
  for(const {engines,measures} of cases)for(let i=0;i<engines.length;i++){
    const begin=performance.now();
    for(let k=0;k<reps;k++)sum+=engines[i].act(inputs[i][k%64])[k%20];
    const time=(performance.now()-begin)*1000/reps;
    if(r>=0)measures[i].push(time);
  }
}
function stats(times) {
  const s=times.slice().sort((a,b)=>a-b);
  return [Math.min(...s),s[s.length>>1],s[Math.ceil(s.length*.9)-1]].map(v=>+v.toFixed(3));
}
console.log('microseconds per call, full and student, min p50 p90',sum);
for(const [name,a,b] of cases.map(({name,measures:[a,b]})=>[name,stats(a),stats(b)]).sort((a,b)=>(a[1][1]+a[2][1])-(b[1][1]+b[2][1])))console.log(name,...a,...b);
