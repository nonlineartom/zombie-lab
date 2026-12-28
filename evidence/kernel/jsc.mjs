// Secondary pure CPU test on Apple's JavaScriptCore. No app/browser state.
import {stripTypeScriptTypes} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {emitDense} from '../../web/tests/emitDense.mjs';
import {loadCast} from '../../web/src/hordeWorld.ts';
const source=async f=>stripTypeScriptTypes(await readFile(new URL(f,import.meta.url),'utf8')).replace(/\bexport\s+/g,'');
const {cast}=await loadCast(f=>readFile(new URL('../../web/public/lab/'+f,import.meta.url),'utf8'));
const files = [...new Set(cast.map(z=>'lab/policies/'+z.policy.id)),'student'];
const order = cast.map(z=>files.indexOf('lab/policies/'+z.policy.id));
const variants=[];
const fp32=!process.env.FP64;
for(const tile of [12,16,24,32]){
  variants.push([tile,Buffer.from(emitDense({tile,fp32,fma:false})).toString('base64')]);
}
const current=await source('../../web/src/fastPolicy.ts');
const trigger=fp32?'COMPACT':'KERNEL';
const factories=variants.map(([tile,encoded])=>{
  const literal="const "+trigger+" = '"+encoded+"';";
  const code=current.replace(new RegExp("const "+trigger+" = '[^']+';"),literal)
      .replace('const TILE = 16','const TILE = '+tile);
  if(!code.includes(literal))throw Error('Failed kernel replacement');
  return "['"+(fp32?'portable':'fp64')+"-"+tile+"',(()=>{"+code+";return createFastPolicy;})()]";
});
const script=`
${await source('../../web/src/policy.ts')};
const models=${JSON.stringify(files)}.map(f=>new Policy(JSON.parse(read('public/'+f+'.json'))));
const raw=read('../evidence/kernel/testdata.bin','binary');
const stream=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
const full=${JSON.stringify(order)}, hybrid=full.map(i=>i===0?models.length-1:i);
let cursor=0;
const samples=Array.from({length:250},()=>full.map(i=>{
  const len=models[i].bundle.obs_dim;
  return stream.subarray(cursor,cursor+=len);
}));
const stock=(()=>{ ${await source('./base.ts')};return createFastPolicy;})();
const native=(()=>{${current};return createFastPolicy;})();
const search=[['stock',stock],['native',native],${process.env.TWO?'':factories.join(',')}];
const validate=encoded=>WebAssembly.validate(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
print('relaxed SIMD valid',validate('${Buffer.from(emitDense()).toString('base64')}'));
const cases=search.filter(([name])=>!${!!process.env.ONLY}||name===${JSON.stringify(process.env.ONLY??"")}).map(([name,fn])=>{
  const pool=models.map(p=>fn(p));
  for(let i=0;i<pool.length;i++)if(pool[i]===models[i])throw Error('fallback '+name);
  return {name,pool,times:[[],[]],sum:0};
});
let count=0;
for(const ids of [full,hybrid])for(const row of samples)for(let i=0;i<row.length;i++){
  const ref=models[ids[i]].act(row[i]);
  for(const c of cases){
    const action=c.pool[ids[i]].act(row[i]);
    for(let j=0;j<ref.length;j++)if(!Object.is(action[j],ref[j]))throw Error('Mismatch '+c.name);
  }
  count++;
}
print('bitwise vectors per kernel',count);
let state=193891;
const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
const orders=[full,hybrid];
for(let r=-3;r<${process.env.ROUNDS??15};r++){
  for(let k=cases.length-1;k>0;k--){const j=Math.floor(random()*(k+1));[cases[k],cases[j]]=[cases[j],cases[k]]}
  for(const c of cases)for(let mode=0;mode<orders.length;mode++){
    let sum=0;
    const pool=c.pool,order=orders[mode],t0=performance.now();
    for(let k=0;k<samples.length;k++){
      const row=samples[(k+1000+r*43)%250];
      for(let j=0;j<row.length;j++)sum+=pool[order[j]].act(row[j])[k%14];
    }
    if(r>=0)c.times[mode].push((performance.now()-t0)/samples.length);
    c.sum+=sum;
  }
}
const stats=a=>a.sort((x,y)=>x-y).filter((_,i)=>i===1||i===7||i===13).map(n=>n.toFixed(6));
print('milliseconds per 11 full and hybrid, p10 p50 p90');
for(const c of cases){
 if(c.sum!==cases[0].sum)throw Error('timing parity '+c.name);
 print(c.name,...stats(c.times[0]),...stats(c.times[1]));
}
`;
execFileSync('/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc',['-e',script],{
 cwd:fileURLToPath(new URL('../../web/',import.meta.url)),stdio:'inherit'
});
