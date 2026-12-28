// Verify the high reach from the live physical start and measure matched
// baselines. The bare, ungated control can still command high reaches.
import {ledgeLab,root,read} from './ledge.mjs';
import {rampStart} from '../src/bodyRamp.ts';
import {handFeatures} from '../src/handSupport.ts';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [name,arg='{}']=process.argv.slice(2);
const {count=0,seed=1849007461,from=0,every=1,seconds=8,modes}=JSON.parse(arg);
const o=await read(name),rows=[];
assert.equal(o.cfg.active,5);
let ticks=0;
const launches=[];
let rng=seed;
for(let k=0;k<Math.max(1,count);k++){
  rng=(Math.imul(1664525,rng)+1013904223)>>>0;
  if(k%every===from)launches.push(count?rng:o.cfg.seed);
}
for(const mode of modes??(count?['trained','original','floorReach']:['trained','original','armsOff','bare','floorReach','firstOnly','secondOnly'])){
  const bare=['bare','floorReach'].includes(mode);
  const weights=o.weights.map((x,i)=>mode==='original'||mode==='armsOff'&&i<4*handFeatures?0:x);
  const cfg={...o.cfg};
  if(mode==='firstOnly')cfg.layout=cfg.layout.slice(0,1);
  if(mode==='secondOnly')cfg.layout=cfg.layout.slice(1,2);
  const lab=await ledgeLab({...o,cfg,bare,weights,trackReach:true,audit:true,gate:mode==='floorReach'?-1:o.gate});
  const {h}=lab,{data:d,sims:[s,...rest]}=h.pack;
  assert.equal(h.cast[0].id,'hoodie_teen');
  const step=h.pack.step.bind(h.pack);
  let sum=0,largest=0,counter=0;
  h.pack.step=(...args)=>{
    step(...args);ticks++;
    for(let k=0;k<s.nAct;k++)sum+=Math.max(0,d.actuator_force[k]*d.actuator_velocity[k]);
    if(++counter===4){largest=Math.max(largest,sum/(4*s.totalMass));counter=sum=0}
  };
  try{
    for(const seed of launches){
      largest=counter=sum=0;lab.reset(weights,seed);
      const t=lab.run(seconds),v=t.reach;
      assert.equal(counter,0);assert.equal(v.steps,seconds*200);
      assert.ok(!t.passive&&!t.external&&!t.peakMotor);
      const out={mode,seed,start:rampStart(cfg,seed),supporters:h.cast.slice(1).map(a=>a.id),
        hits:t.hit,closest:t.hand,loaded:t.loaded,fall:t.fall,stun:t.stun,standing:t.standing,
        warningCount:s.warningCount(),external:t.external,motorExcess:t.peakMotor,passive:t.passive,peak20ms:largest,
        supported:v.accepted,continuous:v.longest,impulse:v.impulse,maxN:v.maxN,
        peakLift:v.peakLift,footZ:v.peakZ,first:v.first,best:v.best,last:v.last,loads:v.loads};
      assert.equal(rest.length,out.supporters.length);
      if(!count){
        out.trace=v.contacts;
        console.log(mode,JSON.stringify([out.loaded,out.stun,out.peak20ms,t.hand.gap,v.total,v.accepted,v.longest,v.impulse,v.maxN]));
      }
      rows.push(out);
    }
  }finally{h.dispose()}
}
const path=name+(count?'-new-'+from:'-audit')+'.json';
await writeFile(new URL(path,root),JSON.stringify({name,count,seed,from,every,seconds,ticks,rows}));
console.log(path,ticks);
