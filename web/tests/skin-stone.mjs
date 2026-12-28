// Use deployed mesh weights and both sides of the live interpolation in Node.
// No renderer, textures, changed contacts, replay files or simulation hooks.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {resources} from '../training/evaluate.mjs';
import {Incline} from '../src/incline.ts';
import {inclineFile} from '../src/climbRuns.ts';
import {Skin} from '../src/skin.ts';

const file=name=>readFile(new URL('../public/'+name,import.meta.url));
const V=T.Vector3,Q=T.Quaternion,deg=Math.PI/180;
const [mj,assets]=await resources();
const glb=await file('lab/zombies/hoodie_teen.glb');
const end=20+glb.readUInt32LE(12),json=JSON.parse(glb.subarray(20,end));
for(const m of json.meshes)for(const p of m.primitives)delete p.material;
delete json.materials;delete json.textures;delete json.images;
assert.ok(Buffer.byteLength(JSON.stringify(json))<=end-20);
glb.fill(32,20,end);glb.write(JSON.stringify(json),20);
const raw=glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length);
const vec=(a,i)=>new V(a[3*i],a[3*i+2],-a[3*i+1]);
const rot=(a,i)=>new Q(a[4*i+1],a[4*i+2],a[4*i+3],a[4*i]);

function stats(arr){
  assert.ok(arr.length&&arr.every(Number.isFinite));
  const a=arr.slice().sort((x,y)=>x-y),q=t=>a[Math.round((a.length-1)*t)];
  return {mean:a.reduce((s,x)=>s+x,0)/a.length,median:q(.5),p95:q(.95),max:q(1)};
}

function sampleHand(scene,bone){
  const pos=bone.getWorldPosition(new V()),inv=bone.getWorldQuaternion(new Q()).invert();
  const centre=new V(),points=[],triangles=[];
  scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const k=m.skeleton.bones.indexOf(bone),{skinWeight:w,skinIndex:b}=m.geometry.attributes;
    const vertices=new Map();
    for(let i=0;i<w.count;i++)for(let j=0;j<4;j++)if(b.getComponent(i,j)===k&&w.getComponent(i,j)>.5){
      const v=m.getVertexPosition(i,new V()).applyMatrix4(m.matrixWorld);
      centre.add(v.clone().sub(pos));
      points.push({m,i,v,bind:v.clone()});
      vertices.set(i,v);
    }
    const index=m.geometry.index;
    for(let i=0;i<index.count;i+=3){
      const a=vertices.get(index.getX(i)),b=vertices.get(index.getX(i+1)),c=vertices.get(index.getX(i+2));
      if(a&&b&&c)triangles.push(new T.Triangle(a,b,c));
    }
  });
  // With the arms outstretched the palms face down. Project the bind
  // direction across the wrist-to-palm vector to allow for the actual rig.
  const down=new V(0,-1,0);
  const normal=down.addScaledVector(centre,-down.dot(centre)/centre.lengthSq()).normalize().applyQuaternion(inv);
  assert.ok(points.length>500&&triangles.length>500);
  return {bone,normal,points,triangles};
}

async function make(bind,hold){
  const world=new T.Group();world.rotation.x=-Math.PI/2;
  const nodes=bind.names.map(()=>new T.Group());
  world.add(...nodes);
  const rig=bind.rigs[0],index=n=>bind.names.indexOf(n+rig.suffix);
  const {scene}=await new GLTFLoader().parseAsync(raw.slice(),'');
  const skin=new Skin(scene,n=>nodes[index(n)]??null,world.quaternion,{
    pos:n=>index(n)<0?null:vec(bind.rest.pos,index(n)),
    quat:n=>index(n)<0?null:rot(bind.rest.rot,index(n)),
    skull:rig.skull?{at:new V(rig.skull.x,rig.skull.z,-rig.skull.y),r:rig.skull.r}:null
  },true);
  const hands=skin.hands.map(h=>({h,...sampleHand(scene,h.bone),roll:0,flex:0}));
  if(hold)skin.setHandholds(bind.banks.filter(b=>b.name.startsWith('bank_stone_')));
  const v=new V(),q=new Q(),tmp=new V();
  let bindError=0;
  for(const hand of hands)for(const {i,m,bind:b} of hand.points){
    bindError=Math.max(bindError,m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld).distanceTo(b));
  }
  // A changed weight split must still reproduce the original bind pose.
  assert.ok(bindError<.0005,'bind drift '+bindError);
  function draw(a,b,alpha,t){
    nodes.forEach((o,i)=>{
      o.position.fromArray(a.pos,i*3).lerp(v.fromArray(b.pos,i*3),alpha);
      o.quaternion.slerpQuaternions(rot(a.rot,i),rot(b.rot,i),alpha);
    });
    world.updateMatrixWorld(true);
    skin.update(a.palm,b.palm,alpha,t);
    skin.root.updateMatrixWorld(true);
  }
  const stone=bind.banks.find(b=>b.name.startsWith('bank_stone_'));
  const [x,y,z]=stone.pos,[w,d,r]=stone.size,H=z+r;
  const box=new T.Box3(new V(x-w,z-r,-y-d),new V(x+w,H,-y+d));
  const inner=new T.Box3();
  const limits={maxBend:0,minElbow:180,maxElbow:0,maxTwist:0,maxExtension:0,rollRate:0,fingerRate:0};
  const active=[],approach=[];
  function check(t,dt,a,b,alpha){
    draw(a,b,alpha,t);
    for(const hand of hands){
      const {h,bone,points,triangles,normal}=hand;
      const elbow=skin.hinge(h.upper,h.lower)+h.forearm.bend-h.arm.bend;
      const wrist=skin.hinge(h.lower,h.body)+h.hand.bend-h.forearm.bend;
      const flex=h.fingers?.bend??0;
      limits.maxBend=Math.max(limits.maxBend,Math.abs(wrist)/deg);
      limits.minElbow=Math.min(limits.minElbow,elbow/deg);
      limits.maxElbow=Math.max(limits.maxElbow,elbow/deg);
      limits.maxTwist=Math.max(limits.maxTwist,Math.abs((h.side==='left'?-25:25)+(h.hand.roll-h.forearm.roll)/deg));
      limits.maxExtension=Math.max(limits.maxExtension,flex/deg);
      limits.rollRate=Math.max(limits.rollRate,Math.abs(h.hand.roll-hand.roll)/dt);
      limits.fingerRate=Math.max(limits.fingerRate,Math.abs(flex-hand.flex)/dt);
      hand.roll=h.hand.roll;hand.flex=flex;
      const p=a.palm[h.side],second=b.palm[h.side];
      // Count a display midpoint as planted only with bracketing contact.
      const mark=p&&(!alpha||second)&&Math.abs(p.z-H)<.025?new V(p.x,p.z,-p.y):null;
      if(mark&&alpha)mark.lerp(new V(second.x,second.z,-second.y),alpha);
      if(!mark&&box.distanceToPoint(bone.getWorldPosition(v))>.29)continue;
      let deepest=0,vertex=0,gap=Infinity;
      for(const {m,i,v} of points){
        m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
        vertex=Math.max(vertex,Math.min(w-Math.abs(v.x-x),d-Math.abs(v.z+y),H-v.y,v.y-z+r));
      }
      // A triangle can enter a stone corner before any vertex does. Find
      // maximum depth against successively shrunken boxes to within 0.05 mm.
      deepest=vertex;
      inner.copy(box).expandByScalar(-deepest);
      for(const tri of triangles){
        if(mark)gap=Math.min(gap,tri.closestPointToPoint(mark,tmp).distanceTo(mark));
        if(!inner.intersectsTriangle(tri))continue;
        let hi=Math.min(w,d,r);
        while(hi-deepest>.00005){
          const m=(hi+deepest)/2;
          if(inner.copy(box).expandByScalar(-m).intersectsTriangle(tri))deepest=m;
          else hi=m;
        }
        inner.copy(box).expandByScalar(-deepest);
      }
      if(mark){
        const tilt=normal.clone().applyQuaternion(bone.getWorldQuaternion(q)).angleTo(new V(0,-1,0))/deg;
        active.push({side:h.side,t,tilt,depth:1000*deepest,vertex:1000*vertex,mark:1000*gap});
      }else if(deepest>0)approach.push({t,side:h.side,depth:1000*deepest});
    }
  }
  function results(){
    assert.ok(limits.maxBend<=70.001&&limits.minElbow>=-.001&&limits.maxElbow<=140.001);
    assert.ok(limits.maxExtension<=35.001&&limits.maxTwist<=35);
    assert.ok(limits.rollRate<=10.51&&limits.fingerRate<=7.01);
    const statsFor=k=>stats(active.map(row=>row[k]));
    return {n:active.length,upward:active.filter(row=>row.tilt>90).length,
      bindErrorMM:bindError*1000,depthMM:statsFor('depth'),vertexMM:statsFor('vertex'),tiltDeg:statsFor('tilt'),
      contactToMeshMM:statsFor('mark'),limits,
      other:{n:approach.length,depthMM:stats(approach.map(r=>r.depth))}};
  }
  return {check,results,skin,active};
}

const report=[];
for(const key of ['steady','catch']){
  const cfg=JSON.parse(await file(inclineFile(key)+'.json'));
  const h=new Incline(mj,assets,cfg),bind=h.binding();
  h.reset();
  const frames=[h.frame()];
  for(let i=0;i<cfg.seconds*50;i++){h.tick();frames.push(h.frame())}
  h.dispose();
  for(const hz of [24,30,50,60,120]){
    const [plain,brace]=await Promise.all([make(bind,false),make(bind,true)]);
    for(let k=0;k<=cfg.seconds*hz;k++){
      const t=k/hz,at=k*50/hz,i=Math.floor(at),alpha=at-i;
      for(const s of [plain,brace])s.check(t,1/hz,frames[i],frames[i+1]??frames[i],alpha);
    }
    assert.deepEqual(plain.active.map(a=>a.t),brace.active.map(a=>a.t));
    const before=plain.results(),after=brace.results();
    assert.ok(before.n>=10&&after.depthMM.mean<before.depthMM.mean*.4);
    assert.ok(after.depthMM.max<12&&after.contactToMeshMM.mean<20);
    assert.equal(after.upward,0);
    report.push({key,hz,before,after});
    plain.skin.dispose();brace.skin.dispose();
  }
}
console.log(JSON.stringify(report,(_,v)=>typeof v==='number'?+v.toFixed(4):v,2));
