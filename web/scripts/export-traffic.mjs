// Install just the coefficients and sensory gates. Keep all trial and
// selection metadata out of the live worker.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {size,regulation,steering} from '../src/trafficReflex.ts';
import {EXTRA} from '../src/loadPolicy.ts';
import {handWeights} from '../src/handSupport.ts';
const read=async name=>JSON.parse(await readFile(new URL('../../evidence/'+name+'.json',import.meta.url)));
const install=async(name,data)=>{
  const file=new URL('../public/'+name+'.json',import.meta.url);
  const body=JSON.stringify(data)+'\n';
  if(process.argv.includes('--install'))await writeFile(file,body);
  assert.equal(await readFile(file,'utf8'),body);
};
const traffic=await read('surge/trafficB');
assert.equal(traffic.weights.length,size);
assert(traffic.weights.every(Number.isFinite));
await install('teen-drive',{weights:traffic.weights});
for(const [name,model] of [['tuck','trafficF'],['flow','trafficG'],['steer','trafficH']]){
  const {weights}=await read('surge/'+model);
  assert.equal(weights.length,size+regulation+(name==='steer'?steering:0));
  assert(weights.every(Number.isFinite));
  await install('teen-'+name,{weights});
}
const pace=await read('surge/pace2');
const {boost,reflex,target,on,gain,scale}=pace;
for(const v of [boost,reflex])assert(v.base.length===191&&v.base.every(Number.isFinite));
assert([target,on,gain,scale].every(Number.isFinite));
await install('teen-pace',{boost,reflex,target,on,gain,scale});
for(const [result,file] of [['tangle-vault','teen-step'],['tangle-spring','teen-rise'],['tangle-mantle','teen-transfer'],['tangle-group','teen-group'],['tangle-regain','teen-catch'],['tangle-palm','teen-replant']]){
const fit=await read('siege/'+result);
const layers=fit.layers.map(({sensor,range,gate,weights})=>{
  assert(['rise','load','floor','sole','double','palm'].includes(sensor));
  assert(Number.isFinite(range)&&Number.isFinite(gate)&&weights.length===handWeights&&weights.every(Number.isFinite));
  return {sensor,range,gate,weights};
});
const aid=(fit.aid??[]).flatMap(({gate,weights})=>{
  assert(gate>0&&gate<1&&weights.length===EXTRA&&weights.every(Number.isFinite));
  return [...weights,-gate];
});
await install(file,aid.length?{layers,aid}:{layers});
}
console.log('Teenager · traffic and climbing weights verified');
