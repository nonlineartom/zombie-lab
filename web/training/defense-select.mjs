// Select among frozen checkpoints on fresh paired validation starts. Match
// contact opportunities at lower and higher relative player speeds and
// include a short validation in the live eleven-rig yard.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pool,summarize} from './defense-lab.mjs';
const [name='chosen',...dirs]=process.argv.slice(2);
const out=new URL('../../evidence/defense/'+name+'/',import.meta.url);
await mkdir(out,{recursive:true});
const models=[];
for(const dir of dirs){
  const log=new URL('../../evidence/defense/'+dir+'/logs.jsonl',import.meta.url);
  const rows=(await readFile(log,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  const pool=rows.filter(r=>r.validation).sort((a,b)=>a.validation.score-b.validation.score);
  for(const r of pool.slice(0,4)){
    const {gen,validation:{weights}}=r;
    models.push({dir,gen,weights});
  }
}
const p=pool(Number(process.env.JOBS||3));
const solo=Array.from({length:88},(_,i)=>({seed:220000+i,who:i%11,seconds:3.6}));
const yard=Array.from({length:8},(_,i)=>({yard:true,seed:381+i,seconds:14,advanced:i>=4}));
try{
  for(const model of models){
    const tasks=solo.concat(yard).map(s=>({...s,weights:model.weights}));
    const rows=await p.run(tasks);
    model.solo=summarize(rows.slice(0,solo.length));
    model.yard=summarize(rows.slice(solo.length));
    model.score=model.solo.cost/solo.length+model.yard.cost/yard.length*.2;
    // The brief calls for both a timed parry and a shove. Keep competing
    // single-action solutions in the audit, but require observed successes
    // with both buttons before shipping a dual-action controller.
    model.both=[model.solo,model.yard].every(r=>r.shoves>0&&r.parries>0);
    console.log(model.dir,model.gen,model.score,model.solo.damage,model.yard.damage,model.solo.q,model.solo.e,model.yard.q,model.yard.e);
    await writeFile(new URL('comparison.json',out),JSON.stringify(models,null,2)+'\n');
  }
  models.sort((a,b)=>Number(b.both)-Number(a.both)||a.score-b.score);
  await writeFile(new URL('best.json',out),JSON.stringify(models[0],null,2)+'\n');
}finally{await p.close()}
