// Compare several controllers at the actual 'N' perturbation scale of the
// live pile. Every paired trial starts from the original gravity-settled
// configuration, including residual velocities. No snapshot is restored.
import {ledgeLab,read,root} from './ledge.mjs';
import {handWeights} from '../src/handSupport.ts';
import {rampStart} from '../src/bodyRamp.ts';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [out,fixture,params='{}']=process.argv.slice(2);
const {count=64,seed=8734981,candidates=[fixture],height,seconds=11,from=0,every=1}=JSON.parse(params);
assert.ok(count>0&&Number.isInteger(count)&&Number.isInteger(every)&&every>0);
const take=await read(fixture),cfg={...take.cfg,height:height??take.cfg.height};
assert.equal(cfg.active,5);
const controls=[{name:'original',weights:new Array(handWeights).fill(0),range:2,gate:0}];
for(const name of candidates){
  const model=await read(name);
  assert.equal(model.cfg.active,5);assert.equal(model.weights.length,handWeights);
  controls.push({name,weights:model.weights,range:model.gate!==undefined?model.range:2.3,gate:model.gate??.115});
}
const {h,reset,run,brain}=await ledgeLab({cfg,audit:true,weights:controls[0].weights});
const data=[],start=Date.now();
let state=seed>>>0;
const round=(k,v)=>typeof v==='number'?Number(v.toFixed(6)):v;
const save=async()=>{
  const summary={};
  for(const {name} of controls){
    const rows=data.map(d=>d.scores[name]),raw=data.map(d=>d.scores.original);
    const total=test=>rows.filter((a,i)=>test(a,raw[i])).length;
    summary[name]={trials:rows.length,held:total(a=>a.held>=.4),
      reached:total(a=>a.held>=.4&&a.hit),clean:total(a=>a.held>=.4&&!a.stun),
      pressed:total(a=>a.held>=.4&&a.driveTime>=.08&&a.driveRise>=.01),
      used:total(a=>a.held>=.4&&a.loaded.length>=2),stunned:total(a=>a.stun>0),
      wins:total((a,b)=>a.held>=.4&&b.held<.4),losses:total((a,b)=>a.held<.4&&b.held>=.4)};
  }
  const result={fixture,cfg,seed,count,from,every,seconds,candidates,summary,data};
  await writeFile(new URL(out+'.json',root),JSON.stringify(result,round));
  console.log(((Date.now()-start)*.001).toFixed(1),JSON.stringify(summary));
};
try{
  assert.equal(h.cast[0].id,'hoodie_teen');
  for(let i=0;i<count;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    if(i%every!==from)continue;
    const row={i,seed:state,launch:rampStart(cfg,state),scores:{}};
    for(const {name,weights,gate,range} of controls){
      brain.gate=gate;brain.range=range;
      reset(weights,state);
      const a=run(seconds);
      const {held,loaded,bestZ,stun,driveTime,driveRise,driveTravel,armJ,motorNs,standing,peak,active,activeRise}=a;
      row.scores[name]={held,loaded,bestZ,stun,driveTime,driveRise,driveTravel,armJ,motorNs,
        standing,peak,active,activeRise,hit:a.hit?.t??0,part:a.hit?.part};
    }
    data.push(row);
    if(data.length%12===0)await save();
  }
  await save();
}finally{h.dispose()}
