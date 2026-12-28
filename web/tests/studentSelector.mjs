// Integration probes for the optional reduced network. All motion in the
// final run below comes from MuJoCo and the deployed walking controllers.
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import { loadCast } from '../src/hordeWorld.ts';
import { Pack } from '../src/pack.ts';
import { Traits } from '../src/traits.ts';
import { Policy } from '../src/policy.ts';
import { StudentSelector } from '../src/student.ts';
import { createFastPolicy } from '../src/fastPolicy.ts';

const checkpoint=process.argv[2]||new URL('../public/student.json',import.meta.url);
const [mj,b,assets]=await Promise.all([
  loadMujoco(),readFile(checkpoint,'utf8').then(JSON.parse),
  loadCast(p=>readFile(new URL('../public/lab/'+p,import.meta.url),'utf8'))]);
const {cast,spec,manifest}=assets;
const pack=new Pack(mj,spec,cast.map(z=>({xml:z.xml,opts:z.policy.simOptions})));
const {sims}=pack;
const teachers=cast.map(z=>z.policy);
const selector=new StudentSelector(sims,teachers,b);
const student=createFastPolicy(new Policy(b));
const traits=sims.map((s,i)=>{
  const t=new Traits(teachers[i].bundle,new URLSearchParams(),manifest.characters);
  t.fit(s,cast[i].id);return t;
});
function restart(distance){
  pack.reset(distance,0,sims.map((_,i)=>({x:0,y:i*3,yaw:0})));
  traits.forEach((t,i)=>t.apply(sims[i]));
}
try {
  restart(4);
  const obs=sims[0].observe(.7,0,0).slice(),tref=teachers[0].act(obs).slice();
  assert.equal(selector.stats().eligible,6);
  assert.notDeepEqual(tref,student.act(obs));
  assert.deepEqual(selector.act(0,obs),student.act(obs));
  assert.equal(selector.stats().active,1);
  for(let i=0;i<cast.length;i++){
    const x=sims[i].observe(.7,0,0);
    const expected=teachers[i].id===b.meta.distillation.teacher?student:teachers[i];
    assert.deepEqual(selector.act(i,x),expected.act(x));
  }
  assert.equal(selector.stats().active,6);
  selector.reset();assert.equal(selector.stats().active,0);
  const activeExpected=(yes)=>{
    const x=sims[0].observe(.7,20,0);
    assert.deepEqual(selector.act(0,x),(yes?student:teachers[0]).act(x));
    assert.equal(selector.stats().active,Number(yes));
  };
  activeExpected(true);
  restart(2.5);activeExpected(true);
  restart(2.1);activeExpected(false);
  restart(2.7);activeExpected(false);
  restart(3.1);activeExpected(true);
  selector.contact(0);
  for(let j=0;j<20;j++)activeExpected(false);
  activeExpected(true);
  sims[0].groundZ=.17;activeExpected(false);
  selector.reset();restart(4);sims[0].out=.8;activeExpected(false);
  selector.reset();restart(4);const turning=sims[0].observe(.7);
  turning[7]=2;
  assert.deepEqual(selector.act(0,turning),teachers[0].act(turning));
  const invalid=[undefined,{}, {...b,meta:{}},{...b,obs_dim:2},{...b,test_vectors:[]},
    {...b,obs_mean:b.obs_mean.map((x,i)=>i===43?4:x)},
    {...b,test_vectors:b.test_vectors.map(v=>({...v,action:v.action.map(x=>x+.2)}))}];
  for(const x of invalid){
    const bad=new StudentSelector(sims,teachers,x);
    assert.deepEqual(bad.act(0,obs),tref);
    assert.equal(bad.stats().failed,!!x);
    assert.equal(bad.stats().active,0);
  }
  console.log('Six eligible, five specialists on their own policies. Distance hysteresis, contact, terrain, stun, turning, absent/corrupt model fallbacks passed.');

  function walk(compact){
    restart(30);selector.reset();
    const timings=[],onlyNet=[];
    const engines=teachers.map(createFastPolicy);
    const dt=spec.control_dt, poses=sims.map(()=>false);
    const steps=Number(process.env.TICKS??350);
    for(let k=0;k<steps;k++){
      const t0=performance.now();
      for(let i=0;i<sims.length;i++){
        const s=sims[i],ob=s.observe(traits[i].values.speed,18,i*3);
        const act=compact?selector.act(i,ob):engines[i].act(ob);
        s.setAction(act);
        if(k>25&&s.posture().low)poses[i]=true;
      }
      const t1=performance.now();
      for(let j=0;j<spec.substeps;j++)pack.step(0,0,spec.player.walk_force_cap);
      if(k>40){timings.push(performance.now()-t0);onlyNet.push(t1-t0)}
    }
    const med=a=>a.sort((x,y)=>x-y)[a.length>>1];
    assert.equal(sims[0].warningCount(),0);
    assert.ok(pack.data.qpos.every(Number.isFinite));
    const st=selector.stats();
    console.log(JSON.stringify({mode:compact?'hybrid':'teacher',controlMs:med(onlyNet),fullTickMs:med(timings),
      seconds:dt*steps,falls:poses.filter(Boolean).length,dist:sims.map(s=>+s.pelvisPos()[0].toFixed(2)),...st}));
  }
  for(const flag of [false,true,true,false])walk(flag);
} finally {pack.dispose()}
