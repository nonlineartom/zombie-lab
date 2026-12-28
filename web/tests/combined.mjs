// Live policies together, from reset, under the same options as Full chase.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
const asset=file=>readFile(new URL('../public/'+file,import.meta.url),'utf8');
const [mj,assets,student]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f)),asset('student.json').then(JSON.parse)]);
const h=new Horde(mj,assets,972,undefined,true,0,true,student,true,true,{autoDefense:true});
try{
  assert.ok(h.fight&&h.defense&&h.attention&&h.footing&&h.variety&&h.student);
  const run=seed=>{
    h.reset(seed);
    const {data,sims}=h.pack;
    assert.equal(h.fight.stats().hp,100);
    assert.equal(h.student.stats().decisions,0);
    const events=[],actions=[];
    let last;
    for(let j=0;j<800;j++){
      h.tick();
      const s=h.student.stats(),f=h.fight.stats();
      assert.ok(!s.failed&&s.eligible===6&&s.active<=s.eligible);
      assert.ok(f.hp>=0&&f.hp<=100&&f.hp===Math.max(0,100-f.damage));
      if(h.fight.buttonHeld)actions.push([h.time,f.guard>0?'Q':'E']);
      if(f.event&&f.event!==last){
        assert.ok(f.event.i>=0&&f.event.i<11&&f.event.t<=h.time+.0001);
        events.push([f.event.t,f.event.i,f.event.kind,f.event.damage]);last=f.event;
      }
    }
    const s=h.student.stats(),f=h.fight.stats();
    assert.ok(s.decisions===8800&&s.compact>0&&s.compact<s.decisions&&s.switches>0);
    assert.ok(data.qpos.every(Number.isFinite)&&data.qvel.every(Number.isFinite));
    assert.equal(sims[0].warningCount(),0);
    console.log({seed,events:events.length,actions,damage:f.damage,reached:h.reached.size,compact:s.compact,switches:s.switches});
    return {events,actions,s,pose:data.qpos.slice()};
  };
  const first=run(972);
  assert.ok(['Q','E'].every(key=>first.actions.some(a=>a[1]===key)));
  run(7);
  assert.deepEqual(run(972),first,'Reset leaked hidden state across chases');
}finally{h.dispose()}
