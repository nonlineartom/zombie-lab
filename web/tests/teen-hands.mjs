import {ledgeLab,read} from '../training/ledge.mjs';
import {resources} from '../training/evaluate.mjs';
import {BodyRamp} from '../src/bodyRamp.ts';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const fixtures=JSON.parse(await readFile(new URL('../public/ramps.json',import.meta.url)));
const {weights:brace}=JSON.parse(await readFile(new URL('../public/brace.json',import.meta.url)));
const [mj,assets]=await resources();
for(const [key,before,take,hand,time] of [['hands','walk','first-teen','l_hand',7.61],['push','base55','grasp55','r_hand',7.13],['three','base51','mount51','r_hand',5.085]]){
const source=await read(take),hands=fixtures[key],walk=fixtures[before];
assert.deepEqual(walk,source.cfg);
assert.deepEqual(hands,{...walk,hands:{weights:source.weights,gate:source.gate,range:source.range}});
for(const [cfg,bare] of [[hands,false],[walk,false],[hands,true]]){
  const h=new BodyRamp(mj,assets,cfg,bare,cfg.policy==='brace'?{pressure:brace}:{});
  const {h:ref,reset,result}=await ledgeLab({...source,audit:true,weights:cfg.hands?source.weights:undefined,bare});
  try{
    assert.equal(h.cast[0].id,'hoodie_teen');reset();h.reset();
    for(let i=0;i<550;i++){
      ref.tick();h.tick();
      for(const key of ['qpos','qvel','ctrl'])assert.deepEqual(h.pack.data[key],ref.pack.data[key],key+' '+i);
    }
    const f=h.frame(),a=result();
    assert.equal(a.passive+a.external+a.peakMotor,0);
    assert.equal(h.pack.sims[0].warningCount(),0);
    if(cfg.hands)assert.equal(a.maxGrip,f.palm.peak);
    if(cfg.hands&&!bare){
      assert.equal(a.hit.part,hand);assert.ok(Math.abs(a.hit.t-time)<.001);
      const minHold=key==='three'?3:3.8;
      assert.ok(a.driveRise>.05&&a.powered>.25&&a.armJ>40&&a.driveTime>.23&&a.held>=minHold&&a.standing);
      assert.ok(f.pile.longest>=minHold&&f.pile.loaded===3&&f.pile.standing);
      if(key==='three')assert.ok(a.bestZ>.44&&a.activeNs>150&&a.driveTime>.34);
    }else assert.equal(a.held,0);
    h.reset();for(let i=0;i<550;i++)h.tick();assert.deepEqual(h.frame(),f);
    console.log(cfg.hands?'trained':'reference',bare?'bare':'pile',f.pile,'hand load',f.palm?.peak,'player contact',a.hit?.t);
  }finally{h.dispose();ref.dispose()}
}
}
