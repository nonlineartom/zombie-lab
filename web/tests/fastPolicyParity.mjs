// CPU-only precision and compatibility tests. No camera or worker required.
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {Policy} from '../src/policy.ts';
import {emitDense} from './emitDense.mjs';
const file = path => readFile(new URL(path,import.meta.url),'utf8');
const bin=emitDense();
const source=await file('../src/fastPolicy.ts');
assert.ok(source.includes("const COMPACT = '"+Buffer.from(bin).toString('base64')+"';"),'Rebuild compact kernel bytes');
const dir='../public/lab/policies/';
const files=[...(await readdir(new URL(dir,import.meta.url))).filter(s=>s.endsWith('.json')).map(s=>dir+s),
  '../public/hunt-rush.json','../public/hunt-dash.json','../public/student.json'];
const models=await Promise.all(files.map(async path=>JSON.parse(await file(path))));
assert.ok(models.some(m=>m.policy_id.startsWith('student_')));
assert.ok(models.some(m=>m.policy_id==='family_preview'));
const alternate=['tanh','relu'].map(activation=>({...models.at(-1),activation}));
const wasm=globalThis.WebAssembly;
let state=73628;
const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
const bits=arr=>new Uint32Array(arr.buffer,arr.byteOffset,arr.length);
for(const mode of ['native','portable','no-wasm']){
  const modules=[],instances=[];
  // Each import owns a fresh module cache. Only this isolated process sees
  // the simulated lack of relaxed SIMD or the complete absence of WASM.
  const simulated=Object.create(wasm,{
    validate:{value:mode==='native'?wasm.validate:()=>false},
    Module:{value:new Proxy(wasm.Module,{construct(target,args){
      const m=new target(...args);modules.push(m);return m;
    }})},
    Instance:{value:new Proxy(wasm.Instance,{construct(target,args){
      const i=new target(...args);instances.push(i);return i;
    }})}
  });
  let checked=0;
  try {
    globalThis.WebAssembly=mode==='no-wasm'?undefined:simulated;
    const {createFastPolicy}=await import('../src/fastPolicy.ts?mode='+mode);
    const all=[...models,...alternate];
    for(const b of all){
      const p=new Policy(b),engine=createFastPolicy(p);
      assert.equal(createFastPolicy(p),engine,'Shared policy did not reuse packed weights');
      if(mode==='no-wasm')assert.equal(engine,p);
      else assert.notEqual(engine,p);
      const inputs=b.test_vectors.map(v=>Float32Array.from(v.obs));
      for(let k=0;k<96;k++){
        const scale=k%5===0?100:k%7===0?.0002:5;
        inputs.push(Float32Array.from(b.obs_mean,(m,j)=>m+b.obs_std[j]*(random()-.5)*scale));
      }
      inputs.push(Float32Array.from(b.obs_mean),new Float32Array(b.obs_dim),
        Float32Array.from(b.obs_mean,(_,j)=>(j%2?-1:1)*3.4e38));
      for(const x of inputs){
        assert.deepEqual(bits(engine.act(x)),bits(p.act(x)),b.policy_id+' '+mode+' '+b.activation);
        checked++;
      }
    }
    if(mode!=='no-wasm'){
      assert.equal(modules.length,1,'Each worker should compile one module');
      assert.equal(instances.length,all.length,'Each policy should own one packed allocation');
      const p=new Policy(models[0]),act=p.act.bind(p);
      p.act=x=>{const out=act(x);out[0]+=1;return out};
      assert.equal(createFastPolicy(p),p,'Fail closed if the embedded vector test differs');
    }
  }finally{globalThis.WebAssembly=wasm}
  const kind=mode==='native'&&wasm.validate(bin)?'compact':mode;
  console.log(kind,checked,'bit-identical actions on',models.length,'exported policies plus tanh and ReLU.');
}
