// Independent evaluation of a compact student with the existing browser simulator.
// node tests/student.mjs <checkpoint.json> [trials per body] [notes path] [mode]
// mode compare, teacher, student, hybrid. Hybrid has hysteresis, 100% teacher for falls and close encounters.
import {readFileSync,writeFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {World, TESTS} from './acceptance.mjs';
import {Policy} from '../src/policy.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {StudentSelector} from '../src/student.ts';
const [file,reps='4',out,which='compare',seed='1500']=process.argv.slice(2);
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const student=read(file);
const parent=student.meta.distillation.teacher;
assert.ok(/^[a-z0-9_]+$/.test(parent));
const teacher=read(new URL('../../bundles/'+parent+'/policy.json',import.meta.url));
assert.deepEqual(teacher.bodies,student.bodies);
const bundles={teacher,student},fast={};
const bench={};
const vector=b=>b.test_vectors.map(x=>Float32Array.from(x.obs));
for(const [name,bundle] of Object.entries(bundles)){
  const p=new Policy(bundle),runner=fast[name]=createFastPolicy(p);
  assert.notEqual(runner,p,'SIMD unavailable');
  const err=p.selfTest();
  assert.ok(err<1e-3,'student bundle is incompatible');
  const nParam=bundle.layers.reduce((s,l)=>s+l.out*(l.in+1),0);
  console.log(name,nParam,'coefficients. JS export max abs error:',err);
  bench[name]={nParam,err};
}
const quant=(a,q)=>a.slice().sort((a,b)=>a-b)[Math.floor(q*a.length)];
const med=a=>quant(a,.5),mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const inputs=vector(teacher);
const widths={teacher:[],student:[]};
for(let i=0;i<206;i++){
  for(const key of (i%2?['teacher','student']:['student','teacher'])){
    const t0=performance.now();
    for(let k=0;k<60;k++)fast[key].act(inputs[(k+i)%inputs.length]);
    if(i>=20)widths[key].push((performance.now()-t0)*1000/60);
  }
}
for(const key of ['teacher','student']){
  const x=widths[key];
  Object.assign(bench[key],{median_us:med(x),mean_us:mean(x),p95_us:quant(x,.95)});
  console.log(key,med(x).toFixed(2),'µs per body per control decision, 95th percentile',quant(x,.95).toFixed(2));
}
console.log('Median SIMD speedup',+(bench.teacher.median_us/bench.student.median_us).toFixed(3));
const rows=[];
function run(w,key,scenario,n){
  let decisions=0,approx=0,pmax=0,power=0;
  const s=w.sim;
  const select=key==='hybrid'?w.select:null;
  select?.reset();
  w.policy={act(obs){
    decisions++;
    const p=s.effort().power;pmax=Math.max(pmax,p);power+=p;
    if(select) {
      if(s.contacts.pairContacts)select.contact(0);
      return select.act(0,obs);
    }
    if(key==='student')approx++;
    return fast[key].act(obs);
  }};
  const t0=performance.now();
  let trial;
  if(scenario==='rise'){
    w.begin({n,dist:4,bearing:0});s.layDown(4,0);w.traits.apply(s);
    w.run(20,state=>state.upFor>=.25?null:{});
    trial={ok:w.upFor>=.25,seconds:w.upFor>=.25?w.t:null};
  }else if(scenario==='walk'){
    w.begin({n,dist:9,bearing:0});
    const start=w.see();let progress,at5;
    w.run(9,state=>{
      progress=start.d-state.d;
      if(at5===undefined&&state.t>=5)at5=progress;
      return state.touch?null:{yaw:state.toZ};
    });
    trial={ok:!w.falls&&progress>=(s.crawler?.75:1.5),seconds:w.t,progress,at5:at5??progress,speed:progress/w.t};
  }else{
    // Start matched PRNG streams for any test that draws before begin().
    w.begin({n,dist:4,bearing:0});
    trial=TESTS[scenario](w,n);
  }
  const ms=performance.now()-t0;
  assert.ok(s.data.qpos.every(Number.isFinite)&&s.data.qvel.every(Number.isFinite));
  assert.equal(s.warningCount(),0);
  if(select){const st=select.stats();assert.ok(!st.failed);approx=st.compact}
  rows.push({body:w.body,scenario,key,n,ok:trial.ok,elapsed:w.t,ms,decisions,approx,
    falls:w.falls,rises:w.rises,time:trial.seconds,dist:trial.progress,speed:trial.speed,pmax,power:power/decisions});
}
const groups=which==='compare'?['teacher','student']:which.split(',');
const tasks=process.env.TASKS?.split(',')??['walk','P1','C1','rise'];
const show=(label,rows)=>{
  const summary={};
  for(const task of tasks)for(const key of groups){
    const a=rows.filter(r=>r.scenario===task&&r.key===key),ts=a.filter(r=>r.ok&&r.time!==null).map(r=>r.time);
    const sum=k=>a.reduce((v,r)=>v+r[k],0);
    const item=summary[task+'/'+key]={ok:a.filter(r=>r.ok).length,n:a.length,medianS:med(ts),falls:a.filter(r=>r.falls).length,
      speed:mean(a.map(r=>r.speed)),pmax:med(a.map(r=>r.pmax)),worst:Math.max(...a.map(r=>r.pmax)),power:mean(a.map(r=>r.power)),
      approx:sum('approx')/sum('decisions'),msPerTick:sum('ms')/sum('decisions')};
    console.log(label,task,key,item.ok+'/'+item.n,'ok',task==='walk'?item.speed.toFixed(3)+'m/s':item.medianS?.toFixed(2)+'s',
      task!=='rise'?item.falls+' fell':'',item.pmax.toFixed(1)+' W/kg');
  }
  return summary;
};
for(const body of teacher.bodies){
  const w=new World(body,teacher);
  w.select=new StudentSelector([w.sim],[w.policy],student);
  assert.equal(w.select.stats().eligible,1);
  try{
    for(const task of tasks)for(let j=0;j<+reps;j++){
      for(const key of groups)run(w,key,task,j+Number(seed));
    }
  } finally {w.free()}
  show(body,rows.filter(x=>x.body===body));
}
const summary=show('All',rows);
if(out)writeFileSync(out,JSON.stringify({file,bench,summary,rows},null,1));
