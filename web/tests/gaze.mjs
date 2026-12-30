// Exercise real indexed skin geometry in Node without a browser or image decoder.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Eyes} from '../src/eyes.ts';

const file=path=>readFile(new URL('../public/lab/'+path,import.meta.url));
const rigs=JSON.parse(await file('manifest.json')).rigs;
const V=T.Vector3,Q=T.Quaternion,X=new V(1,0,0),deg=Math.PI/180;
const heads=[];
for(const name of rigs){
  const glb=await file('zombies/'+name+'.glb');
  // Strip material references in an in-memory copy of the JSON chunk. Keep
  // it the same length so buffer offsets and skin weights stay untouched.
  const end=20+glb.readUInt32LE(12);
  const json=JSON.parse(glb.subarray(20,end));
  for(const mesh of json.meshes)for(const p of mesh.primitives)delete p.material;
  delete json.materials;delete json.images;delete json.textures;
  const chunk=JSON.stringify(json);
  assert.ok(Buffer.byteLength(chunk)<=end-20);
  glb.fill(32,20,end);glb.write(chunk,20);
  const {scene}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'');
  const root=new T.Group();root.add(scene);root.rotation.y=Math.PI/2;root.updateMatrixWorld(true);
  const eyes=new Eyes(root,X);
  assert.ok(eyes.present,name);
  const head=root.getObjectByName('Head'),surface=root.getObjectByName('Corneas');
  const bind=head.getWorldQuaternion(new Q()),parent=head.parent.getWorldQuaternion(new Q());
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  if(name!=='hoodie_premium'){
    assert.equal(surface.geometry.index.count,512*3);
    assert.ok(surface.geometry.attributes.position.array.every(Number.isFinite));
    surface.material.onBeforeCompile(shader);
  }else assert.ok(!surface);
  const nodes=['RightEye','LeftEye'].map(n=>root.getObjectByName(n));
  const zero=nodes.map(n=>n.getWorldQuaternion(new Q()).invert());
  const origin=head.getWorldPosition(new V()),target=origin.clone().add(new V(2.1,.19,-.31));
  for(const [yaw,pitch,roll] of [[0,0,0],[14,8,-36],[-11,-19,17],[90,70,0],[-140,-78,-60]]){
    const turn=new Q().setFromEuler(new T.Euler(roll*deg,yaw*deg,-pitch*deg,'YZX'));
    head.quaternion.copy(parent).invert().multiply(turn).multiply(bind);
    root.updateMatrixWorld(true);
    const inside=Math.abs(yaw)<50;
    eyes.update(target,inside?0:.01);
    for(const [j,node] of nodes.entries()){
      const look=X.clone().applyQuaternion(node.getWorldQuaternion(new Q()).multiply(zero[j]));
      const direct=target.clone().sub(node.getWorldPosition(new V())).normalize();
      if(inside)assert.ok(look.angleTo(direct)<.01*deg,name+' target');
      assert.ok(look.angleTo(X.clone().applyQuaternion(turn))<=(surface?42.01:53)*deg,name+' socket');
      if(surface){
        const v=shader.uniforms.gaze.value[j];
        const visible=new V(v.z,v.y,-v.x).applyQuaternion(turn);
        assert.ok(visible.distanceTo(look)<1e-6,name+' shader');
      }
    }
  }
  head.quaternion.copy(parent).invert().multiply(bind);
  root.updateMatrixWorld(true);
  eyes.update(target,0);
  heads.push({name,eyes});
}
assert.equal(heads.length,26);
assert.equal(new Set(heads.map(h=>h.name)).size,26);
assert.ok(heads.some(h=>h.name==='hoodie_premium'));
console.log('OK: all 52 eye nodes on the actual GLBs, 25 paired surfaces, shader direction, moving target and sudden head turns.');
const p=new V(3,1.62,0),runs=[];
for(let i=0;i<2400;i++){
  p.z=Math.sin(i*.016);
  const start=performance.now();
  for(const {eyes} of heads)eyes.update(p,.016);
  if(i>=400)runs.push(performance.now()-start);
}
runs.sort((a,b)=>a-b);
console.log('CPU time for 26 gaze updates per frame, excluding rendering. Median',runs[1000].toFixed(3),'ms, p95',runs[1900].toFixed(3),'ms.');
