// Verify the published control comparisons independently of the search
// objective. "Success" here means a supported upright hold of at least .4 s.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const read=async f=>JSON.parse(await readFile(new URL('../../evidence/reach/'+f+'.json',import.meta.url)));
const amps=[.0002,.002,.02,.06];
for(const take of ['first-teen','mount51','grasp55','high57']){
  const {cfg}=await read(take);
  assert.equal(cfg.active,5);
  const controls=await read(take+'-controls');
  const starts=(await Promise.all([0,1,2].map(i=>read(take+'-starts-'+i)))).flat();
  for(const row of [...controls,...starts]){
    assert.equal(row.source,take);
    assert.equal(row.box,cfg.height);
    assert.ok(row.external===0&&row.motorExcess===0&&row.passive===0);
    assert.ok(row.held>=0&&row.held<=11&&row.powered<=row.active+.00001);
  }
  const held=Object.fromEntries(controls.map(r=>[r.mode,r.held]));
  assert.ok(held.trained>=3&&held.bare===0&&held.original===0);
  assert.equal(controls.length,5);
  const outcomes=amps.map(amp=>{
    const rows=starts.filter(r=>r.amp===amp);
    assert.equal(rows.length,24);
    for(const r of rows){
      assert.ok(r.mode==='trained'&&Math.max(Math.abs(r.x),Math.abs(r.y))<=amp);
      assert.ok(Math.abs(r.yaw)<=.37*amp+.000005);
    }
    return rows.filter(r=>r.held>=.4).length;
  });
  console.log(JSON.stringify({take,cm:cfg.height*100,held,variations:starts.length,
    heldByAmplitude:outcomes,heldAndReached:starts.filter(r=>r.held>=.4&&r.hit).length}));
}
