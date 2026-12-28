// Improve the response *after* pressure is physically observed. Every
// perturbation starts from the same unmodified simulation prefix. Sample
// difficult and successful weight-bearing approaches more frequently while
// keeping a third of each generation independent and unconditioned.
import assert from 'node:assert/strict';
import {rand,read,save,pool} from './palms-pool.mjs';
import {selectRoute} from './palms-route.mjs';
import {inclineStart} from '../src/incline.ts';
const [name,source='banks-model',options='{}']=process.argv.slice(2);
const opts={seed:750848,gens:40,check:8,workers:4,pop:14,sigma:.055,panel:112,seconds:9,alter:.22,...JSON.parse(options)};
const {seed,workers,seconds,alter,gens,check,pop,panel}=opts;
assert.ok(pop%2===0&&workers===4&&panel%workers===0);
const model=await read(source),corpus=await read(model.source);
const {flank,weights,...fixture}=await read('broad-banks');
assert.equal(fixture.id,5);assert.equal(fixture.grade,'banks');
assert.deepEqual(model.push,corpus.push);
const rng=rand(seed),r=()=>2*rng()-1,one=a=>a[Math.floor(rng()*a.length)];
const normal=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng());
const used=new Set(corpus.data.map(r=>r.id));
const solid=[],trouble=[];
for(const row of corpus.data){
 if(row.shape)continue;
 const idx=selectRoute(model.route,row.x),a=row.a[corpus.models.indexOf(model.models[idx])];
 if(!a[0]&&a[4]>.5)trouble.push(row.id);
 if(a[1]&&a[4]>.5)solid.push(row.id);
}
assert.ok(solid.length>8&&trouble.length>8);
console.log('source states',solid.length,'clean and',trouble.length,'failed with observed powered pressure');
const make=(id=null)=>{
 const fresh=id===null;
 if(fresh){
   do{id=Math.floor(rng()*2147483647)}while(used.has(id)||id===fixture.seed);
   used.add(id);
 }
 const f={...fixture,...inclineStart(fixture,id),seed:id,seconds,weights:[],route:model.route};
 if(fresh&&rng()<alter){
   f.scale*=1+.04*r();f.speed+=.055*r();f.playerY+=.08*r();
   f.rocks=fixture.rocks.map(([x,s,y,w,d,z])=>[x+.025*r(),s,y+.028*r(),w,d,z+.032*r()]);
 }
 return f;
};
const scene=n=>Array.from({length:n},()=>make());
const clamp=x=>Math.min(1,Math.max(x,0));
function features(t){
 const d=t.deck>=.4&&t.upright,c=d&&!t.stunTime&&!t.fall&&t.bodyTime<.05;
 const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,work:t.motorWork,stride:t.motorStride,rise:t.motorRise,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
 const help=c&&p.plant>=.05&&p.impulse>=8,heavy=help&&p.plant>=.12&&p.impulse>=20&&p.work>=3;
 const rise=help&&p.stride>=.02,big=heavy&&rise&&p.rise>=.02;
 const gesture=clamp(p.plant/.25)+clamp(p.impulse/48)+clamp(p.work/14);
 const up=1.4*clamp(p.rise/.055)+1.3*clamp(p.recovery/.06)+3.2*clamp(p.stride/.055)+1.1*clamp(p.lift/.035);
 const cost=.22*clamp(t.slip/.12)+.25*clamp((t.peak-20)/16);
 const score=6*d+4*c+1.6*(d&&!!t.hit)+1.5*clamp(t.progress/-t.origin)-1.5*clamp(t.stunTime)-Number(!!t.fall)-
   cost+3*help+4*heavy+6.5*rise+3.5*big+2.5*(heavy&&p.stride>=.04)+(c?.42:.06)*gesture+Number(help)*(up+.55*gesture);
 return {score,deck:+d,clean:+c,help:+help,heavy:+heavy,rise:+rise,big:+big,fall:+!!t.fall,hit:+(d&&!!t.hit)};
}
function stats(samples,base){
 const sum=f=>samples.reduce((s,t,i)=>s+f(t,i),0);
 const gain=sum((t,i)=>t.score-base[i].score-2.1*(base[i].deck&&!t.deck)-1.1*(base[i].help&&!t.help));
 return {gain,n:samples.length,...Object.fromEntries(Object.keys(samples[0]).filter(k=>k!=='score').map(k=>[k,sum(t=>t[k])]))};
}
const p=pool(workers);
async function batch(candidates,cases,quick=true){
 const rows=candidates.map(()=>[]);
 for(let i=0;i<cases.length;i+=workers){
   const group=cases.slice(i,i+workers);
   const results=await p.run(candidates.flatMap(push=>group.map(f=>({...f,push,branch:'pressure',quick}))));
   for(let j=0;j<results.length;j++)rows[Math.floor(j/group.length)].push(features(results[j]));
 }
 return rows.map((a,i)=>({w:candidates[i],...stats(a,rows[0])}));
}
function mutation(parent,g){
 const sigma=opts.sigma*(.23+.77*(1-g/gens)**.72)*(.4+rng()*1.12);
 const axis=Math.floor(10*rng()),density=.2+.7*rng(),mode=rng();
 return parent.map((_,j)=>{
   if(j===320)return normal()*sigma*.13;
   const i=Math.floor(j/32),k=j%32;
   if(mode<.2&&i!==axis||mode>=.2&&mode<.34&&k!==0||
      mode>=.34&&mode<.56&&i<6||mode>=.56&&mode<.7&&i>=6)return 0;
   if(k&&rng()>density)return 0;
   return sigma*normal()*(k===0?1.9:k===10||k===11?1.45:1);
 });
}
const basic=model.push,validation=scene(panel);
const shortlist=[],screen=[];
let track=basic,champ=basic,peak=-Infinity;
const log=o=>console.log(JSON.stringify(o,(k,v)=>typeof v==='number'?+v.toFixed(5):v));
try{
 for(let g=1;g<=gens;g++){
   const starts=[...Array.from({length:4},()=>make(one(solid))),...Array.from({length:4},()=>make(one(trouble))),...scene(4)];
   const candidates=[basic,track];
   while(candidates.length<pop){
     const parent=rng()<.24?champ:shortlist.length&&rng()<.18?one(shortlist):track;
     const d=mutation(parent,g);
     for(const sign of [1,-1])candidates.push(parent.map((v,j)=>j===320?Math.min(.18,Math.max(.001,v+sign*d[j])):v+sign*d[j]));
   }
   const a=await batch(candidates,starts);
   const leaders=a.slice().sort((a,b)=>b.gain-a.gain).slice(0,4);
   const checkSet=[basic,...leaders.map(l=>l.w),track];
   const extra=[...Array.from({length:2},()=>make(one(solid))),...Array.from({length:2},()=>make(one(trouble))),...scene(4)];
   const rep=await batch(checkSet,extra);
   for(let k=1;k<rep.length;k++)rep[k].gain+=k===5?a[1].gain:leaders[k-1].gain;
   rep.sort((a,b)=>b.gain-a.gain);
   track=track.map((v,j)=>.16*v+.56*rep[0].w[j]+.28*rep[1].w[j]);
   if(rep[0].gain>5){shortlist.push(rep[0].w);if(shortlist.length>7)shortlist.shift()}
   if(g===1||g%check===0||g===gens){
     const trial=await batch([basic,champ,rep[0].w,track],validation,false);
     const reference=trial[0];
     for(const z of trial){
       z.rank=z.gain-16*Math.max(0,reference.deck-z.deck-1)-13*Math.max(0,reference.clean-z.clean-1)-
         12*Math.max(0,reference.help-z.help)-8*Math.max(0,reference.heavy-z.heavy);
     }
     trial.sort((a,b)=>b.rank-a.rank);
     const {w,...best}=trial[0];
     const show=({w,...t})=>t;
     screen.push({g,controls:trial.map(show)});
     if(best.rank>peak){
       champ=w;peak=best.rank;
       await save(name,{weights:[],route:model.route,push:w,source,opts,g,best,baseline:show(reference)});
     }
     await save(name+'-screen',{source,opts,screen,validation:validation.map(({route,...f})=>f)});
     log({g,baseline:show(reference),best});
   }else log({g,gain:rep[0].gain,peak});
 }
}finally{await p.close()}
