// Replay from reset. Compare original actions, learned terrain responses,
// pressure ablation and arm action ablation without changing any collision
// geometry, torque limits, target, starting pose, or physics settings.
import assert from 'node:assert/strict';
import {palmsLab} from './palms-lab.mjs';
import {read,save} from './palms-pool.mjs';
const [file,name,seconds='9']=process.argv.slice(2);
const input=await read(file);
const fields=['id','reference','grade','scale','width','lip','rocks','x','y','yaw','speed','seed','playerX','playerY','weights','response','push','elevated','flank','route'];
const scene=Object.fromEntries(fields.filter(k=>input[k]!==undefined).map(k=>[k,input[k]]));
scene.seconds=Number(seconds);
const lab=await palmsLab(scene);
const reports={};
function run(key,cfg={}){
  const out=lab.run({...scene,...cfg,trace:key==='full',audit:true},scene.seconds);
  const bouts=out.bouts.filter(b=>b.end-b.start>=.055-1e-8);
  const held=Math.max(0,...out.held);
  const impulse=bouts.reduce((s,b)=>s+b.verticalNs,0);
  assert.equal(out.external,0);assert.equal(out.initial,0);assert.ok(out.excess<1e-6);
  out.bouts=out.bouts.filter(b=>b.end-b.start>=.025);
  reports[key]=out;
  const data={key,held,impulse,bouts:bouts.length,...Object.fromEntries(['progress','loaded','loadedX','loadedZ','carry','vertical','deck','upright','fall','peak','hit'].map(k=>[k,out[k]]))};
  console.log(JSON.stringify(data,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
}
try{
 run('full');
 run('raw',{weights:[],response:undefined,push:undefined,flank:undefined,route:undefined});
 if(scene.flank)run('withoutFlank',{flank:undefined});
 if(scene.push)run('withoutStrongResponse',{push:undefined});
 if(scene.response)run('withoutPressure',{response:undefined,push:undefined});
 run('withoutArms',{omitArms:true});
 const repeated=lab.run({...scene,audit:true},scene.seconds);
 assert.deepEqual(repeated.end,reports.full.end);
 assert.equal(repeated.palmImpulse,reports.full.palmImpulse);
 await save(name,scene);
 await save(name+'-audit',{source:file,scene:name,reports});
}finally{lab.dispose()}
