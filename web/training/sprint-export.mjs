// Re-solve from rest, verify the selected stride, and write *only* sampled
// world transforms. There is no pose fitting, grounding or loop editing here.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {evaluate} from './sprint-cycle.mjs';
import {root,read,save} from './sprint-lab.mjs';
import {createHash} from 'node:crypto';
const [mode,...sources]=process.argv.slice(2),verify=mode==='--check',preview=mode==='--preview';
assert(verify||preview||mode==='--install');
const source=verify?await read('published'):await Promise.all(sources.map(read));
const table=Array(11).fill(0),data=[91,1,source.length],metrics=[];
assert(source.length>0);
for(const row of source){
  const {cfg,opts,weights}=row,{rig}=cfg;
  assert(!table[rig]);
  const {trial,lab,X,Q}=await evaluate(cfg,opts),{s,m,height}=lab;
  const dt=m.opt.timestep,sub=s.substeps,step=s.step.bind(s),samples=[];
  s.step=(...args)=>{
    step(...args);
    const {load,rub}=s.scanContacts();
    const {head,up,low}=s.posture();
    samples.push({L:height(0),R:height(1),load:[...load],rub:rub[0]+rub[1],power:s.effort().power,up,low,
      head:head/s.restHead,hips:lab.d.qpos[s.rootQ+2]/s.restPelvis,upright:s.pelvisR()[8]});
  };
  const {cycle,run}=trial(weights);
  assert.deepEqual(cycle,row.cycle);
  assert.deepEqual(run,row.run);
  const {a,b,dx,dy}=cycle,n=b-a,N=15;
  assert(Math.abs(sub*dt-.02)<1e-9);
  data.push(rig,N,n,sub*dt,dx,dy);
  for(let k=a;k<=b;k++)data.push(...X.subarray(45*k,45*k+45),...Q.subarray(60*k,60*k+60));
  // A full walk loop on rig 5 spans two gait cycles. Preserve its existing
  // phase convention while storing a single complete run in the new bank.
  table[rig]=Math.hypot(Math.fround(dx),Math.fround(dy))*(rig===5?2:1);
  const frames=samples.slice((a+1)*sub-1,(b+1)*sub-1),flights=[];
  let air=null;
  for(const [i,f] of frames.entries()){
    // The lab's standing indicator also tests head height and can turn off
    // on a stooped runner. Report that separately from support and falls.
    assert(!f.low&&f.hips>.72&&f.upright>.7,'Pelvis supported upright throughout stride');
    assert(!f.load.slice(2).some(x=>x>1),'Feet are the only support');
    const gap=Math.min(f.L,f.R),flying=gap>0&&f.load[0]+f.load[1]<=1e-6;
    if(!flying){air=null;continue}
    if(!air){air={start:i*dt,length:0,peak:0,clear:0};flights.push(air)}
    air.length+=dt;air.peak=Math.max(air.peak,gap);if(gap>=.005)air.clear+=dt;
  }
  const mean=fn=>frames.reduce((a,f)=>a+fn(f),0)/frames.length;
  const max=fn=>Math.max(...frames.map(fn));
  const min=fn=>Math.min(...frames.map(fn));
  if(!preview){
    assert(flights.filter(f=>f.peak>=.009&&f.length>=.02).length===2);
    assert(cycle.pace>=1.8&&cycle.pace<=2.55);
    assert(cycle.rms<.08&&cycle.feet<.08);
  }
  const key={rig,body:lab.z.id,n,dt:sub*dt,stride:cycle.stride,speed:cycle.pace,table:table[rig],flights,
    posture:{minHead:min(f=>f.head),minHips:min(f=>f.hips),minPelvisZ:min(f=>f.upright),standing:mean(f=>+f.up)},
    swing:[max(f=>f.L),max(f=>f.R)],support:[0,1].map(i=>mean(f=>f.load[i]>5?1:0)),
    sink:max(f=>-Math.min(f.L,f.R)),peakBW:max(f=>f.load[0]+f.load[1])/(9.81*s.totalMass),
    power:mean(f=>f.power),rub:mean(f=>f.rub)/s.totalMass,
    seam:{rms:cycle.rms,max:cycle.max,feet:cycle.feet,v:cycle.v,angle:cycle.angle}};
  metrics.push(key);
  console.log(JSON.stringify(key,(_,x)=>typeof x==='number'?+x.toFixed(5):x));
}
const bin=Buffer.from(Float32Array.from(data).buffer);
const report={sha256:createHash('sha256').update(bin).digest('hex'),metrics};
const code='// Travel per full walk-phase period, including two running strides on rig 5.\n'+
  'export const sprintStrides:number[]='+JSON.stringify(table)+';\n';
if(preview){
  await writeFile(new URL('preview.bin',root),bin);
  await save('preview',table);
}else{
  const dest=new URL('../public/sprint.bin',import.meta.url),ts=new URL('../src/sprintStrides.ts',import.meta.url);
  if(verify){
    assert.deepEqual(bin,await readFile(dest));
    assert.equal(code,await readFile(ts,'utf8'));
    assert.deepEqual(report,await read('report'));
    console.log('Verified exact solver replay, stride metadata and 200 Hz support measurements.');
  }else{
    await save('published',source);
    await save('report',report);
    await writeFile(dest,bin);
    await writeFile(ts,code);
  }
}
