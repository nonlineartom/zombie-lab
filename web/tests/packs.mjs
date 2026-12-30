import assert from 'node:assert/strict';
import {Hunt} from '../src/hunt.ts';
import {personas,blend,persona} from '../src/persona.ts';
import {huntWeights as steering} from '../src/huntWeights.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
import {random} from '../training/interaction-rollout.mjs';

for(const key of [null,'','full','mostly-','mostly-quiet'])assert.equal(blend(key),'mixed');
for(const [role,id] of personas.entries()){
  assert.equal(blend(id),id);assert.equal(blend('mostly-'+id),'mostly-'+id);
  for(let seed=0;seed<64;seed++){
    for(const n of [11,23,26,1000,6000]){
      const roles=Array.from({length:n},(_,i)=>persona(seed,i,'mostly-'+id));
      assert.ok(roles.filter(k=>k===role).length>n/2);
      assert.equal(new Set(roles.slice(0,4)).size,4);
    }
  }
}

function neighbours(actors,roles){
  let same=0;
  for(const [i,a] of actors.entries()){
    let best=Infinity,j=-1;
    for(const [k,b] of actors.entries()){
      if(i===k)continue;
      const d=(a.x-b.x)**2+(a.y-b.y)**2;
      if(d<best){best=d;j=k}
    }
    same+=+(roles[i]===roles[j]);
  }
  return same/actors.length;
}
const h=new Hunt(26,{steering,mix:'wild'});
let shared=0,regular=0;
for(let seed=0;seed<100;seed++){
  const rng=random(seed^7315);
  const actors=Array.from({length:26},()=>({x:8*rng(),y:7*rng()}));
  h.reset(seed);regular+=neighbours(actors,h.roles);
  h.clusters(actors);
  shared+=neighbours(actors,h.roles);
  const draw=h.roles.slice();
  assert.equal(new Set(draw).size,4);
  h.reset(seed);h.clusters(actors);assert.deepEqual(h.roles,draw);
}
assert.ok(shared>regular+20);
const [f,b]=['wild','mixed'].map(mix=>new CrowdFlow(977,251,district,true,true,true,true,50,undefined,{steering,mix},23));
assert.deepEqual(f.x,b.x);assert.deepEqual(f.y,b.y);assert.deepEqual(f.rig,b.rig);
const who=f.hunt.roles.slice();
f.reset(251);assert.deepEqual(f.hunt.roles,who);
const points=Array.from(f.x,(x,i)=>({x,y:f.y[i]}));
const close=neighbours(points,who),base=neighbours(points,b.hunt.roles);
assert.ok(close>base+.12);
console.log('Nearest neighbour shares role, balanced / wild',regular/100,shared/100,'district',base,close);
