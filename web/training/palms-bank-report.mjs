// Register the definitions before examining a holdout. The previous lab
// endpoints are retained. Additional metrics require clean locomotion,
// duration, vertical impulse and observed positive shoulder/elbow work.
import assert from 'node:assert/strict';
import {read,save} from './palms-pool.mjs';
const [name]=process.argv.slice(2);
const d=await read(name),keys=Object.keys(d.policies);
assert.equal(d.pilot,false);
const good=t=>t.clean&&t.before.plant>=.05&&t.before.impulse>=8;
const heavy=t=>good(t)&&t.before.plant>=.12&&t.before.impulse>=20&&t.before.work>=3;
const rising=t=>good(t)&&t.before.stride>=.02;
const endpoints={
 deck:t=>t.deck,clean:t=>t.clean,reach:t=>t.reach,help:good,heavy,rise:rising,
 heavyRise:t=>heavy(t)&&rising(t)&&t.before.rise>=.02,
 fourByTwo:t=>heavy(t)&&t.before.stride>=.04,
 loss:t=>t.fall
};
const median=a=>a.length?a.slice().sort((a,b)=>a-b).filter((_,i)=>i===Math.floor(a.length/2)||i===Math.floor((a.length-1)/2)).reduce((a,b)=>a+b,0)/(a.length%2?1:2):null;
function paired(rows,key,f){
 const wins=rows.filter(r=>f(r.learned)&&!f(r[key])).length,losses=rows.filter(r=>!f(r.learned)&&f(r[key])).length;
 const n=wins+losses;
 assert.ok(n<=980);
 let term=Math.pow(2,-n),p=term;
 for(let i=1;i<=Math.min(wins,losses);i++){term*=((n-i+1)/i);p+=term}
 return {wins,losses,delta:(wins-losses)/rows.length,signP:Math.min(1,2*p)};
}
const seen=new Set(),all=[],summary={};
function report(key,rows){
 const stats={},pairs={};
 for(const k of keys){
   const values=rows.map(r=>r[k]);
   const a=stats[k]=Object.fromEntries(Object.entries(endpoints).map(([label,f])=>[label,values.filter(f).length]));
   const held=values.filter(good);
   a.median=Object.fromEntries(['plant','seconds','impulse','work','stride','rise','travel','lift'].map(m=>[m,median(held.map(t=>t.before[m]))]));
   a.both=held.filter(t=>t.reach).length;
   if(k!=='learned')pairs[k]=Object.fromEntries(Object.entries(endpoints).map(([label,f])=>[label,paired(rows,k,f)]));
   const {median:_,...out}=a;
   console.log(key,rows.length,k,JSON.stringify(out));
 }
 summary[key]={count:rows.length,stats,pairs};
}
for(const [key,{rows}]of Object.entries(d.suites)){
 for(const r of rows){
   assert.ok(r.start.seed>=2**31&&!seen.has(r.start.seed));seen.add(r.start.seed);
   for(const k of keys){
     const t=r[k];
     assert.equal(t.cleanAssisted,good(t));assert.equal(t.clean&&t.rising,rising(t));
   }
 }
 report(key,rows);all.push(...rows);
}
if(Object.keys(d.suites).length>1)report('all',all);
await save(name+'-measures',summary);
