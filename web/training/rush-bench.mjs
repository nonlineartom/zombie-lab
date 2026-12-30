// Compare the same bodies, same random starts, old and new speed requests.
// node training/rush-bench.mjs results/rush.json <repeats per rig> <policy.json>...
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import loadMujoco from '@mujoco/mujoco';
import {loadCast} from '../src/hordeWorld.ts';
import {Policy} from '../src/policy.ts';
import {createFastPolicy} from '../src/fastPolicy.ts';
import {Interaction} from '../src/interaction.ts';
import {Pack} from '../src/pack.ts';
import {Traits} from '../src/traits.ts';
import {random} from './interaction-rollout.mjs';

const [output,n='10',...files]=process.argv.slice(2);
assert.ok(files.length);
const [mj,{cast,manifest,spec}]=await Promise.all([loadMujoco(),
  loadCast(f=>readFile(new URL('../public/lab/'+f,import.meta.url),'utf8'),true)]);
const candidates=[];
for(const name of files){
  const p=new Policy(JSON.parse(await readFile(name)));
  assert.ok(p.selfTest()<2e-4);
  const hi=p.bundle.context.trained.speed[1];
  const step=Math.round(p.bundle.meta.train_steps/1e6)+'M';
  for(const speed of new Set([1.3,Math.min(1.82,hi),hi]))candidates.push({label:step+'@'+speed.toFixed(2),p,speed});
}
const rows=[];
const trials=Number(n),first=Number(process.env.SEED||883112);
const rigs=cast.filter(b=>candidates[0].p.bundle.bodies.includes(b.id));
assert.ok(rigs.length&&rigs.length===candidates[0].p.bundle.bodies.length);
for(const [k,{id,xml,policy:base}] of rigs.entries()){
  for(const {p} of candidates){
    assert.ok(p.bodies.includes(id)&&p.bundle.obs_dim===base.bundle.obs_dim&&
      p.bundle.act_dim===base.bundle.act_dim&&p.bundle.meta.model_sha256[id]===base.bundle.meta.model_sha256[id]);
  }
  const pack=new Pack(mj,spec,[{xml,opts:base.simOptions}]),s=pack.sims[0];
  if(base.bundle.terrain)s.ground=()=>0;
  const fight=new Interaction(pack);
  const t=new Traits(base.bundle,new URLSearchParams(),manifest.characters);
  t.fit(s,id);
  const original=[{label:'stock',p:base,speed:1.3}];
  // The high request is a lab control beyond the old training range.
  if(process.env.EXTRA)original.push({label:'stock@2.28',p:base,speed:2.28});
  const stock=createFastPolicy(base);
  try{
    for(let j=0;j<trials;j++){
      const seed=first+53*j+1397*k;
      let start;
      for(const {p,speed,label} of [...original,...candidates]){
        const rng=random(seed),engine=createFastPolicy(p);
        const d=5.4+1.8*rng(),yaw=(rng()-.5)*1.16;
        const uy=j%2?.58*(rng()>.5?1:-1):0,ux=j%2?.12:0;
        pack.reset(0,0,[{x:-d,y:0,yaw}]);t.apply(s);fight.reset(seed);
        start??=pack.data.qpos.slice();
        assert.deepEqual(pack.data.qpos,start);
        let arrival=0,loss=0,falls=0,up=true,power=0,v=0,distance=0;
        const ticks=450;
        for(let step=0;step<ticks;step++){
          const [px,py]=s.playerXY(),[x,y]=s.pelvisPos();
          const gap=Math.hypot(px-x,py-y);
          const on=s.posture().up;
          if(up&&!on)falls++;
          up=on;
          if(!on)loss++;
          if(!arrival&&gap<1.5&&up)arrival=step/50;
          const pace=fight.speed(0);
          const walking=gap<2||!up||s.out>0;
          const raw=walking?stock.act(s.observe(Math.min(1.3*s.speedScale,t.values.speed*pace))):
            engine.act(s.observe(speed*s.speedScale));
          s.setAction(s.stir(fight.modulate(0,raw),rng));
          for(let k=0;k<spec.substeps;k++)fight.step(ux,uy,spec.player.walk_force_cap,null);
          if(step<150){
            const [X,Y]=s.pelvisPos();
            distance+=Math.hypot(X-x,Y-y);
            if(step===149)v=(X+d)/3;
          }
          power+=s.effort().power;
        }
        assert.ok(pack.data.qpos.every(Number.isFinite));
        assert.equal(s.warningCount(),0);
        const {damage}=fight.measure;
        rows.push({id,seed,label,v,pace:distance/3,upright:1-loss/ticks,
          arrived:+!!arrival,time:arrival||9,hit:+(damage>0),damage,falls,power:power/ticks});
      }
    }
    console.log(id,rows.length);
  }finally{fight.dispose();pack.dispose()}
}
const summary=[...new Set(rows.map(r=>r.label))].map(label=>{
  const a=rows.filter(r=>r.label===label);
  const result={label,n:a.length};
  for(const key of ['v','pace','arrived','time','upright','hit','damage','falls','power'])
    result[key]=+(a.reduce((s,r)=>s+r[key],0)/a.length).toFixed(4);
  return result;
});
console.table(summary);
await writeFile(output,JSON.stringify({first,trials,summary,rows},(_,v)=>typeof v==='number'?+v.toFixed(6):v)+'\n');
