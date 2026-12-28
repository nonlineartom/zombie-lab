// npm run sync before first use. A full MuJoCo run of the same controllers, arena and planner as the browser.
import loadMujoco from '@mujoco/mujoco';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadCast,Horde} from '../src/hordeWorld.ts';
const [mj,assets]=await Promise.all([loadMujoco(),loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'))]);
const seconds=Number(process.argv[2]||30);
const runs=(process.argv[3]||'42').split(',').map(Number);
const h=new Horde(mj,assets,runs[0]);
const {pack,actors}=h;
assert.equal(h.binding().rigs.length,11);
const names=i=>actors[i].id;
for(const seed of runs){
  h.reset(seed,!!process.env.SCATTER);
  const t0=performance.now(),d=pack.data;
  let high=0,travel=0,falls=0,stood=0;
  const on=actors.map(a=>a.up);
  const zone=new Set();
  let load;
  for(let k=0;k<seconds*50;k++) {
    const {x,y}=h.player;
    h.tick();
    travel+=Math.hypot(x-h.player.x,y-h.player.y);
    zone.add(Math.floor(h.player.x/2)+','+Math.floor(h.player.y/2));
    high=Math.max(high,d.xpos[3*pack.sims[0].playerBody+2]);
    for(let i=0;i<actors.length;i++){
      const a=actors[i];
      assert.ok(Math.abs(a.x)<10.5 && Math.abs(a.y)<8.5);
      if(!a.crawler && a.up!==on[i]) {if(on[i]) falls++;else stood++;on[i]=a.up}
    }
    if(k%50===49 && process.env.VERBOSE) console.log(h.time,...[h.player.x,h.player.y].map(v=>v.toFixed(2)),h.frame().upright,h.reached.size,h.loads,h.novelty.toFixed(2),actors.map(a=>[a.x,a.y].map(v=>v.toFixed(1)).join(',')).join(' '));
    if(load!==h.lastLoad && h.lastLoad) {
      load=h.lastLoad;
      if(process.env.VERBOSE)console.log('support',load.time,names(load.top),names(load.bottom),load.load.toFixed(2));
    }
  }
  if(process.argv.includes('--check')){
    // Regression fixtures. The other observed contacts in these runs were side loads.
    const over={7:['lanky_stalker'],8:['hoodie_teen'],27:[],81:['farmer']};
    assert.deepEqual(h.climbs.map(c=>names(c.top)),over[seed]);
    for(const c of h.climbs){assert.equal(names(c.bottom),seed===81?'lanky_stalker':'legless');assert.ok(c.load>=.25)}
    assert.ok(h.reached.size>=1 && h.pairs.size>=10 && h.novelty>0);
    assert.ok(travel>8 && high>.28 && zone.size>=5 && h.crossedRamp.size>=1);
  }
  assert.equal(pack.sims[0].warningCount(),0);
  assert.ok(Math.abs(d.time-seconds)<1e-6);
  assert.ok(d.qpos.every(Number.isFinite) && d.qvel.every(Number.isFinite));
  assert.ok(d.xfrc_applied.every(x=>x===0) && d.qfrc_applied.every(x=>x===0));
  console.log(JSON.stringify({seed,seconds,wall:+((performance.now()-t0)/1000).toFixed(2),travel:+travel.toFixed(1),zones:zone.size,height:+high.toFixed(2),ramp:h.crossedRamp.size,contacts:h.contacts,reached:[...h.reached].map(names),pairs:h.pairs.size,falls,stood,loads:h.loads,novelty:+h.novelty.toFixed(2),climbs:h.climbs.map(c=>[c.time,names(c.top),names(c.bottom),+c.load.toFixed(2)])}));
}
h.dispose();
