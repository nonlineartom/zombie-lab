// Geometry and state checks. Add --live to replay seed 7 in the 6,000 world.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SwarmDetour} from '../src/swarmDetour.ts';
import {district} from '../src/district.ts';

for(const h of [false,true])for(const sign of [-1,1]){
  const observer=new SwarmDetour({x:0,y:0,w:h?6:2,d:h?2:6});
  const u=[-2,-2,-2,-6,1,-11,-2],v=[0,1,-2,2.9,1,0,4];
  const points=()=>h?[v.slice(),u.map(t=>t*sign)]:[u.map(t=>t*sign),v.slice()];
  const target=h?[4,5*sign]:[5*sign,4];
  // Reject a ray passing just outside the corner, the player's side,
  // points beyond the strip and points past either end.
  observer.reset(...points(),...target);
  assert.deepEqual(observer.member,[0,1,2]);
  const sample=()=>{
    const pair=points();
    observer.sample(Object.freeze(pair[0]),Object.freeze(pair[1]));
    assert.deepEqual(pair,points());
  };
  v[0]=3.4;v[1]=-3.4;sample();
  u[0]=u[1]=.5;u[2]=2;sample(); // Third trajectory would cut through the wall.
  assert.deepEqual([...observer.side],[1,-1,0,0,0,0,0]);
  assert.equal(observer.negative+observer.positive,0);
  u[0]=2;u[1]=-2;sample(); // The second actor turns back.
  assert.equal(observer.positive,1);assert.equal(observer.side[1],0);
  u[1]=3;sample();sample();
  assert.equal(observer.negative,1);assert.equal(observer.positive,1);
  assert.deepEqual([...observer.through],[1,1,0,0,0,0,0]);
  observer.reset(...points(),...target);
  assert.equal(observer.positive+observer.negative,0);
  assert.ok(!observer.through.some(Boolean)&&!observer.side.some(Boolean));
}

const measured=JSON.parse(await readFile(new URL('../../evidence/swarm/detour.json',import.meta.url)));
const blocks=district.filter(b=>b.kind==='container'||b.kind==='barrier');
assert.deepEqual(blocks.map(b=>b.x),measured.blockX);
const row=measured.rows.find(r=>r.seed===7);
assert.deepEqual(row.samples.at(-1)[3],[14,22]);
for(const r of measured.rows)for(let i=0;i<blocks.length;i++){
  let plus=0,minus=0;
  for(const [, ...counts] of r.samples){
    const [p,n]=counts[i];assert.ok(p>=plus&&n>=minus&&p+n<=r.initial[i]);plus=p;minus=n;
  }
}
console.log('Direction, strip, occlusion, return, single-count and reset passed.');
if(process.argv.includes('--live')){
  const {resources}=await import('../training/evaluate.mjs');
  const {Horde}=await import('../src/hordeWorld.ts');
  const {Promotion}=await import('../src/promotion.ts');
  const [mj,assets]=await resources();
  const file=s=>readFile(new URL('../public/'+s,import.meta.url));
  const bank=await file('promotion.bin');
  const bundle=[JSON.parse(await file('student.json')),...JSON.parse(await file('specialists.json'))];
  const h=new Horde(mj,assets,7,undefined,true,6000,true,bundle,true,false,{near:23,treads:true,travel:true,swarm:true,autoDefense:true});
  const pool=new Promotion(h,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
  try{
    h.reset(7);pool.reset(7);
    const f=pool.flow,views=blocks.map(b=>new SwarmDetour(b));
    assert.equal(h.cast.length,23);assert.equal(f.count,5977);
    for(const a of views)a.reset(f.x,f.y,h.player.x,h.player.y);
    assert.deepEqual(views.map(v=>v.member.length),row.initial);
    let t=0;
    for(const [seconds,...counts] of row.samples){
      while(t<seconds*50){
        h.tick();pool.step();t++;
        for(const a of views)a.sample(f.x,f.y);
      }
      assert.deepEqual(views.map(v=>[v.positive,v.negative]),counts);
      assert.equal(pool.count,0);assert.ok(h.pack.sims.every(s=>!s.warningCount()));
    }
    console.log('Seed 7 repeats all 30 container and barrier readings.');
  }finally{pool.dispose();h.dispose()}
}
