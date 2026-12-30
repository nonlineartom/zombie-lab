// Recover the precise weights used in a checkout for a fresh optimisation.
// No access to the original training machine or its scratch files required.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {liveHunt} from '../src/huntPolicy.ts';
const [dir='results/hunt-seeds']=process.argv.slice(2);
const {steering,approach,attack,stride,trail,rally,strike,lunges,pincer,styles,search}=liveHunt({mix:'mixed',shuffle:0,quiet:false});
const {pincer:ambush,flankers,formation}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'ambush');
const {traffic,surgeGate,rushPolicy}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'cast');
const {pulse}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'district');
const nets={pulse,'surge-gate':surgeGate,traffic:traffic?.weights,ambush,steering,approach,attack,rally,trail,stride,pincer,search,hold:strike.hold,bite:strike.bite,strike:strike.weights};
for(const [id,w] of Object.entries(lunges??{}))nets['lunge-'+id]=w;
for(const [role,model] of Object.entries(styles??{}))nets['style-'+role]=model.weights;
await mkdir(dir,{recursive:true});
const store=async (key,data)=>{
  const output=JSON.stringify(data)+'\n',path=join(dir,key+'.json');
  try{await writeFile(path,output,{flag:'wx'})}
  catch(e){
    if(e.code!=='EEXIST')throw e;
    assert.equal(await readFile(path,'utf8'),output,'Use a new directory for changed weights');
  }
};
for(const [name,weights] of Object.entries(nets)){
  if(!weights)continue;
  assert.ok(weights.length>0&&weights.every(Number.isFinite));
  await store(name,{name,weights});
  console.log(name,weights.length);
}
await store('router',strike);
// Keep scaling, body order and the amplitude gates with the predictor.
// They are inputs to a warm start just as much as the layer parameters.
if(rushPolicy){
  if('model' in rushPolicy){
    const {model,rule}=rushPolicy;
    assert.deepEqual(model.gates,surgeGate);
    await store(model.name,model);
    await store('rush-policy',{model:model.name,rule});
    console.log(model.name,model.weights.length,'including the input scaling and roster');
  }else await store('rush-policy',rushPolicy);
}
// The browser omits the inactive joint head. Recover its original
// parameters for an exact continuation of the PyTorch experiment.
if(formation){
  const path=new URL('../../evidence/hunt/formation-weights.json',import.meta.url);
  const {name,weights,...meta}=JSON.parse(await readFile(path,'utf8'));
  assert.equal(name,'formation');
  assert.deepEqual({...meta,weights:weights.slice(0,formation.weights.length)},formation);
  await store(name,{name,weights,...meta});
  console.log(name,weights.length,'including inactive parameters');
}
// Keep the decisions that turn a weight vector into a live controller.
// In particular an ambush mask of zero intentionally disables group turns.
await store('profiles',{flankers,traffic:traffic?.profile,
  styles:Object.fromEntries(Object.entries(styles??{}).map(([role,{ids,gains}])=>[role,{ids,gains}]))});
