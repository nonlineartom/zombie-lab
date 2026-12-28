// Worker experiments have to match their independently filmed solver, including
// the bare-box control. Check all states and loads, not just the final outcome.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BodyRamp, rampStart } from '../src/bodyRamp.ts';
import { resources } from '../training/evaluate.mjs';
import { layouts, pileLab } from '../training/pile.mjs';
import { liveLab } from '../training/scramble-live.mjs';
import { Scramble } from '../training/scramble.mjs';

const read=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const [mj,assets]=await resources();
const fixtures=await read('../public/ramps.json');
const sources={wide:'pile/wide-46',low:'pile/low-48',high:'pile/step-high',climb:'scramble/grip60'};
assert.deepEqual(fixtures.climb,{...fixtures.high,scramble:true});
for(const [key,file] of Object.entries(sources)){
  const fixture=fixtures[key],{weights,...source}=await read('../../evidence/'+file+'.json');
  const ticks=weights?450:400;
  const scramble=weights?(await read('../public/scramble.json')).weights:undefined;
  assert.deepEqual(scramble,weights);
  assert.deepEqual(fixture,{...source,layout:Array.isArray(source.layout)?source.layout:layouts[source.layout],
    ...(weights?{scramble:true}:{})});
  for(const bare of [false,true]){
    const test=await (weights?liveLab:pileLab)(bare?{...source,layout:'empty'}:source);
    const ref=test.h,world=new BodyRamp(mj,assets,fixture,bare,{scramble});
    try{
      const {data,model,sims}=world.pack,step=world.pack.step.bind(world.pack);
      const recorded=ref.pack.data;
      const {seed}=fixture;
      const bind={...test.binding,passiveFrom:1};
      assert.deepEqual(world.binding(),bind);
      assert.equal(sims.length,bare?1:fixture.layout.length+1);
      let solved=0;
      world.pack.step=(...args)=>{
        step(...args);
        solved++;
        for(let i=sims[0].nAct;i<model.nu-2;i++){
          assert.ok(data.actuator_force[i]===0,'Force from passive body motor');
        }
        assert.ok(data.xfrc_applied.every(x=>x===0)&&data.qfrc_applied.every(x=>x===0));
      };
      world.reset();
      test.reset(weights?{...source,scramble:new Scramble(weights)}:source);
      const initial=data.qpos.slice();
      let best=0;
      for(let k=0;k<=ticks;k++){
        if(k){world.tick();ref.tick()}
        const a=ref.report;
        assert.deepEqual(data.qpos,recorded.qpos);
        assert.deepEqual(data.qvel,recorded.qvel);
        const f=world.frame(),{standing,longest}=f.pile;
        assert.ok(longest>=best&&longest<=best+world.spec.control_dt+1e-8);
        if(standing){
          assert.ok(longest>0);
          assert.ok(data.qpos[sims[0].rootQ]>0);
          assert.ok(data.qpos[sims[0].rootQ+2]>fixture.height+.72*sims[0].restPelvis);
        }
        best=longest;
        assert.deepEqual(f,{...ref.frame(),pile:{
          loaded:a.loaded.length,steps:a.deckSteps,box:fixture.height,z:a.bestZ,fall:a.fall,standing,longest
        }});
      }
      assert.equal(solved,ticks*world.spec.substeps);
      assert.equal(sims[0].warningCount(),0);
      assert.ok(world.trial.strike);
      const final=world.frame();
      const {loaded,steps,fall,longest,standing}=final.pile;
      assert.equal(standing,!bare&&key!=='high');
      if(!standing)assert.equal(longest,0);
      else assert.ok(longest>1);
      if(bare){
        assert.equal(loaded,0);
        assert.equal(steps,0);
        assert.ok(fall>0);
      }else if(key==='high'){
        assert.equal(loaded,3);
        assert.equal(steps,0);
        assert.ok(fall>0);
      }else if(key==='climb'){
        assert.equal(loaded,2);
        assert.equal(steps,252);
        assert.equal(world.trial.strike.part,'r_hand');
        assert.equal(+world.trial.strike.t.toFixed(3),5.88);
      }else{
        assert.ok(loaded>=2);
        assert.ok(steps>=200);
        assert.equal(fall,0);
      }
      // N draws a different launch position, R restores the exact initial
      // conditions. Neither changes staging, gain arrays or the bind pose.
      world.reset(seed+1);
      const start=rampStart(fixture,seed+1),r=sims[0].rootQ;
      assert.equal(data.qpos[r],start.x);
      assert.equal(data.qpos[r+1],start.y);
      assert.notEqual(start.x,fixture.x);
      world.tick();
      world.reset(seed);
      assert.deepEqual(data.qpos,initial);
      assert.deepEqual(world.binding(),bind);
      for(let j=0;j<ticks;j++)world.tick();
      assert.deepEqual(world.frame(),final);
      assert.equal(sims[0].warningCount(),0);
      console.log(key,bare?'bare':'pile',{loaded,steps,fall,longest,hit:+world.trial.strike.t.toFixed(3)});
    }finally{
      world.dispose();
      ref.dispose();
    }
  }
}
