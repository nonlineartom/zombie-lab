import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rounded} from '../training/matched.mjs';
import {selectScenes} from '../training/hunt-edit-record.mjs';
import {schedule,tally,contrast,report} from '../training/hunt-edit.mjs';

const tasks=schedule(),groups=Map.groupBy(tasks,t=>t.i);
assert.equal(tasks.length,416);
assert.equal(groups.size,26);
assert.equal(new Set(tasks.map(t=>t.seed)).size,416);
for(const group of groups.values()){
  assert.equal(group.length,16);
  const settings=group.map(t=>[t.guard,t.scatter,t.mode,!!t.pattern].join('/'));
  assert.equal(new Set(settings).size,16);
}
const strike=(i,damage,kind='hand')=>({i,damage,kind});
const empty=tally([],1);
assert.deepEqual(empty,{hit:0,hp:0,bites:0,grips:0,first:0,pack:0,opener:-1,mask:0});
const full=tally([strike(1,0,'grip'),strike(25,96),strike(1,14,'mouth'),strike(2,4),strike(1,0,'grip')],1);
assert.deepEqual(full,{hit:1,hp:4,bites:1,grips:1,first:0,pack:100,opener:25,mask:1<<25});
const only=tally([strike(1,5)],1),partner=tally([strike(25,5)],1);
assert.equal(only.mask,0);assert.equal(only.first,1);
const change=contrast({outcomes:{a:only,f:only,b:partner,c:partner}});
assert.equal(change.damage,0);assert.equal(change.gap,0);
assert.equal(change.self,1);assert.equal(change.team,1);
assert.equal(change.pairSelf,4/6);assert.equal(change.pairTeam,4/6);
const fixed=contrast({outcomes:{a:full,f:full,b:partner,c:partner}});
assert.equal(fixed.team,0);assert.equal(fixed.damage,1);
assert.equal(fixed.gap,4*95/6);

// Demo selection deliberately favours a change in the edited body's
// result over large shifts in damage among unaffected attackers.
const choose=(seed,guard,values)=>({seed,guard,i:1,outcomes:values});
const scenes=selectScenes([
  choose(7,false,{a:only,f:full,b:partner,c:empty}),
  choose(9,true,{a:empty,f:partner,b:partner,c:empty}),
  choose(10,true,{a:only,f:partner,b:partner,c:empty}),
  choose(11,true,{a:full,f:partner,b:partner,c:empty}),
]);
assert.equal(scenes.length,1);
assert.equal(scenes[0].seed,10);
assert.deepEqual(scenes[0].focus,['a','f']);
const {smoke,rows,...summary}=JSON.parse(await readFile(new URL('../../evidence/hunt/edit.json',import.meta.url),'utf8'));
assert.equal(smoke,false);
assert.deepEqual(JSON.parse(JSON.stringify(report(rows),rounded)),summary);
assert.equal(selectScenes(rows).length,26);
console.log('All 26 bodies under 16 settings, partner identities and the final 100 HP cap passed.');
