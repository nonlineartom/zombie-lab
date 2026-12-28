// The optional reduced policies must never cross between two rigs sharing
// a motor count. Verify routing and degradation against the released assets.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resources} from '../training/evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {StudentSelector} from '../src/student.ts';
import {Policy} from '../src/policy.ts';

const read=name=>readFile(new URL('../public/'+name+'.json',import.meta.url),'utf8').then(JSON.parse);
const [[mj,assets],family,specialists]=await Promise.all([resources(),read('student'),read('specialists')]);
assert.ok(specialists.length>=3);
const list=[family,...specialists],byId=new Map(list.map(b=>[b.meta.distillation.teacher,new Policy(b)]));
assert.equal(byId.size,list.length);
const h=new Horde(mj,assets,7,undefined,true,1000,true,list,true,false,{autoDefense:true,near:23,travel:true,scheduledTouch:true});
const {pack,student}=h,{sims,data}=pack,policies=h.cast.map(z=>z.policy),total=18+specialists.length;
const bits=(s,i)=>!!(s.stats().mask&(1<<i));
function place(which,distance){
  pack.reset(distance,0,sims.map((_,i)=>({x:0,y:3*(i-which),yaw:0})));
  h.traits.forEach((t,i)=>t.apply(sims[i]));
}
try{
  assert.equal(student.stats().eligible,total);
  for(const [i,s] of sims.entries()){
    const full=policies[i],lite=byId.get(full.id);
    const enter=full.id==='family_preview'||s.crawler?3:4;
    const probe=(distance,expect)=>{
      place(i,distance);
      // Feed an unrelated, far waypoint while the real player approaches.
      const obs=s.observe(.5,15,0),want=lite&&expect;
      const result=student.act(i,obs);
      assert.equal(bits(student,i),!!want,h.cast[i].id+' '+distance);
      assert.deepEqual(result,(want?lite:full).act(obs));
    };
    student.reset();
    probe(enter-.1,false);probe(enter+.1,true);
    probe(enter-.7,true);probe(enter-.9,false);
    probe(enter+.1,true);
    student.contact(i);
    const obs=s.observe(.5,15,0);
    for(let k=0;k<20;k++)assert.deepEqual(student.act(i,obs),full.act(obs));
    probe(enter+.1,true);
  }
  // Deliberately corrupt one export's provenance. Only this rig falls back.
  const [first,...rest]=specialists;
  const wrong=structuredClone(first);
  wrong.meta.teacher_exported='earlier';
  const mixed=new StudentSelector(sims,policies,[wrong,...rest,family,family]);
  assert.ok(mixed.stats().failed);
  assert.equal(mixed.stats().eligible,total-1);
  const lost=policies.findIndex(p=>p.id===first.meta.distillation.teacher);
  place(lost,8);
  const obs=sims[lost].observe(.48,12,0);
  assert.deepEqual(mixed.act(lost,obs),policies[lost].act(obs));
  assert.equal(bits(mixed,lost),false);
  assert.ok(new StudentSelector(sims,policies,[family,...rest]).stats().eligible===total-1);
  // Compare the measured and unmeasured paths from the same start.
  const play=profile=>{
    h.reset(7);
    const cost={ticks:0,worker:0,neural:0,solve:0,crowd:0,over:0};
    let seen=0;
    for(let k=0;k<200;k++){
      h.tick(null,profile?cost:undefined);
      const s=student.stats();
      assert.ok(!s.failed&&s.eligible===total);
      seen|=s.mask;
    }
    if(profile)assert.ok(cost.neural>0&&cost.solve>0);
    assert.equal(sims[0].warningCount(),0);
    assert.ok(data.qpos.every(Number.isFinite));
    assert.equal(student.stats().decisions,23*200);
    assert.ok(student.stats().compact>0&&student.stats().compact<student.stats().decisions);
    assert.ok(student.stats().switches>0);
    return {seen,frame:h.frame(),vel:data.qvel.slice()};
  };
  const normal=play(false);assert.deepEqual(play(true),normal);
  console.log('Specialist routing, independent fallback and measured simulation parity passed.',normal.frame.student);
}finally{h.dispose()}
