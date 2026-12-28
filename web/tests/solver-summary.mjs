// Summarise checked-in raw samples without launching a simulator.
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const read=name=>readFileSync(new URL('../../evidence/solver/'+name,import.meta.url),'utf8').trim();
const jsonl=name=>read(name+'.jsonl').split('\n').filter(Boolean).map(s=>JSON.parse(s));
const cross=jsonl('crossover-worker'),parity=jsonl('parity-worker'),cg=jsonl('cg');
assert.equal(parity.length,8);
assert.equal(cg.length,13);
assert.ok(cross.every(r=>r.method==='scheduledTouch'));
const sum=a=>a.reduce((s,x)=>s+x,0),mean=a=>sum(a)/a.length;
const q=(a,r)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*r)-1];
function measure(rows){
 const cpu=key=>rows.map(r=>r[key].cpu);
 const wall=key=>rows.flatMap(r=>r[key].frame);
 const pair=key=>rows.map(r=>100*(1-r.fast[key]/r.ref[key]));
 const stats=key=>({cpu:mean(cpu(key)),wall:mean(wall(key)),wall50:q(wall(key),.5),wall95:q(wall(key),.95),wall99:q(wall(key),.99),over20:wall(key).filter(x=>x>20).length});
 return {ticks:10*rows.length,ncon:mean(rows.flatMap(r=>r.ref.contacts)),ref:stats('ref'),fast:stats('fast'),
   cpuSavedPct:100*(1-sum(cpu('fast'))/sum(cpu('ref'))),wallSavedPct:100*(1-sum(wall('fast'))/sum(wall('ref'))),
   medianBlockCpuSavedPct:q(pair('cpu'),.5),medianBlockWallSavedPct:q(pair('wall'),.5),
   blocksFaster:pair('cpu').filter(x=>x>0).length,blocks:rows.length};
}
const timings={};
for(const n of [11,17,23]){
 const same=cross.filter(x=>x.n===n),rows=same.flatMap(r=>r.rows);
 assert.equal(same.length,4);assert.equal(rows.length,320);
 timings[n]={};
 for(const phase of ['approach','turn','jam','all'])timings[n][phase]=measure(rows.filter(r=>phase==='all'||r.phase===phase));
 timings[n].seedCpuSavedPct=Object.fromEntries(same.map(s=>[s.seed,measure(s.rows).cpuSavedPct]));
}
const totals=Object.fromEntries(['steps','slots','sensors','positiveContacts','bodyContacts','playerContacts','fell','recovered','warnings'].map(k=>[k,sum(parity.map(r=>r[k]))]));
const cases=cg.map(({newton:a,cg12:b},i)=>{
 const recorded=parity.find(r=>r.seed===a.seed&&r.mode===a.mode&&r.near===a.near);
 if(i<7) assert.ok(recorded,'Missing Newton reference');
 if(recorded){
   for(const key of ['near','seed','mode','steps','bodyContacts','playerContacts','fell','recovered','reached','peakMomentum','walkMetres','upright','penetration','impulse','combat','onPlatform']){
     assert.deepEqual(a[key],recorded[key],[i,key].join('/'));
   }
 }
 return {n:a.near,seed:a.seed,mode:a.mode,cpuSavedPct:100*(1-b.cpu.mean/a.cpu.mean),
   lateCpuSavedPct:100*(1-b.last5cpu.mean/a.last5cpu.mean),
   fall:[a.fell,b.fell],recovery:[a.recovered,b.recovered],upright:[a.upright.mean,b.upright.mean],
   walk:[a.walkMetres.mean,b.walkMetres.mean],reached:[a.reached,b.reached],
   maxDepthMm:[a.penetration?.max*1000,b.penetration?.max*1000],firstTouch:[a.first,b.first],
   damage:[a.combat?.damage,b.combat?.damage],lift:[a.onPlatform?.t,b.onPlatform?.t],warnings:[a.warnings,b.warnings]};
});
const solver=Object.fromEntries(['newton','cg12'].map(key=>{
 const rows=cg.map(c=>c[key]),total=k=>sum(rows.map(r=>r[k]));
 return [key,{n:rows.length,steps:total('steps'),warnings:total('warnings'),fell:total('fell'),recovered:total('recovered'),
   bodyContacts:total('bodyContacts'),playerContacts:total('playerContacts'),reached:total('reached'),
   meanUpright:mean(rows.map(r=>r.upright.mean)),meanWalk:mean(rows.map(r=>r.walkMetres.mean)),
   maxBodyDepthMm:1000*Math.max(...rows.map(r=>r.penetration?.max??0)),
   maxAllDepthMm:1000*Math.max(...rows.map(r=>r.allPenetration?.max??0)),
   peakMomentum:Math.max(...rows.map(r=>r.peakMomentum)),peakImpulse:Math.max(...rows.map(r=>r.impulse?.max??0)),
   damage:sum(rows.map(r=>r.combat?.damage??0)),latches:sum(rows.map(r=>r.combat?.latches??0)),
   parries:sum(rows.map(r=>r.combat?.parries??0)),assisted:rows.filter(r=>r.onPlatform?.t).length}];
}));
console.log(JSON.stringify({env:cross[0].env,timings,totals,cases,solver},(k,v)=>typeof v==='number'?+v.toPrecision(6):v,2));
