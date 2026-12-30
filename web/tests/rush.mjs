import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Rush} from '../src/rush.ts';
import {loadCast} from '../src/hordeWorld.ts';

const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const {cast}=await loadCast(f=>asset('lab/'+f),true);
const flat=JSON.parse(await asset('hunt-rush.json'));
// Exercise the compatibility filter independently of the training result.
const example={...cast.find(c=>c.id==='runner').policy.bundle,policy_id:'hunt_dash'};
example.meta={...example.meta,assist_level:0};
const together=new Rush(cast,flat,example);
assert.equal(together.capable.reduce((x,y)=>x+y),11);
assert.equal(new Rush(cast,undefined,example).capable.reduce((x,y)=>x+y),5);
assert.throws(()=>new Rush(cast,example),/Invalid pursuit/);
assert.throws(()=>new Rush(cast,undefined,flat),/Invalid pursuit/);
assert.throws(()=>new Rush(cast,{...flat,speed_cmd:NaN}),/Invalid pursuit/);
assert.throws(()=>new Rush(cast,{...flat,meta:{...flat.meta,assist_level:.1}}),/Invalid pursuit/);
assert.ok(new Rush(cast,{...flat,meta:{...flat.meta,model_sha256:{}}}).capable.every(v=>!v));
assert.ok(new Rush(cast,undefined,{...example,tone:!example.tone}).capable.every(v=>!v));

for(const [i,c] of cast.entries()){
  const b=c.policy.bundle;
  const obs=new Float32Array(b.obs_dim);
  obs[98]=1;obs[105]=.98;
  const z={out:0,speedScale:1},a={x:5,y:0,up:true},p={x:0,y:0};
  const m={roles:new Uint8Array(cast.length).fill(1),
    risk:new Float32Array(cast.length),effort:new Float32Array(cast.length).fill(1)};
  const f=()=>{
    const old=obs.slice(),action=new Float32Array(b.act_dim);
    together.run(i,z,a,p,m,obs,action);
    assert.deepEqual(obs,old,'the normal actor must keep its observation');
    assert.ok(action.every(Number.isFinite));
    return action.some(v=>v!==0);
  };
  assert.equal(f(),!!together.capable[i]);
  for(const key of ['touching','supported']){a[key]=true;assert.ok(!f());a[key]=false}
  m.roles[i]=3;assert.ok(!f());m.roles[i]=1;
  m.risk[i]=.6;assert.ok(!f());m.risk[i]=0;
  a.x=1.4;assert.ok(!f());a.x=5;
  a.up=false;assert.ok(!f());a.up=true;
  z.out=1;assert.ok(!f());
}
console.log('Both gait layouts respect body hashes, ground channels, normal actions and recovery.');
