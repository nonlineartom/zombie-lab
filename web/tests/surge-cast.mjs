// Exercise reset and identity in the actual full cast. Disabled gating
// must not change a single pose or solver event in the existing game.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {laboratory} from '../training/hunt-yard.mjs';
import {liveHunt} from '../src/huntPolicy.ts';
import {layout,surgeArena,start,transfer} from '../training/surge-arena.mjs';
const asset=key=>readFile(new URL('../public/hunt-'+key+'.json',import.meta.url),'utf8').then(JSON.parse);
const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),await asset('dash'),'cast');
const plain=await laboratory({...config,pulse:undefined,surgeGate:undefined,all:true,clearScatter:true});
const lab=await surgeArena();
try{
  for(const j of [1,3]){
    const t=layout(j,675197531,8);
    const old=plain.run({...t,trace:true});
    const a=lab.run(t);
    assert.deepEqual(a.r,old.row);
    const b=lab.run({...t,weights:start});
    const c=lab.run({...t,weights:transfer});
    const d=lab.run({...t,weights:start,linked:false});
    const e=lab.run({...t,weights:start});
    const f=lab.run(t);
    for(const trial of [b,c,d,e,f]){
      assert.deepEqual(trial.initial,a.initial);
      assert.deepEqual(trial.r.identities,a.r.identities);
      assert.deepEqual(trial.startXY,a.startXY);
    }
    assert.deepEqual(b,e);assert.deepEqual(a,f);
    for(const q of [a,c,d])assert.notDeepEqual(q.r.route,b.r.route);
    assert.ok(b.stats.positive>0&&b.stats.negative>0);
    assert.equal(a.stats.active,0);
    console.log(t.seed,'matched inactive game, toggles, linked and independent controls, exact replay.');
  }
}finally{lab.close();plain.close()}
