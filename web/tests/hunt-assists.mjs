import assert from 'node:assert/strict';
import {distinct,score} from '../training/hunt-assists.mjs';
const play=(...rows)=>score({identities:[0,2,0],damage:rows.reduce((s,r)=>s+r[2],0),
  events:rows.map(([t,i,damage,kind='hand'])=>({t,i,damage,kind}))});
assert.equal(play().hits,0);
assert.equal(play([1.2,0,1],[2,1,1]).chain,0);
assert.equal(play([1.2,0,1],[1.999,0,3]).chain,0);
const a=play([1,0,70],[1,1,6],[1.02,0,0,'grip'],[1.04,1,0,'shove'],[1.3,2,56],[1.6,2,24]);
assert.deepEqual([a.chain,a.burst,a.triple,a.hits,a.hp,a.follows,a.followHP,a.fullFollows],[1,1,1,3,100,2,30,3]);
assert.deepEqual([a.afterGrip,a.afterDefense,a.fullAfterGrip,a.fullAfterDefense],[1,1,2,2]);
assert.equal(a.excess,0);
assert.equal(play([1,2,2],[1.2,0,6],[1.4,0,3]).triple,0);
assert.equal(play([1,2,2],[1.35,0,3]).burst,0);
assert.equal(play([2,2,0,'parry'],[2.2,0,3]).afterDefense,1);
assert.equal(play([2,2,0,'parry'],[2.2,2,3]).afterDefense,0);
assert.ok(Math.abs(distinct([2,2],2)-4/6)<1e-12);
assert.ok(Math.abs(distinct([3,1],3)-3/4)<1e-12);
assert.equal(distinct([3],2),0);assert.equal(distinct([3,1],4),1);
console.log('Pack hit windows, roles, health ceiling and random order comparison passed');
