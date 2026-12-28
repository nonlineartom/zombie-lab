// Compare the independently implemented worker and search environment at
// every control tick, including their vertical contact loads and ablations.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Incline,inclineStart} from '../src/incline.ts';
import {resources} from '../training/evaluate.mjs';
import {palmsLab} from '../training/palms-lab.mjs';

const read=async p=>JSON.parse(await readFile(new URL(p,import.meta.url),'utf8'));
const [mj,assets]=await resources();
for(const [file,take] of [['incline','teen-crawl'],['advance','teen-advance'],['five','teen-five']]){
const cfg=await read('../public/'+file+'.json');
const source=await read('../../evidence/palms/'+take+'.json');
const {id,seed,seconds}=cfg;
assert.equal(assets.cast[id].id,'hoodie_teen');
for(const [k,v] of Object.entries(source))if(!['grade','scale','rocks','width','lip'].includes(k))assert.deepEqual(cfg[k],v);
for(const bare of [false,true]){
  const lab=await palmsLab(source),live=new Incline(mj,assets,cfg,bare);
  try{
    const ref=lab.reset({...source,audit:true,omitArms:bare}),{data,sims:[s]}=live.pack;
    assert.deepEqual(live.binding(),lab.binding);
    assert.equal(live.pack.model.ngeom,ref.pack.model.ngeom);
    const step=live.pack.step.bind(live.pack);
    let solves=0;
    live.pack.step=(...args)=>{
      step(...args);solves++;
      assert.ok(data.xfrc_applied.every(x=>!x)&&data.qfrc_applied.every(x=>!x));
    };
    live.reset();
    const initial=data.qpos.slice();
    for(let k=0;k<=seconds*50;k++){
      if(k){live.tick();ref.tick()}
      assert.deepEqual(data.qpos,ref.pack.data.qpos);
      assert.deepEqual(data.qvel,ref.pack.data.qvel);
      assert.equal(s.groundZ,ref.pack.sims[0].groundZ);
      const frame=live.frame(),{palm,...rest}=frame,a=ref.report;
      assert.equal(palm.load,a.handNow[0]+a.handNow[1]);
      assert.equal(Boolean(palm.left),a.handNow[0]>0);
      assert.equal(Boolean(palm.right),a.handNow[1]>0);
      assert.equal(palm.peak,Math.max(...a.span));
      assert.equal(palm.lift,a.riseOnHand);
      assert.deepEqual(rest,{...ref.frame(),pile:{
        loaded:a.plants,steps:a.deckSteps,standing:a.deckRun>0,box:cfg.height,z:a.peakAltitude,
        longest:a.longest*s.dt,fall:a.fall
      }});
    }
    assert.equal(solves,seconds*200);
    assert.equal(s.warningCount(),0);
    const {pile,palm}=live.frame();
    assert.equal(pile.standing,!bare);
    assert.equal(Boolean(live.trial.strike),!bare);
    assert.equal(ref.report.initial,0);
    assert.equal(ref.report.external,0);
    assert.ok(ref.report.excess<1e-6);
    if(bare)assert.equal(pile.steps,0);
    else if(file==='five'){
      assert.equal(live.trial.strike.part,'r_hand');
      assert.equal(+live.trial.strike.t.toFixed(3),8.89);
      assert.ok(pile.longest>3&&pile.fall===0);
      assert.equal(ref.report.stunTime,0);
      assert.ok(palm.peak>=.30&&ref.report.motorPlant>=.30);
      assert.ok(ref.report.presses.some(a=>a.side===0&&a.dx>.13&&a.dz>.11&&a.slipM<.015));
    }else if(file==='advance'){
      assert.equal(live.trial.strike.part,'r_hand');
      assert.equal(+live.trial.strike.t.toFixed(3),6.055);
      assert.ok(pile.longest>4&&pile.fall===0);
      assert.equal(ref.report.stunTime,0);
      assert.ok(palm.peak>=.26&&palm.lift>.10&&ref.report.active>1);
      assert.ok(ref.report.presses.some(a=>a.side===0&&a.geom==='bank_stone_0'&&a.dx>.21&&a.dz>.10&&a.slipM<.015));
    }else{
      assert.equal(live.trial.strike.part,'l_hand');
      assert.equal(+live.trial.strike.t.toFixed(3),8.775);
      assert.equal(pile.loaded,9);
      assert.equal(pile.steps,555);
      assert.ok(palm.peak>.16&&ref.report.active>.64&&pile.longest>2.59);
    }
    live.reset(seed+1);
    assert.equal(data.qpos[s.rootQ],inclineStart(cfg,seed+1).x);
    assert.notDeepEqual(data.qpos,initial);
    live.tick();
    live.reset();
    assert.deepEqual(data.qpos,initial);
    assert.deepEqual(live.binding(),lab.binding);
    assert.equal(live.frame().palm.peak,0);
    assert.equal(live.frame().pile.loaded,0);
    assert.equal(live.trial.strike,null);
    console.log(file,bare?'original arms':'trained arms',solves-4,'solver steps,',pile.loaded,'plants,',pile.longest,'s upright on deck');
  }finally{lab.dispose();live.dispose()}
}
}
