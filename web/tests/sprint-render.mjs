// Exercise the actual packet and solver pose paths. In Node only, strip the
// GLB materials before parsing. Geometry, skin weights and all four reductions
// are the same ones used by the browser. This test never writes a motion bank.
import assert from 'node:assert/strict';
import {groundCheck} from './check-ground-stride.mjs';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {resources} from '../training/evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {Promotion,applyPromotionFrame} from '../src/promotion.ts';
import {CrowdBlend} from '../src/crowdBlend.ts';
import {gait} from '../src/promotionWalk.ts';
import {sprintStrides} from '../src/sprintStrides.ts';
import {sprintBank,loadSprints} from '../src/sprintBank.ts';
import {Skin} from '../src/skin.ts';
import {buildMassRenderer} from '../src/massRenderer.ts';
import {knockBank} from '../src/knockPose.ts';

const file=name=>readFile(new URL('../public/'+name,import.meta.url));
const floats=async name=>{const b=await file(name);return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)};
const [mj,assets]=await resources();
const raw=await file('promotion.bin');
function handoff(waves){
  const world=new Horde(mj,assets,7,undefined,false,33,false,undefined,false,false,
    {swarm:waves,waves,expanded:waves,treads:true,travel:true});
  const pool=new Promotion(world,raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  try{
    assert.equal(pool.flow.half,waves?74:50);
    // A proxy promoted outside the original yard must see identical walls
    // during its collision probe and in the live solver.
    for(const name of ['geom_pos','geom_size'])assert.deepEqual(world.pack.model[name],pool.check.model[name]);
    pool.steps=4;pool.flow.waves?.run.fill(.2);
    const a=pool.frame();
    pool.steps=5;pool.flow.waves?.run.fill(.8);
    return {bind:world.binding(),flow:pool.flow,a,b:pool.frame()};
  }finally{pool.dispose();world.dispose()}
}
const {bind,flow,a,b}=handoff(true),legacy=handoff(false).a;
const tape=await floats('crowd-walk.bin'),[,n,count,dt]=tape;
const frames=Array.from({length:count},(_,i)=>{
  const p=4+7*i*n;
  return {pos:tape.subarray(p,p+3*n),rot:tape.subarray(p+3*n,p+7*n),t:i*dt};
});
const loops=bind.rigs.map((r,i)=>gait(r,bind.rigs[i+1]?.root??n,bind,frames));

// Re-encode the same walk in the secondary format. A shorter represented
// sample interval passes the speed gate for this in-memory round trip.
const k=1,root=bind.rigs[k].root,size=bind.rigs[k+1].root-root;
const {start,end,dx,dy,distance}=loops[k],bytes=[91,1,1,k,size,end-start,.07,dx,dy];
for(let i=start;i<=end;i++){
  const {pos,rot}=frames[i===end?start:i];
  const coords=pos.slice(3*root,3*(root+size));
  if(i===end)for(let j=0;j<coords.length;j+=3){coords[j]+=dx;coords[j+1]+=dy}
  bytes.push(...coords,...rot.subarray(4*root,4*(root+size)));
}
const data=Float32Array.from(bytes),distances=[0,distance];
const fixture=sprintBank(data,bind,frames,distances);
assert.equal(fixture[k].offset,0);
assert.ok(fixture[k].error<1e-6);
assert.throws(()=>sprintBank(data.subarray(0,-1),bind,frames,distances));
assert.ok(!sprintBank(data,bind,frames,[0,distance+.08])[1]);
// The raw end sample is used to close the loop, including antipodal q and -q.
const mismatch=data.slice(),last=mismatch.length-7*size;
mismatch[last+2]+=.04;
for(let j=last+3*size;j<mismatch.length;j++)mismatch[j]*=-1;
const corrected=sprintBank(mismatch,bind,frames,distances)[1];
assert.ok(Math.abs(corrected.poses[0].pos[2]-fixture[1].poses[0].pos[2]-.02)<1e-6);
assert.ok(corrected.poses[0].rot.every((q,i)=>Math.abs(q-fixture[1].poses[0].rot[i])<1e-6));
assert.deepEqual(corrected.poses[4].pos,fixture[1].poses[4].pos);
const invalid=data.slice();
invalid[9+3*size]=NaN;
assert.ok(!sprintBank(invalid,bind,frames,distances)[1]);
assert.deepEqual(await loadSprints({...bind,waves:false},frames),[]);
assert.deepEqual(await loadSprints({...bind,waves:true},frames),[]); // offline in Node

const deployed=sprintStrides.some(d=>d>0);
const bank=deployed?sprintBank(await floats('sprint.bin'),bind,frames):fixture;
if(deployed)for(const [i,length] of sprintStrides.entries()){
  if(!length)continue;
  assert.ok(bank[i],'failed gate for '+bind.rigs[i].id);
  assert.equal(bank[i].cycles,i===5?2:1);
}

assert.equal(legacy.run,undefined);
assert.equal(b.run.byteLength,22);
assert.equal(b.run[0],204);
const blend=new CrowdBlend(flow);
blend.sample(flow,4.5/30,a,b);
assert.ok(Math.abs(flow.waves.run[0]-.5)<1e-6);
applyPromotionFrame(flow,legacy);
assert.ok(flow.waves.run.every(u=>u===0));
assert.throws(()=>applyPromotionFrame(flow,{...a,run:a.run.subarray(1)}));
const knocks=knockBank(await floats('crowd-knock.bin')),scene=new T.Scene();
globalThis.location={search:''};
globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(128)})})})};
Skin.load=async(url,...rest)=>{
 const glb=await file(url);
 const end=20+glb.readUInt32LE(12),json=JSON.parse(glb.subarray(20,end));
 for(const m of json.meshes)for(const p of m.primitives)delete p.material;
 delete json.materials;delete json.textures;delete json.images;
 glb.fill(32,20,end);glb.write(JSON.stringify(json),20);
 const b=glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length);
 const {scene}=await new GLTFLoader().parseAsync(b,'');
 scene.traverse(o=>{if(o.isSkinnedMesh)o.material.map=new T.Texture()});
 return new Skin(scene,...rest);
};
const renderer={capabilities:{maxTextureSize:4096},domElement:{height:875}};
const draw=await buildMassRenderer(renderer,scene,bind,frames,flow.count,knocks,undefined,bank);
const camera=new T.PerspectiveCamera(45,16/9,.1,200);
camera.position.set(0,.9,2);camera.lookAt(0,.9,0);
flow.x.fill(0);flow.y.fill(0);flow.yaw.fill(0);flow.waves.run.fill(.7);

function compile(material){
 const s={uniforms:{},vertexShader:'void main(){\n#include <batching_vertex>\n#include <begin_vertex>\n#include <beginnormal_vertex>\ngl_Position=vec4(transformed+objectNormal,1.);\n}'};
 material.onBeforeCompile(s);
 return s;
}
function validateVertex(code){
 const src='#version 300 es\n#define attribute in\nprecision highp float;\nprecision highp int;\nin vec3 position;\nin vec3 normal;\n'+code;
 const info=spawnSync('glslangValidator',['--stdin','-S','vert'],{input:src,encoding:'utf8'});
 if(info.error?.code==='ENOENT')return;
 if(info.status!==0)throw Error(info.stdout+' '+info.stderr);
}

const batches=()=>scene.children[0].children.filter(o=>o.count&&o.geometry.getAttribute('tracePhase'));
assert.equal(draw.update(camera,flow).near,flow.count);
const plain=batches().find(o=>o.geometry.getAttribute('tracePhase').itemSize===3);
for(const material of [plain.material,plain.customDepthMaterial]){
  const s=compile(material);
  assert.equal(s.uniforms.traceSprint,undefined);
  validateVertex(s.vertexShader);
}
const results=[];
for(const [i,cycle] of bank.entries()){
  if(!cycle)continue;
  const proxy=flow.rig.indexOf(i),inspect={proxy,other:proxy};
  const length=loops[i].end-loops[i].start;
  let floor=Infinity,extra=0,wrap=0,slip=0,samples=0;
  for(const [lod,d] of [2,9,19,50].entries()){
    camera.position.z=d;
    const counts=draw.update(camera,flow,inspect);
    assert.equal(counts[['near','textured','mid','far'][lod]],1);
    for(const mesh of batches()){
      const phase=mesh.geometry.getAttribute('tracePhase');
      assert.equal(phase.itemSize,4);
      assert.ok(Math.abs(phase.getW(0)-.7)<1e-6);
      assert.equal(phase.updateRanges[0].count,4);
      const shader=compile(mesh.material),u=shader.uniforms;
      if(!lod){
        const depth=compile(mesh.customDepthMaterial);
        assert.deepEqual(depth.uniforms.traceSprint,u.traceSprint);
        validateVertex(shader.vertexShader);
        validateVertex(depth.vertexShader);
      }
      const {x,y,z,w}=u.traceSprint.value;
      assert.deepEqual([x,y,z,w],[cycle.cycles/length,cycle.offset,cycle.poses.length,length+1]);
      const size=u.traceSize.value*4,data=u.traceTexture.value.image.data;
      extra+=size*(z+1)*2;
      assert.deepEqual(data.subarray(size*w,size*(w+1)),data.subarray(size*(w+z),size*(w+z+1)));
      if(!lod){
        // Inspect the decoded mesh at the seam. Also report how far low
        // vertices travel when they remain within 24 mm of the floor.
        const stride=deployed?sprintStrides[i]/cycle.cycles:distance;
        let seam=0;
        for(let t=0;t<z;t++){
          let feet=0,error=0;
          for(let j=0;j<size;j+=4){
            const a=size*(w+t)+j,b=size*(w+((t+z-1)%z))+j;
            const x=(data[a]-data[b])/8192,y=(data[a+1]-data[b+1])/8192,h=(data[a+2]-data[b+2])/8192;
            if(!t)seam+=x*x+y*y+h*h;
            if(Math.max(data[a+1],data[b+1])<32768+.024*8192){
              error+=Math.hypot(x+stride/z,h);feet++;
            }
          }
          if(feet){slip+=error/feet;samples++}
        }
        wrap=Math.max(wrap,Math.sqrt(4*seam/size));
      }
      for(let j=0;j<size*(z+1);j++){
        const value=data[size*w+j];
        if(!lod&&(j&3)===1)floor=Math.min(floor,(value-32768)/8192);
        if(!deployed&&(j&3)!==3)assert.ok(Math.abs(value-data[j])<=2,'registration drift');
      }
    }
  }
  assert.ok(Math.abs(floor)<.055,'floor clearance '+floor);
  // Raised feet and a fall must win over run pose selection.
  flow.steps.stepRight[proxy]=.2;
  draw.update(camera,flow,inspect);
  assert.equal(batches()[0].geometry.getAttribute('tracePhase').getZ(0),1);
  flow.steps.stepRight[proxy]=0;
  flow.knockdown[proxy]=.6;
  draw.update(camera,flow,inspect);
  assert.equal(batches()[0].geometry.getAttribute('tracePhase').getZ(0),1);
  flow.knockdown[proxy]=-1;
  const {speed,offset,error,seam}=cycle;
  assert.ok(samples>0&&wrap<.18,'invalid ground contact or seam');
  results.push({rig:bind.rigs[i].id,speed,offset,error,seam,floor,wrap,slip:slip/samples,extra});
}
assert.ok(results.length>0);
console.log(JSON.stringify({deployed,results,tableBytes:draw.tableBytes},null,2));
groundCheck({draw,flow,loops,batches,camera,compile,sprintStrides});
draw.dispose();

