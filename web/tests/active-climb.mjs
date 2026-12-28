// All eleven motor controllers run, with two additional feedback layers
// confined to the teenager. Compare from the floor at every decision.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resources} from '../training/evaluate.mjs';
import {teamLab} from '../training/teen-field-learn.mjs';
import {ActiveClimb} from '../src/activeClimb.ts';

const read=async path=>JSON.parse(await readFile(new URL(path+'.json',import.meta.url)));
const asset=f=>read('../public/'+f),take=f=>read('../../evidence/reach/'+f);
const f=await asset('active-climb'),src=await take('traverse-5'),audit=await take('traverse-5-check');
const [mj,assets]=await resources();
const [loaded,original]=await take('traverse-5-soles');
assert.ok(Math.abs(loaded.shared-.760)<1e-9&&Math.abs(loaded.split-.750)<1e-9);
assert.equal(loaded.loads.legless.both,.045);assert.equal(loaded.hit,0);
assert.equal(original.shared,0);assert.ok(loaded.parts['r_foot / l_foot_p7'].impulse>220);
assert.equal(src.cfg.seed,f.seed);
assert.equal(src.cfg.height,2.9);
for(const bare of [false,true]){
  const world=new ActiveClimb(mj,assets,f,bare,(await asset('platform')).weights,(await asset(f.base)).weights);
  const lab=await teamLab({...src.cfg,pre:bare?[]:src.cfg.pre});
  const w=bare?src.weights.map(()=>0):src.weights;
  const a=audit.find(r=>r.mode===(bare?'original':'learned'));
  const body=world.binding().climber;
  assert.equal(world.cast[body].id,'hoodie_teen');
  assert.equal(world.cast.length,11);
  let count=0,mark=0;
  try{
    const active=new Set();
    for(const seed of [f.seed,f.seed+1,f.seed]){
      world.reset(seed);lab.reset(w,seed);
      assert.equal(world.frame().ascent.best,0);
      assert.equal(world.frame().ascent.peak,0);
      assert.equal(world.frame().ascent.supportMask,0);
      let priorMask=0;
      const stop=seed===f.seed?8:2;
      let simultaneous=0;const seen=new Set();
      for(let tick=0;tick<stop*50;tick++){
        world.tick();lab.h.tick();count+=4;
        const d=world.pack.data;
        for(const key of ['qpos','qvel','ctrl'])assert.deepEqual(d[key],lab.h.pack.data[key],key+' '+tick);
        for(const [i,s] of world.pack.sims.entries()){
          if(Math.abs(d.actuator_force[s.firstMotor])>1e-3)active.add(i);
        }
        const foot=world.frame().ascent;
        assert.equal(foot.supportMask&priorMask,priorMask);
        assert.ok(foot.supports.every(p=>foot.supportMask&(1<<p.on)));
        assert.equal(foot.supportMask&(1<<body),0);
        priorMask=foot.supportMask;
        assert.ok(Math.abs(foot.load-foot.supports.reduce((v,p)=>v+p.load,0))<1e-10);
        if(foot.span>0){
          for(const v of foot.supports){
            assert.ok(v.load>0&&v.z>=.07&&v.on!==body);
            if(v.load>.1)seen.add(v.on);
          }
          if(foot.supports.filter(v=>v.load>.1).length>1)simultaneous++;
          assert.ok(foot.point&&foot.load>.1&&foot.on>=0&&foot.on!==body);
          if(foot.on===4)mark++;
        }
      }
      if(seed===f.seed){
        const {ascent,trial}=world.frame();
        assert.equal(ascent.peak,a.result.span);
        assert.equal(ascent.best,a.result.loaded);
        assert.equal(trial.strike,null);
        if(!bare){
          assert.deepEqual([...seen].sort(),[4,7]);
          assert.ok(simultaneous>=33);
          assert.ok(ascent.peak>1.22&&ascent.best>.17&&mark>65);
          assert.ok(a.result.cross.best.progress>.58&&a.result.cross.best.drift<.07);
        }else assert.ok(ascent.best<.085&&ascent.peak<.07);
      }
      for(const s of world.pack.sims)assert.equal(s.warningCount(),0);
    }
    assert.equal(active.size,11);
    console.log(bare?'Original':'Trained',count,'matched solver steps,',active.size,'active rigs,',a.result.span.toFixed(3),'s continuous foot loading.');
  }finally{world.dispose();lab.h.dispose()}
}

// Additional training keeps weight across the transfer for longer. Check
// the complete 12 seconds, including the eventual failure.
{
  const config=await asset('active-balance'),source=await take('balance-3');
  const [row]=await take('balance-3-check'),[soles]=await take('balance-3-soles');
  const h=new ActiveClimb(mj,assets,config,false,(await asset('platform')).weights,(await asset(config.base)).weights);
  const lab=await teamLab(source.cfg);
  try{
    h.reset(config.seed);lab.reset(source.weights);
    assert.equal(config.layers.length,3);
    assert.equal(config.seconds,12);
    assert.equal(config.seed,f.seed);
    for(let t=0;t<600;t++){
      h.tick();lab.h.tick();
      for(const k of ['qpos','qvel','ctrl'])assert.deepEqual(h.pack.data[k],lab.h.pack.data[k]);
      if(t===399){
        assert.ok(h.actors[5].up);
        assert.equal(h.frame().ascent.peak,soles.continuous);
      }
    }
    assert.equal(h.frame().ascent.peak,row.result.span);
    assert.ok(row.result.span>2.349&&row.result.span<2.351);
    assert.equal(h.frame().trial.strike,null);
    assert.ok(!h.actors[5].up);
    for(const s of h.pack.sims)assert.equal(s.warningCount(),0);
    console.log('Teenager balance replay matched all 2,400 solver steps.');
  }finally{h.dispose();lab.h.dispose()}
}
