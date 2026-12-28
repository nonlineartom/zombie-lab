// Reproduce a measurement using the browser worker's construction and reset
// path. The test includes every frame read and a second reset on the same rig.
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {Horde} from '../src/hordeWorld.ts';
import {AssistPolicy,braceSize} from '../src/assistPolicy.ts';
import {resources} from './evaluate.mjs';
const [seed='38235177',name='joint1/center',duration='12',release='launch']=process.argv.slice(2);
const load=async id=>JSON.parse(await readFile('../evidence/assists/'+id+'.json','utf8'));
const [[mj,assets],trial,policy]=await Promise.all([resources(),load(release),load(name)]);
const live=!!process.env.PUBLIC;
const primary=live&&release==='launch'?JSON.parse(await readFile('public/platform.json','utf8')):trial;
const extra=live?JSON.parse(await readFile(policy.weights.length===braceSize?'public/brace.json':'public/pressure.json','utf8')):policy;
assert.deepEqual(primary.weights,trial.weights);
assert.deepEqual(extra.weights,policy.weights);
const h=new Horde(mj,assets,+seed,primary,false,0,false,undefined,false,false,live?{pressure:extra.weights,scheduledTouch:true}:{});
if(!live)h.footing=new AssistPolicy(h.pack,policy.weights,h.f6);
assert.ok(h.footing instanceof AssistPolicy);
const binding=h.binding();
assert.equal(binding.platform.h,2.9);
assert.equal(binding.rigs.length,11);
const run=()=>{
  h.reset(+seed,false);h.frame();
  const {data:d,sims:ss}=h.pack;
  const original=d.contact,s=ss[0];
  let collisions=0;
  for(let k=0;k<d.ncon;k++){
    const c=original.get(k),a=s.bodyRoot[s.geomBody[c.geom1]],b=s.bodyRoot[s.geomBody[c.geom2]];
    if(a!==b&&a>1&&b>1&&c.dist<-.0001)collisions++;
    c.delete();
  }
  original.delete();
  assert.equal(collisions,0);
  const marked=[];
  let tick8;
  for(let j=1;j<=50*(+duration);j++){
    h.tick();
    const f=h.frame();
    assert.ok(f.pos.every(Number.isFinite)&&f.rot.every(Number.isFinite));
    if(j===400)tick8=f.trial;
    if(h.actors.some((a,i)=>a.supported&&a.up&&d.qpos[ss[i].rootQ+2]-h.trial.rest[i]>.085))
      marked.push({time:j/50,bearing:f.trial.bearing??f.trial.bestLift,up:h.actors.filter(a=>a.up).length});
    assert.ok(!d.xfrc_applied.some(v=>v)&&!d.qfrc_applied.some(v=>v));
  }
  assert.equal(s.warningCount(),0);
  if(+seed===38235177&&name==='joint1/center'&&+duration>=8&&release==='launch'){
    assert.equal(tick8.bestLift.i,8);assert.equal(tick8.bestLift.on,9);
    assert.ok(Math.abs(tick8.bestLift.lift-.1161064)<1e-6);
  }
  if(+seed===85318111&&name==='joint1/center'&&+duration>=8&&release==='launch'){
    assert.equal(tick8.bestLift.i,8);assert.equal(tick8.bestLift.on,4);
    assert.ok(Math.abs(tick8.bestLift.lift-.1667105)<1e-6);
  }
  if(+seed===32389902&&name==='brace1/center'&&+duration>=8&&release==='launch'){
    assert.equal(tick8.bestLift.i,8);assert.equal(tick8.bestLift.on,4);
    assert.equal(tick8.supported.on,2);assert.equal(tick8.weightPairs,2);
    assert.ok(Math.abs(tick8.bestLift.lift-.161373)<1e-6);
  }
  if(+seed===38235177&&name==='joint1/center'&&+duration>=9.1&&release==='duration/film'){
    const sample=marked.find(t=>t.time===8.54);
    assert.ok(sample&&sample.bearing.i===8&&sample.bearing.on===0);
    assert.ok(Math.abs(sample.bearing.lift-.23144)<1e-6);
  }
  return {seed:+seed,name,release,live,scheduledTouch:live,seconds:+duration,collisions,marked,at8:tick8,final:h.trial.stats()};
};
try{
 const record=run();
 assert.deepEqual(run(),record);
 console.log(JSON.stringify({...record,identicalAfterReset:true},(k,v)=>typeof v==='number'?+v.toFixed(7):v,2));
}finally{h.dispose()}
