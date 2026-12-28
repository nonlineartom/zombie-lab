// Candidate selection on new paired starts, separate from final testing.
import {readFile,writeFile} from 'node:fs/promises';
import {pool,rng} from './assist-lab.mjs';
import {footingWeights} from '../src/footing.ts';
const [name,which='foot,near,high,long,step-20,step-30,step-40,step-50,center,best']=process.argv.slice(2);
const out='../evidence/assists/'+name,env=process.env;
const trials=+(env.N??110),base=env.BASE??'launch',R=rng(+(env.SEED??120900)),seconds=+(env.DURATION??4.2);
const ids=env.CAST?.split(',').map(Number)??[8,4];
const candidates=await Promise.all(which.split(',').map(async path=>({path,weights:path==='-'?[]:path==='foot'?footingWeights:JSON.parse(await readFile(out+'/'+path+'.json','utf8')).weights})));
const scenes=Array.from({length:trials},()=>({ids,base,seed:Math.floor(1e8*R()),stage:R()<+(env.WIDE??.37)?'wide':env.STAGE??'line',seconds}));
const results=[],p=pool(),avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const count=(rows,field)=>rows.reduce((n,r)=>n+(r[field]>0?1:0),0);
const mean=(rows,field)=>avg(rows.map(r=>r[field]));
try{
 for(const {path,weights} of candidates){
   const rows=await p.run(scenes.map(s=>({...s,weights})));
   const t={path,base,trials,lifts:count(rows,'lifted'),sustained:rows.filter(r=>r.bestPeriod>=.2).length,viable:count(rows,'viable'),near:Math.min(...rows.map(r=>r.support.gap)),
     best:Math.max(...rows.map(r=>r.lifted)),long:Math.max(...rows.map(r=>r.bestPeriod)),
     ...Object.fromEntries(['standing','up','maxProgress','quality','aggregate','bearing','lifted','height','gap','peak','energy'].map(k=>[k,mean(rows,k)]))};
   t.score=(t.lifts+t.sustained*.4+t.viable*.4)/trials+t.bearing+1.5*t.lifted+1.6*t.maxProgress+.6*t.aggregate+.35*t.quality+.15*t.standing+.07*t.up-.024*Math.max(0,t.energy-6);
   console.log(JSON.stringify(t,(k,v)=>typeof v==='number'?+v.toFixed(5):v));
   results.push({...t,weights});
 }
 results.sort((a,b)=>b.score-a.score);
 await writeFile(out+'/selected-'+base+'.json',JSON.stringify(results[0]));
}finally{await p.close()}
