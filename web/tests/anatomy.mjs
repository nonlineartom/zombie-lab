// node tests/anatomy.mjs [seconds] — check drawn hinges on the actual rigs in a
// moving crowd. All measurements use bone endpoints or weighted vertices.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import loadMujoco from '@mujoco/mujoco';
import { Horde,loadCast } from '../src/hordeWorld.ts';
import { Skin } from '../src/skin.ts';

const read = path => readFileSync(new URL('../public/lab/'+path, import.meta.url));
async function bareRig(id) {
  // Omit images for Node. Keep the binary vertex buffers, joints, weights and bind poses.
  const bytes=read('zombies/'+id+'.glb'), end=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.toString('utf8',20,end));
  for(const key of ['images','textures','materials','animations'])delete gltf[key];
  for(const mesh of gltf.meshes)for(const part of mesh.primitives)delete part.material;
  bytes.fill(32,20,end);bytes.write(JSON.stringify(gltf),20,end-20);
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
}
const V=T.Vector3,Q=T.Quaternion, deg=180/Math.PI;
const world=new T.Group();world.rotation.x=-Math.PI/2;
const sim=new Horde(await loadMujoco(),await loadCast(async f=>read(f).toString()),31);
const binding=sim.binding();
const bodies=binding.names.map(()=>new T.Group());world.add(...bodies);
function move({pos,rot}){
  bodies.forEach((b,i)=>{
    b.position.fromArray(pos,3*i);b.quaternion.set(rot[4*i+1],rot[4*i+2],rot[4*i+3],rot[4*i]);
  });
  world.updateMatrixWorld(true);
}
move(binding.rest);
const arms=[],heads=[],skins=[],ankles=[];
const orientation=o=>o.getWorldQuaternion(new Q()),pos=o=>o.getWorldPosition(new V());
for(const r of binding.rigs){
  const body=name=>bodies[binding.names.indexOf(name+r.suffix)]??null;
  const model=await bareRig(r.id),k=r.skull;
  const skin=new Skin(model,body,world.quaternion,{
    pos:n=>body(n)?pos(body(n)):null,quat:n=>body(n)?.quaternion.clone()??null,
    skull:{at:new V(k.x,k.z,-k.y),r:k.r},
  },true); skins.push(skin);
  const skull=model.getObjectByName('Head');
  heads.push({body:body('head'),skull,offset:orientation(body('head')).invert().multiply(orientation(skull))});
  for(const [side,name] of [['l','Left'],['r','Right']]){
    // Check the actual skinned shoe and the ankle relative to the shin.
    // A rigid shoe carried by the moving leg alone will fail both checks.
    if(r.id==='office_worker'){
      const foot=body(side+'_foot'),shin=body(side+'_shin');
      const shoe=model.getObjectByName(name+'Foot'),leg=model.getObjectByName(name+'Leg');
      const toe=model.getObjectByName(name+'ToeBase'),ends=[];
      model.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        const {skinIndex,skinWeight}=m.geometry.attributes;
        const footId=m.skeleton.bones.indexOf(shoe),toeId=m.skeleton.bones.indexOf(toe);
        for(let j=0;j<skinIndex.count;j++){
          let w=0;
          for(let k=0;k<4;k++){
            const id=skinIndex.getComponent(j,k);
            if(id===footId||id===toeId)w+=skinWeight.getComponent(j,k);
          }
          if(w<.98)continue;
          const point=()=>m.getVertexPosition(j,new V()).applyMatrix4(m.matrixWorld);
          ends.push({point,x:foot.worldToLocal(point()).x});
        }
      });
      ends.sort((a,b)=>a.x-b.x);
      assert.ok(ends.length>20&&ends.at(-1).x-ends[0].x>.14,'expected weighted heel and toe');
      const ankle=()=>orientation(shin).invert().multiply(orientation(foot));
      const drawn=()=>orientation(leg).invert().multiply(orientation(shoe));
      const sole=()=>ends.at(-1).point().sub(ends[0].point()).normalize().applyQuaternion(orientation(leg).invert());
      ankles.push({name,ankle,drawn,sole,physical:[],visible:[],outsole:[],errors:[]});
    }
    const palm=body(side+'_hand');
    if(!palm)continue;
    const upper=model.getObjectByName(name+'Arm'),lower=model.getObjectByName(name+'ForeArm'),hand=model.getObjectByName(name+'Hand');
    const local=new V();let n=0;
    model.traverse(m=>{
      if(!m.isSkinnedMesh)return;
      const {skinIndex,skinWeight}=m.geometry.attributes, idx=m.skeleton.bones.indexOf(hand);
      for(let j=0;j<skinIndex.count;j++)for(let k=0;k<4;k++){
        if(skinIndex.getComponent(j,k)!==idx||skinWeight.getComponent(j,k)<.7)continue;
        local.add(m.getVertexPosition(j,new V()).applyMatrix4(m.matrixWorld));n++;
      }
    });
    assert.ok(n>20);
    local.divideScalar(n);
    const reach=local.distanceTo(pos(hand));
    hand.worldToLocal(local);
    arms.push({id:r.id,upper,lower,hand,palm,local,reach,axis:body(side+'_upper_arm'),forearm:body(side+'_forearm')});
  }
}
assert.equal(arms.length,21);
const signed=(u,v,axis)=>deg*Math.atan2(u.clone().cross(v).dot(axis),u.dot(v));
const along=o=>new V(0,0,-1).applyQuaternion(orientation(o));
const renderedElbows=[],renderedWrists=[],solverWrists=[],solverElbows=[],contact=[],headDrift=[],palmDrift=[];
sim.reset(31);
for(let tick=0;tick<50*Number(process.argv[2]??12);tick++){
  sim.tick();
  const before=sim.pack.data.qpos.slice();move(sim.pose());
  for(const skin of skins){skin.update();skin.root.updateMatrixWorld(true)}
  assert.deepEqual(sim.pack.data.qpos,before);
  if(tick<200)for(const a of ankles){
    const actual=a.ankle(),render=a.drawn(),sole=a.sole();
    if(!tick){a.zero=actual;a.bind=render;a.flat=sole}
    a.physical.push(actual.angleTo(a.zero)*deg);
    a.visible.push(render.angleTo(a.bind)*deg);
    a.outsole.push(sole.angleTo(a.flat)*deg);
    a.errors.push(Math.abs(a.physical.at(-1)-a.visible.at(-1)));
  }
  for(const {body,skull,offset} of heads)headDrift.push(orientation(body).multiply(offset).angleTo(orientation(skull))*deg);
  for(const a of arms){
    const shoulder=pos(a.upper),elbow=pos(a.lower),wrist=pos(a.hand),hand=a.hand.localToWorld(a.local.clone());
    const axis=new V(0,-1,0).applyQuaternion(orientation(a.axis));
    const upper=elbow.clone().sub(shoulder),lower=wrist.clone().sub(elbow);
    renderedElbows.push(signed(upper,lower,axis));
    renderedWrists.push(Math.abs(signed(lower,hand.clone().sub(wrist),axis)));
    solverWrists.push(Math.abs(signed(along(a.forearm),along(a.palm),axis)));
    solverElbows.push(signed(along(a.axis),along(a.forearm),axis));
    const target=a.palm.localToWorld(new V(0,0,-a.reach));
    palmDrift.push(hand.distanceTo(target)*100);
    if(target.y<.09)contact.push(Math.abs(hand.y-target.y)*100);
  }
}
sim.dispose();for(const skin of skins)skin.dispose();
assert.equal(ankles.length,2);
for(const a of ankles){
  console.log('Office worker',a.name,'max change from first frame, degrees (physics, rig, shoe, error)',
    [a.physical,a.visible,a.outsole,a.errors].map(v=>Math.max(...v).toFixed(4)));
  assert.ok(Math.max(...a.errors)<.01,'ankle bone lost the simulated rotation');
  if(a.outsole.length>=200)assert.ok(Math.max(...a.outsole)>8,'office worker shoe froze to shin');
}
for(const [label,v] of Object.entries({solverElbows,renderedElbows,solverWrists,renderedWrists,headDrift,palmDrift,contact})){
  v.sort((a,b)=>a-b);
  console.log(label,v.length,'min, median, p95, p99, max',[0,.5,.95,.99,1].map(x=>v[Math.floor(x*(v.length-1))]?.toFixed(3)).join(' '));
}
assert.ok(renderedElbows[0]>=-.01 && renderedElbows.at(-1)<140.01,'elbow hinge exceeded its drawn limits');
assert.ok(renderedWrists.at(-1)<70.01,'wrist flipped');
assert.ok(headDrift.at(-1)<3.62,'skull movement ceased following its physical frame');
const percentile=(a,p)=>a[Math.floor(p*(a.length-1))];
for (const [measured,drawn] of [[solverWrists,renderedWrists],[solverElbows,renderedElbows]]) {
  assert.ok(Math.abs(percentile(measured,.5)-percentile(drawn,.5))<1,'normal motion changed');
}
assert.ok(percentile(palmDrift,.95)<2.5,'palm centres separated from physical hands');
assert.ok(contact.length>0 && percentile(contact,.95)<1.75,'low palms drifted off the floor');
