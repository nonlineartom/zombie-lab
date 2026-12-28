// Verify an active-horde experiment from a fresh reset, with the trained
// walker, the same walker before training, and ablations of the arm motors.
import {teamLab} from './teen-field-learn.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {handFeatures} from '../src/handSupport.ts';
import assert from 'node:assert/strict';
const root=new URL('../../evidence/reach/',import.meta.url);
const [name,arg='{}']=process.argv.slice(2),src=JSON.parse(await readFile(new URL(name+'.json',root)));
const {seconds=8,trace=false,seed=src.cfg.seed,modes=['learned','original','armsOff']}=JSON.parse(arg);
const rows=[];
for(const mode of modes){
  const mask=arr=>arr.map((v,i)=>mode==='original'||mode==='armsOff'&&i<4*handFeatures?0:v);
  const cfg={...src.cfg,solo:mode==='solo',pre:src.cfg.pre.map(o=>({...o,weights:mask(o.weights)}))};
  const lab=await teamLab(cfg),{h,s,who}=lab,{pack}=h;
  try{
    const data=pack.data,model=pack.model,step=pack.step.bind(pack);
    let ticks=0,external=0,excess=0,maxN=0;
    const readings=[];
    pack.step=(...args)=>{
      step(...args);ticks++;
      assert.ok(data.xfrc_applied.every(v=>v===0)&&data.qfrc_applied.every(v=>v===0));
      const f=data.actuator_force,limits=model.actuator_forcerange;
      for(let k=0;k<model.nu-2;k++)excess=Math.max(excess,f[k]-limits[2*k+1],limits[2*k]-f[k]);
      maxN=Math.max(maxN,data.ncon);
    };
    const tick=h.tick.bind(h);
    if(trace)h.tick=(...args)=>{tick(...args);if(h.ticks%5===0)readings.push(lab.probes())};
    const weights=mask(src.weights);
    if(mode==='learned'&&seed===src.cfg.seed){
      lab.reset(weights,seed);
      assert.deepEqual(JSON.parse(JSON.stringify(lab.roll(src.opts.seconds))),src.result,'Published trial does not match fresh start');
    }
    ticks=0;readings.length=0;
    lab.reset(weights,seed);
    const a=lab.roll(seconds,false);
    assert.ok(ticks===seconds*200&&excess<1e-6&&h.cast[who].id==='hoodie_teen');
    const report={name,mode,seed,seconds,external,excess,ticks,maxN,standing:s.posture().up,
      teen:who,total:h.cast.length,result:a,...(trace?{readings}:{})};
    rows.push(report);
    console.log(mode,'height',a.peak.toFixed(3),'supported',a.loaded.toFixed(3),'held',a.span.toFixed(3),'strict',a.strict.toFixed(3),
      'bodies',a.on.join('/'),'hand gap',a.minGap.toFixed(3),'hit',a.hit.toFixed(3),'upright',s.posture().up);
  }finally{h.dispose()}
}
await writeFile(new URL(name+'-check.json',root),JSON.stringify(rows));
