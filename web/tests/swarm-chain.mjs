// Observe pre-solve shoulder impacts in the same pilot and actor pool used
// by scripts/film-horde.mjs with &node. The observer never changes a force.
import {readStrain,signalGain} from '../src/wildCrowd.ts';
import {shoveMeter} from '../training/shock-arena.mjs';
import {readFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {filmPool} from '../scripts/film-pool.mjs';
import assert from 'node:assert/strict';
const [mode='cell66',seq='7',n='1000',length='36',gain='1']=process.argv.slice(2);
const json=async name=>JSON.parse(await readFile(new URL('../public/'+name+'.json',import.meta.url)));
const [mj,assets]=await resources(),students=[await json('student'),...await json('specialists')];
const strain=readStrain(mode),count=Number(n),seconds=Number(length),handoff=process.argv.includes('handoff');
assert.ok(strain&&seconds>=1&&seconds<=200&&count>=100&&count<=6000);
const log=console.log;
for(const seed of seq.split(',').map(Number)){
  const h=new Horde(mj,assets,seed,undefined,true,count,true,students,true,false,{
    autoDefense:true,travel:true,near:23,treads:true,scheduledTouch:true,waves:true,expanded:count>=3000,strain,swarm:true});
  h.reset(seed,false);
  const ctrl=await filmPool(h,true,handoff),{pool}=ctrl,f=pool.flow;
  f.wild.gain=signalGain(gain);
  const last=[],chains=[];
  const meter=shoveMeter(f.count,({i,j,t,chain,force,x,y})=>{
    const a=pool.proxyIds[j],b=pool.proxyIds[i];
    const link={from:a,to:b,t,force,fromX:f.x[j],fromY:f.y[j],x,y};
    const prior=last[a];
    const route=last[b]=chain>1&&prior?.length===chain-1?[...prior,link]:[link];
    if(route.length<=1)return;
    const ids=[route[0].from,...route.map(r=>r.to)];
    if(new Set(ids).size!==ids.length)return;
    // Ignore ambiguous swaps and any same-tick correction at the origin.
    if(route.some((q,k)=>k&&(q.t-route[k-1].t<=.036||q.t-route[k-1].t>=1.45)))return;
    chains.push({ids,route});
  });
  meter.attach(f.wild,f);
  try{
    console.log=()=>{};
    for(let tick=1;tick<=seconds*50;tick++){
      ctrl.before();h.tick(null);meter.attach.clock(h.time);ctrl.after();
      if(tick%25===0)meter.observe({f});
    }
    assert.ok(!h.pack.sims.some(s=>s.warningCount()));
    const best=chains.sort((a,b)=>b.ids.length-a.ids.length||
      Math.min(...b.route.map(r=>r.force))-Math.min(...a.route.map(r=>r.force)));
    log(JSON.stringify({seed,count,seconds,strain,gain:f.wild.gain,handoff,falls:pool.falls.total,
      ...meter.result(),uniqueChains:chains.length,uniqueTriples:chains.filter(t=>t.ids.length>3).length,
      best:best.slice(0,12)},(k,v)=>typeof v==='number'?+v.toFixed(5):v));
  }finally{console.log=log;ctrl.dispose();h.dispose()}
}
