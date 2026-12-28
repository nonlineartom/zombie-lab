// Paired, uninterrupted rollouts. No best-seed filtering. Keep the unit of
// observation a whole start: several supported walkers still mean one lift.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {footingWeights,footingSize} from '../src/footing.ts';
import {pool,rng} from './assist-lab.mjs';
import {aligned} from './assist-strata.mjs';

const [name,options='-,foot,foot1/center,pressure1/center']=process.argv.slice(2),E=process.env;
const root='../evidence/assists/',out=root+name;
const explicit=E.SEEDS?.split(',').map(Number);
const n=explicit?.length??+(E.N??72),seed=+(E.SEED??740002),seconds=+(E.DURATION??7.5),base=E.BASE??'launch';
const rand=rng(seed),stages=(E.STAGES??'field').split(',');
const ids=E.CAST==='all'||!E.CAST?Array.from({length:11},(_,i)=>i):E.CAST.split(',').map(Number);
const stratum=E.ALIGNED?await aligned(n,seed):null;
if(stratum)assert.ok(ids.length===11&&stages.length===1&&stages[0]==='field');
const scene=i=>({seed:E.PLAIN?seed+i:Math.floor(1e8*rand()),stage:stages[Math.floor(rand()*stages.length)],ids,base,seconds});
const scenes=Array.from({length:n},(_,i)=>scene(i));
if(explicit){
 assert.ok(!stratum&&explicit.every(Number.isInteger));
 scenes.forEach((s,j)=>s.seed=explicit[j]);
}
if(stratum)scenes.forEach((s,j)=>s.seed=stratum.chosen[j].seed);
const alternatives=await Promise.all(options.split(',').map(async key=>{
  const w=key==='-'?[]:key==='foot'?footingWeights:JSON.parse(await readFile(root+key.replace(/^bare\//,'')+'.json','utf8')).weights;
  const weights=key.startsWith('bare/')?w.map((x,j)=>j<footingSize?0:x):w;
  return {key,weights};
}));
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sum=(a,where)=>a.reduce((s,x)=>s+Number(where(x)),0);
const max=(a,value)=>a.reduce((s,x)=>Math.max(s,value(x)),-Infinity);
const event=t=>t.lifted>0;
const credit=t=>t.reached&&(t.launch||t.assisted);
// Two-sided sign test over paired discordances. No independence assumption
// about the observations at different frames of one launch.
function compare(cur,ref,where){
  const pos=sum(cur.map((t,j)=>+where(t)-where(ref[j])),x=>x>0);
  const neg=sum(cur.map((t,j)=>+where(t)-where(ref[j])),x=>x<0);
  let tail=1,term=1;
  for(let j=1;j<=Math.min(pos,neg);j++)tail+=term=term*(pos+neg-j+1)/j;
  return {pos,neg,p:Math.min(1,tail*2**(1-pos-neg))};
}
function metrics(key,rows,ref){
 const m={key,n:rows.length,lifts:sum(rows,event),viable:sum(rows,t=>!!t.viable),hold:sum(rows,t=>t.bestPeriod>=.2),hits:sum(rows,t=>t.reached),credit:sum(rows,credit),
   best:max(rows,t=>t.lifted),longest:max(rows,t=>t.bestPeriod),near:Math.min(...rows.map(t=>t.support.gap)),
   ...Object.fromEntries(['quality','aggregate','pressure','maxProgress','standing','energy','peak','bearing','lifted','gap','height'].map(k=>[k,avg(rows.map(t=>t[k]))]))};
 if(ref){
   rows.forEach((t,j)=>assert.deepEqual(t.init,ref[j].init));
   m.sign=compare(rows,ref,event);m.held=compare(rows,ref,t=>t.bestPeriod>=.2);
 }
 return m;
}
const p=pool(),totals=[],fmt=(k,v)=>typeof v==='number'?k==='p'?+v.toPrecision(9):+v.toFixed(7):v;
try{
  await mkdir(out,{recursive:true});
  await writeFile(out+'/design.json',JSON.stringify({seed,scenes,alternatives,stratum,explicit}));
  let reference;
  for(const {key,weights} of alternatives){
    const rows=[];
    for(let j=0;j<scenes.length;j+=96)rows.push(...await p.run(scenes.slice(j,j+96).map(s=>({...s,weights}))));
    if(stratum)rows.forEach((t,j)=>assert.deepEqual(t.init,stratum.chosen[j].initial));
    const t=metrics(key,rows,reference);reference??=rows;
    console.log(JSON.stringify(t,fmt));
    totals.push(t);
    await writeFile(out+'/'+key.replaceAll('/','_')+'.jsonl',rows.map(t=>JSON.stringify(t,fmt)).join('\n')+'\n');
    await writeFile(out+'/summary.json',JSON.stringify(totals,fmt,2));
  }
}finally{await p.close()}
