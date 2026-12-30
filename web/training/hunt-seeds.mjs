// Recover the precise weights used in a checkout for a fresh optimisation.
// No access to the original training machine or its scratch files required.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {liveHunt} from '../src/huntPolicy.ts';
const [dir='results/hunt-seeds']=process.argv.slice(2);
const {steering,approach,attack,stride,trail,rally,strike,lunges,pincer,styles,search}=liveHunt({mix:'mixed',shuffle:0,quiet:false});
const {pincer:ambush,flankers}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'ambush');
const {traffic}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'cast');
const {pulse}=liveHunt({mix:'mixed',shuffle:0,quiet:false},undefined,undefined,'district');
const nets={pulse,traffic:traffic?.weights,ambush,steering,approach,attack,rally,trail,stride,pincer,search,hold:strike.hold,bite:strike.bite,strike:strike.weights};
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
// Keep the decisions that turn a weight vector into a live controller.
// In particular an ambush mask of zero intentionally disables group turns.
await store('profiles',{flankers,traffic:traffic?.profile,
  styles:Object.fromEntries(Object.entries(styles??{}).map(([role,{ids,gains}])=>[role,{ids,gains}]))});
