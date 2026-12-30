// The complete controller in the actual freight yard. Compare the same
// fast persona with and without its second gait. Split flat chases from
// ramp approaches. Count falls before reaching the player separately.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {loadCast,Horde} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {groundZ} from '../src/arena.ts';
import {random} from './interaction-rollout.mjs';
import {mean,differences,rounded} from './matched.mjs';
const [out,count='16',first='22500401',...paths]=process.argv.slice(2);
const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
const [mj,assets,student]=await Promise.all([
  loadMujoco(),loadCast(f=>asset('lab/'+f),true),asset('student.json').then(JSON.parse),
]);
const settings={mix:'fast',shuffle:0,quiet:false};
const candidates={standard:undefined};
for(const f of paths){
  const b=JSON.parse(await readFile(f,'utf8'));
  assert.equal(b.policy_id,'hunt_dash');
  const label=Math.round(b.meta.train_steps/1e6)+'M@'+b.speed_cmd;
  assert.ok(!(label in candidates));
  candidates[label]=b;
}
const labels=Object.keys(candidates);
assert.ok(labels.length>1);
const rigs=assets.cast.filter(c=>c.policy.id==='cast2_people5');
assert.equal(rigs.length,5);
const rows=[];
for(const [j,rig] of rigs.entries()){
  const worlds=Object.entries(candidates).map(([label,dash])=>{
    // Freeze the close attack used during checkpoint selection.
    const hunt={...liveHunt(settings,undefined,dash),styles:undefined,pincer:undefined};
    return {label,h:new Horde(mj,{...assets,cast:[rig]},0,undefined,true,0,true,student,true,true,
      {hunt,scheduledTouch:true})};
  });
  try{
    for(let k=0;k<+count;k++){
      const seed=+first+1000*j+k,rng=random(seed);
      const ramp=k%2===0,reverse=(k&2)!==0,mobile=(k&4)!==0;
      const behind=reverse?-1:1;
      const px=ramp?(reverse?1.62:3.18):(-4.12+.37*rng()),py=(rng()-.5)*.34;
      const x=ramp?(reverse?6.09:-1.66):(-9.22+.45*rng()),y=(rng()-.5)*.43;
      const yaw=Math.atan2(py-y,px-x)+.54*(rng()-.5);
      const dir=rng()<.5?-1:1;
      const spawns=[{x,y,yaw,z:groundZ(x,y)}];
      const row={seed,id:rig.id,ramp,reverse,mobile};
      const dx=ramp?(mobile?behind*.29:0):0,vy=mobile?dir*(ramp?.28:.68):0;
      let initial,traits;
      for(const {h,label} of worlds){
        const p=h.player,a=h.actors[0],s=h.pack.sims[0];
        h.reset(seed);
        h.pack.reset(px,py,spawns,groundZ(px,py));h.traits[0].apply(s);h.sense();
        assert.ok(!h.overlapAtRest());
        initial??=h.pack.data.qpos.slice();traits??={...h.traits[0].values};
        assert.deepEqual(initial,h.pack.data.qpos);assert.deepEqual(h.traits[0].values,traits);
        assert.equal(h.hunt.roles[0],1);
        if(h.rush)assert.ok(h.rush.capable[0]);
        let advance=0,arrival=10,pressure=0,up=0,farFalls=0,falls=0,open=0,power=0,relief=0;
        for(let t=0;t<500;t++){
          const was=a.up;
          h.tick({vx:t<180?dx:0,vy:vy*Math.sin(t*.029+.47)});
          const x=p.x-a.x,y=p.y-a.y,r=Math.max(.001,Math.hypot(x,y));
          if(t<150)advance+=(a.vx*x+a.vy*y)/r;
          if(r<1.50&&a.up)arrival=Math.min(arrival,h.time);
          if(was&&!a.up){falls++;farFalls+=+(r>2.25)}
          pressure+=+(r<2.25&&a.up);up+=+a.up;
          if(ramp&&t%10===0)relief=Math.max(relief,...s.felt.map(Math.abs));
          open+=h.rush?.blend[0]??0;
          power+=s.effort().power;
        }
        const m=h.fight.measure;
        assert.equal(s.warningCount(),0);assert.ok(h.pack.data.qpos.every(Number.isFinite));
        assert.ok(m.hands<=m.handContacts&&m.mouths<=m.mouthContacts&&m.maxForce<=650.001);
        row[label]={advance:advance/150,arrival,reached:+(arrival<10),hit:+(m.damage>0),damage:m.damage,
          pressure:pressure/500,upright:up/500,falls,farFalls,gate:open/500,power:power/500,relief};
      }
      rows.push(row);
    }
    console.log(rig.id,rows.length);
  }finally{for(const {h} of worlds)h.dispose()}
}
const fields=f=>Object.fromEntries(Object.keys(rows[0].standard).map(k=>[k,f(k)]));
const compare=rs=>Object.fromEntries(labels.map(label=>{
  const summary=fields(k=>mean(rs.map(r=>r[label][k])));
  return [label,{summary,...(label==='standard'?{}:{paired:differences(rs,
    fields(k=>r=>r[label][k]-r.standard[k]))})}];
}));
const all=compare(rows),flat=compare(rows.filter(r=>!r.ramp)),ramp=compare(rows.filter(r=>r.ramp));
for(const name of labels)console.log(name,JSON.stringify(all[name].summary,rounded));
assert.ok(ramp.standard.summary.relief>.05);
await writeFile(out,JSON.stringify({first:+first,n:rows.length,all,flat,ramp,rows},rounded)+'\n');
