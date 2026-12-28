import {emitDense} from '../../web/tests/emitDense.mjs';
import {Policy} from '../../web/src/policy.ts';
import {stripTypeScriptTypes} from 'node:module';
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {loadCast} from '../../web/src/hordeWorld.ts';
const {cast}=await loadCast(f=>readFile(new URL('../../web/public/lab/'+f,import.meta.url),'utf8'));
const files=[...new Set(cast.map(({policy})=>'lab/policies/'+policy.id)),'student'];
const models = await Promise.all(files.map(async file=>new Policy(JSON.parse(await readFile(new URL('../../web/public/'+file+'.json',import.meta.url),'utf8')))));
const original=await readFile(new URL('./base.ts',import.meta.url),'utf8');
let state=13741;
const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
const map=cast.map(({policy})=>models.findIndex(p=>p.id===policy.id));
const raw=await readFile(new URL('./testdata.bin',import.meta.url)),stream=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
let cursor=0;
const samples=Array.from({length:250},()=>map.map(i=>{
  const len=models[i].bundle.obs_dim;
  return stream.subarray(cursor,cursor+=len);
}));
const inputs=models.map((p,i)=>samples.slice(0,20).map(row=>row[map.indexOf(i===models.length-1?0:i)]));
const testcases=inputs.map((arr,i)=>arr.map(v=>models[i].act(v).slice()));
const cases = [];
async function add(opt) {
  let name='stock', source=original;
  if(opt) {
    const {tile,unroll:u,fma,fp32,variant}=opt;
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
  const v=opt?.variant??'stock';
  if(opt)name += '-'+v;
  if(v==='elu'||v==='flags'||v==='special'||v==='prefs'){
   source=source.replace("b.activation === 'tanh' ? Math.tanh(v) : b.activation === 'relu' ? Math.max(v, 0) : v > 0 ? v : Math.expm1(v)",'v > 0 ? v : Math.expm1(v)');
  }
  if(v==='flags'||v==='special'){
    source=source.replace('const result =','const clip=b.obs_clip,N=b.obs_dim;const result =')
      .replace('i < b.obs_dim','i < N').replace('-b.obs_clip), b.obs_clip','-clip), clip');
  }
  if(v==='special'){
    source=source.replace('const result =','const xptr=x.byteOffset,yptr=y.byteOffset;const result =')
      .replace('x.byteOffset, y.byteOffset','xptr,yptr')
      .replace('for (let o = 0; o < outputs; o++) result[o] = y[o];','result.set(y.subarray(0,outputs));');
  }
  if(v==='prefs'){
    source=source.replace('v > 0 ? v : Math.expm1(v)','v < 0 ? Math.expm1(v) : v');
  }
  if(v==='disable'){
    source=source.replace("b.activation === 'tanh' ? Math.tanh(v) : b.activation === 'relu' ? Math.max(v, 0) : v > 0 ? v : Math.expm1(v)",'v')
      .replace('if (match) engine = candidate;', 'engine = candidate;');
  }
  const {createFastPolicy}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  const engines=models.map(createFastPolicy);
  for(const [i,engine] of engines.entries()) {
    if(engine===models[i])throw Error('No SIMD '+name);
    if(v!=='disable')for(let n=0;n<inputs[i].length;n++)assert.deepEqual(engine.act(inputs[i][n]),testcases[i][n],name);
  }
  cases.push({name,engines,measures:[[],[]]});
}
await add(null);
for(const tile of (process.env.TILES??'16,32').split(',').map(Number))
 for(const variant of (process.env.VAR??'same,elu,flags,special,prefs,disable').split(','))
  await add({tile,unroll:1,fp32:true,fma:true,variant});
const reps=Number(process.env.REPS??150), rounds=Number(process.env.ROUNDS??13);
let sum=0;
const orders=[map,map.map(i=>i===0?models.length-1:i)];
for(let r=-3;r<rounds;r++){
  for(let k=cases.length-1;k>0;k--){
    const j=Math.floor(random()*(k+1));[cases[k],cases[j]]=[cases[j],cases[k]];
  }
  for(const {engines,measures} of cases)for(let i=0;i<orders.length;i++){
    const order=orders[i],begin=performance.now();
    for(let k=0;k<reps;k++){
      const rows=samples[(k+1000+r*47)%250];
      for(let j=0;j<order.length;j++)sum+=engines[order[j]].act(rows[j])[j];
    }
    const time=(performance.now()-begin)*1000/reps;
    if(r>=0)measures[i].push(time);
  }
}
function stats(times) {
  const s=times.slice().sort((a,b)=>a-b);
  return [Math.min(...s),s[s.length>>1],s[Math.ceil(s.length*.9)-1]].map(v=>+v.toFixed(3));
}
console.log('microseconds per 11, full roster and hybrid, min p50 p90',sum);
for(const [name,a,b] of cases.map(({name,measures:[a,b]})=>[name,stats(a),stats(b)]).sort((a,b)=>(a[1][1]+a[2][1])-(b[1][1]+b[2][1])))console.log(name,...a,...b);
