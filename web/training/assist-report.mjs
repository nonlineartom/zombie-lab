// Compare only matching starts. The 200 Hz count is withheld if any counted
// lift lacks an independent solver replay for the same seed and controller.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
const root='../evidence/assists/';
const groups={
  first:[['reference','check-field','-'],['pressure','transfer-check','joint1/center','field-audit.json'],['compression','first-brace','brace1/center']],
  unrestricted:[['reference','blind','-'],['pressure','blind','joint1/center'],['compression','blind-brace','brace1/center']],
  aligned:[['reference','natural-align','-','reference-verified.jsonl'],['pressure','natural-align','joint1/center'],['compression','natural-brace','brace1/center']],
  confirmAligned:[['reference','confirm-aligned','-','reference-verified.jsonl'],['pressure','confirm-aligned','joint1/center','joint1-verified.jsonl'],['compression','confirm-aligned','brace1/center','brace1-verified.jsonl']],
  pairs:[['pressure','joint-check','joint1/center','verified-work.jsonl'],['compression','brace-check','brace1/center'],['elevation','rise-check','joint1/center']],
  confirmPairs:[['reference','confirm-pair','-','reference-verified.jsonl'],['pressure','confirm-pair','joint1/center','joint1-verified.jsonl'],['compression','confirm-pair','brace1/center','brace1-verified.jsonl'],['elevation','confirm-rise','joint1/center','joint1-verified.jsonl'],['both','confirm-rise','brace1/center','brace1-verified.jsonl']]
};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const median=a=>{if(!a.length)return null;a.sort((x,y)=>x-y);return(a[(a.length-1)>>1]+a[a.length>>1])/2};
const sum=(a,k)=>a.reduce((s,r)=>s+Number(k(r)),0);
const maximum=(a,k)=>Math.max(0,...a.map(k));
const lifted=r=>r.lifted>0,held=r=>r.bestPeriod>=.2;
async function lines(path){
 const v=await readFile(root+path,'utf8');
 if(path.endsWith('.json'))return [JSON.parse(v)];
 return v.split('\n').filter(Boolean).map(l=>JSON.parse(l));
}
async function evaluate(rec){
 const [label,dir,key,verification='verified.jsonl']=rec;
 const all=await lines(dir+'/'+key.replaceAll('/','_')+'.jsonl');
 assert.ok(all.length);
 const design=(await lines(dir+'/design.json'))[0];
 assert.equal(all.length,design.scenes.length);
 const hits=all.filter(lifted);
 const audits=hits.length?await lines(dir+'/'+verification):[];
 const proof=new Map(audits.map(r=>[r.scene.seed,r]));
 assert.equal(proof.size,hits.length);
 for(const r of hits){
   const v=proof.get(r.seed);
   assert.ok(v&&v.name===key&&v.scene.stage===r.stage&&v.scene.seconds===r.seconds&&v.scene.base===r.base);
   assert.equal(v.solverWarnings,0);
   assert.ok(Math.abs(v.trial.bestLift.lift-r.lifted)<1e-6);
   assert.ok(v.holdingSeconds>.004);
 }
 const sustained=r=>(proof.get(r.seed)?.longestSameSupport??0)>=.2;
 const result={label,dir,key,lifts:hits.length,held50:sum(all,held),held200:sum(all,sustained),
   handContacts:sum(all,r=>r.reached),supportedStrikes:sum(all,r=>r.reached&&(r.launch||r.assisted)),
   peakLift:maximum(all,r=>r.lifted),longest50:maximum(all,r=>r.bestPeriod),longest200:maximum(audits,r=>r.longestSameSupport),
   meanUpright:mean(all.map(r=>r.standing)),meanAbsolutePower:mean(all.map(r=>r.energy)),
   medianPositivePeakOnLiftedStarts:median(audits.map(r=>r.workRate.peak)),maxPositivePeakOnLiftedStarts:maximum(audits,r=>r.workRate.peak)};
 return {result,all,sustained,design};
}
function compare(rows,prior){
  const changed=(a,b)=>({gained:sum(rows.all,(r)=>a(r)&&!b(prior.bySeed.get(r.seed))),lost:sum(rows.all,r=>!a(r)&&b(prior.bySeed.get(r.seed)))});
  return {lifts:changed(lifted,lifted),holds:changed(rows.sustained,prior.sustained)};
}
const report={};
for(const [name,models] of Object.entries(groups)){
 if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue;
 const entries=await Promise.all(models.map(evaluate));
 const ref=entries[0],p=entries.find(a=>a.result.label==='pressure');
 p.bySeed=new Map(p.all.map(r=>[r.seed,r]));
 const states=a=>a.all.map(r=>[r.ids,r.stage,r.seed,r.seconds,r.init]);
 for(const e of entries)assert.deepEqual(states(e),states(ref));
 report[name]={starts:ref.all.length,seconds:ref.all[0].seconds,draws:ref.design.stratum?.examined??ref.all.length,
   rows:entries.map(e=>({...e.result,...(e===p?{}:{changeComparedToPressure:compare(e,p)})}))};
}
console.log(JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(6):v,2));
