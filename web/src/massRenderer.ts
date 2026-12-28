// Instanced, fully 3D crowd. Only the movement layer owns world-space travel. We sample
// each real lab rig once against its own solver poses and remove the lane displacement.
// Walkers use two texel reads per vertex. Less frequent falls and recoveries
// share a single small joint palette across all resolutions of the rig.
import * as T from 'three';
import { MeshoptSimplifier as simplify } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { StepIK, legBones, legPose } from './stepIK.ts';
import { GroundStride, ShoeTrace } from './groundStride.ts';
import { Skin } from './skin.ts';
import type { SprintBank, SprintCycle } from './sprintBank.ts';
import { sprintStrides } from './sprintStrides.ts';
import type { Binding, Frame } from './hordeWorld.ts';
import { knockBlend, knockFrame, knockTiming, type KnockTrace } from './knockPose.ts';

type Sample = Pick<Frame, 'pos' | 'rot' | 't'>;
type Flow = {
  count:number; rig:Uint8Array; phase:Float32Array; x:Float32Array; y:Float32Array;
  yaw:Float32Array; z:Float32Array; stride?:Float32Array; waves?:{run:Float32Array};
  steps:{
    stepLeft:Float32Array;stepRight:Float32Array;stepHip:Float32Array;
    stepLX:Float32Array;stepLY:Float32Array;stepRX:Float32Array;stepRY:Float32Array;
  };
  knockdown:Float32Array; knockYaw:Float32Array; knockSide:Int8Array;
};
import { gait, walkBearing, walkLocal } from './promotionWalk.ts';
type Submesh = {source:T.SkinnedMesh; map:T.CanvasTexture; colors:Float32Array};
type Batch = {mesh:T.InstancedMesh; phase:T.InstancedBufferAttribute; tris:number};
const width = 1024; // ten bits of texel address
const levels = [0,1,2,3];
const vec = (a:Float32Array,i:number)=>new T.Vector3(a[3*i],a[3*i+2],-a[3*i+1]);
const quat = (a:Float32Array,i:number)=>new T.Quaternion(a[4*i+1],a[4*i+2],a[4*i+3],a[4*i]);

// Keep texture seams on the two closest levels. On cheaper levels use
// linear albedo per vertex to collapse through UV islands without a smear.
function sampleMap(source:T.SkinnedMesh,size:number):Submesh {
  const mat=source.material as T.MeshStandardMaterial, img=mat.map!.image as ImageBitmap;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(img,0,0,size,size);
  const map=new T.CanvasTexture(canvas); map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  const data=ctx.getImageData(0,0,size,size).data, uv=source.geometry.getAttribute('uv');
  const colors=new Float32Array(uv.count*3),color=new T.Color();
  for(let i=0;i<uv.count;i++){
    const x=Math.min(size-1,Math.max(0,Math.floor(uv.getX(i)*size)));
    const y=Math.min(size-1,Math.max(0,Math.floor(uv.getY(i)*size)));
    const k=4*(x+size*y);
    color.setRGB(data[k]/255,data[k+1]/255,data[k+2]/255,T.SRGBColorSpace).multiply(mat.color).toArray(colors,3*i);
  }
  return {source,map,colors};
}

function reduce(part:Submesh,target:number,level:number) {
  const g=part.source.geometry, pos=g.attributes.position.array as Float32Array, norm=g.attributes.normal.array as Float32Array;
  const source=g.index!.array as Uint16Array|Uint32Array, n=Math.min(target*3,source.length);
  let indices;
  if(level<2)indices=simplify.simplify(source,pos,3,n,1)[0];
  else{
    // Silhouette alone leaves random black/white triangles where a vest,
    // face or jacket changes colour. Retain the main albedo boundaries.
    const attrs=new Float32Array(pos.length*2);
    for(let i=0;i<pos.length;i++){
      const j=Math.floor(i/3)*6+i%3;
      attrs[j]=norm[i];attrs[j+3]=Math.sqrt(part.colors[i]);
    }
    indices=simplify.simplifyWithAttributes(source,pos,3,attrs,6,[.028,.028,.028,.067,.067,.067],null,n,1,['Permissive','Prune'])[0];
    // A separate small head mesh can be pruned in its entirety at the
    // farthest LOD. Keep its silhouette and never allocate a zero-row atlas.
    if(!indices.length)indices=simplify.simplifyWithAttributes(source,pos,3,attrs,6,[.028,.028,.028,.067,.067,.067],null,n,1,['Permissive'])[0];
  }
  const [remap,count]=simplify.compactMesh(indices), vertices=new Uint32Array(count);
  for(let i=0;i<remap.length;i++)if(remap[i]<count)vertices[remap[i]]=i;
  const geometry=new T.BufferGeometry(), uv=g.getAttribute('uv');
  const colors=new Float32Array(count*3),coords=new Float32Array(count*2);
  for(let j=0;j<count;j++){
    const i=vertices[j];
    if(level<2){coords[2*j]=uv.getX(i);coords[2*j+1]=uv.getY(i)}
    else for(let c=0;c<3;c++)colors[3*j+c]=part.colors[3*i+c];
  }
  geometry.setIndex(new T.BufferAttribute(indices,1));
  if(level<2)geometry.setAttribute('uv',new T.BufferAttribute(coords,2));
  else geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  return {geometry,vertices};
}

// Each row of the table is one solver sample, in the same Y-up space as the solo lab.
// Bone matrices include bind offsets and the exact Skin.update() head and hand treatment.
function poseTable(part:Submesh, vertices:Uint32Array, poses:Float32Array[]) {
  const g=part.source.geometry, n=vertices.length, samples=poses.length;
  // 8 bytes per sample. Positions are local to the measured pelvis, so
  // a signed +/-4 m range keeps <.07 mm error. Octahedral normals use
  // the final 16 bits, including on the cheapest LOD.
  const h=Math.ceil(samples*n/width), data=new Uint16Array(h*width*4);
  const p=g.getAttribute('position'),normal=g.getAttribute('normal');
  const joints=g.getAttribute('skinIndex'),weights=g.getAttribute('skinWeight');
  for(let j=0;j<n;j++){
    const i=vertices[j],x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
    for(let t=0;t<samples;t++){
      const m=poses[t];
      let X=0,Y=0,Z=0,A=0,B=0,C=0;
      for(let b=0;b<4;b++){
        const w=weights.getComponent(i,b);
        if(w===0)continue;
        const k=16*joints.getComponent(i,b);
        X+=w*(m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12]);
        Y+=w*(m[k+1]*x+m[k+5]*y+m[k+9]*z+m[k+13]);
        Z+=w*(m[k+2]*x+m[k+6]*y+m[k+10]*z+m[k+14]);
        A+=w*(m[k]*nx+m[k+4]*ny+m[k+8]*nz);
        B+=w*(m[k+1]*nx+m[k+5]*ny+m[k+9]*nz);
        C+=w*(m[k+2]*nx+m[k+6]*ny+m[k+10]*nz);
      }
      if(!(Math.max(Math.abs(X),Math.abs(Y),Math.abs(Z))<3.999))throw Error('Invalid local crowd pose');
      const v=4*(t*n+j),f=1/(Math.abs(A)+Math.abs(B)+Math.abs(C)+1e-12);
      data[v]=Math.round(32768+X*8192);data[v+1]=Math.round(32768+Y*8192);data[v+2]=Math.round(32768+Z*8192);
      const sx=C>=0?A*f:(A<0?-1:1)*(1-Math.abs(B)*f),sy=C>=0?B*f:(B<0?-1:1)*(1-Math.abs(A)*f);
      data[v+3]=Math.round(sx*127.5+127.5)+Math.round(sy*127.5+127.5)*256;
    }
  }
  const texture=new T.DataTexture(data,width,h,T.RGBAIntegerFormat,T.UnsignedShortType);
  texture.internalFormat='RGBA16UI';
  texture.needsUpdate=true;
  return texture;
}

// The fall clips are much longer than a stride. Store just three affine
// rows per bone and skin only instances currently losing their balance.
function jointTable(poses:Float32Array[],slots:number){
  const bones=(poses[0]?.length??16)/16,frames=Math.max(1,poses.length+slots);
  const data=new Float32Array(frames*bones*12);
  for(let t=0;t<poses.length;t++){
    const m=poses[t];
    for(let i=0;i<bones;i++)for(let row=0;row<3;row++){
      const p=12*(t*bones+i)+4*row,k=16*i+row;
      data[p]=m[k];data[p+1]=m[k+4];data[p+2]=m[k+8];data[p+3]=m[k+12];
    }
  }
  const texture=new T.DataTexture(data,bones*3,frames,T.RGBAFormat,T.FloatType);
  texture.needsUpdate=true;
  return texture;
}

function animate(mat:T.Material,texture:T.DataTexture,joint:T.DataTexture,n:number,run?:T.Vector4) {
  mat.onBeforeCompile=shader=>{
    shader.uniforms.traceTexture={value:texture};
    shader.uniforms.traceJoints={value:joint};
    shader.uniforms.traceSize={value:n};
    if(run)shader.uniforms.traceSprint={value:run};
    shader.vertexShader=`
      uniform highp usampler2D traceTexture;
      uniform highp sampler2D traceJoints;
      uniform int traceSize;
      ${run?'#define TRACE_SPRINT':''}
      #ifdef TRACE_SPRINT
        uniform vec4 traceSprint;
        attribute vec4 tracePhase;
      #else
        attribute vec3 tracePhase;
      #endif
      attribute vec4 traceIndices;
      attribute vec4 traceWeights;
      uvec4 sampleBody(int i){return texelFetch(traceTexture,ivec2(i & 1023,i >> 10),0);}
      vec3 decodeNormal(uint w){
        vec2 xy=vec2(uvec2(w,w >> 8u) & uvec2(255u))*(2./255.)-1.;
        vec3 v=vec3(xy,1.-abs(xy.x)-abs(xy.y));
        v.xy-=sign(v.xy)*max(0.,-v.z);
        return normalize(v);
      }
      void poseAt(float t,out vec3 p,out vec3 n){
        int i=int(t)*traceSize+gl_VertexID;
        uvec4 a=sampleBody(i),b=sampleBody(i+traceSize);
        p=(mix(vec3(a.xyz),vec3(b.xyz),fract(t))-32768.)/8192.;
        n=mix(decodeNormal(a.w),decodeNormal(b.w),fract(t));
      }
      vec4 boneRow(int x,float t){
        vec4 row=texelFetch(traceJoints,ivec2(x,int(t)),0);
        return fract(t)==0.?row:mix(row,texelFetch(traceJoints,ivec2(x,int(t)+1),0),fract(t));
      }
      void knockAt(float t,out vec3 p,out vec3 n){
        vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.);
        for(int j=0;j<4;j++){
          float w=traceWeights[j];
          if(w<=0.)continue;
          int i=int(traceIndices[j])*3;
          a+=w*boneRow(i,t);
          b+=w*boneRow(i+1,t);
          c+=w*boneRow(i+2,t);
        }
        vec4 v=vec4(position,1.);
        p=vec3(dot(a,v),dot(b,v),dot(c,v));
        n=normalize(vec3(dot(a.xyz,normal),dot(b.xyz,normal),dot(c.xyz,normal)));
      }
    `+shader.vertexShader
    .replace('#include <batching_vertex>',`
      vec3 traceP=vec3(0.),traceN=vec3(0.);
      if(tracePhase.z<1.){
        #ifdef TRACE_SPRINT
          // Keep the single pair of texel reads at both endpoints.
          if(tracePhase.w<1.)poseAt(tracePhase.x,traceP,traceN);
          if(tracePhase.w>0.){
            vec3 p,n;
            float u=fract(tracePhase.x*traceSprint.x+traceSprint.y);
            float t=traceSprint.w+min(traceSprint.z-.00003,u*traceSprint.z);
            poseAt(t,p,n);
            traceP=mix(traceP,p,tracePhase.w);
            traceN=mix(traceN,n,tracePhase.w);
          }
        #else
          poseAt(tracePhase.x,traceP,traceN);
        #endif
      }
      if(tracePhase.z>0.){
        vec3 otherP,otherN;
        knockAt(tracePhase.y,otherP,otherN);
        traceP=mix(traceP,otherP,tracePhase.z);
        traceN=mix(traceN,otherN,tracePhase.z);
      }
    `)
    .replace('#include <begin_vertex>', 'vec3 transformed=traceP;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(traceN);');
  };
  mat.customProgramCacheKey=()=>run?'mass-trace-sprint-v1':'mass-trace-v3';
}

function buildBatch(part:Submesh, budget:number, level:number, capacity:number, poses:Float32Array[], joint:T.DataTexture, group:T.Group,run?:T.Vector4) {
  const {geometry,vertices}=reduce(part,budget,level);
  const table=poseTable(part,vertices,poses);
  const mat=level===0 ? new T.MeshStandardMaterial({map:part.map,roughness:.85,side:T.DoubleSide}):
    new T.MeshLambertMaterial(level===1?{map:part.map,side:T.DoubleSide}:{vertexColors:true,side:T.DoubleSide});
  animate(mat,table,joint,vertices.length,run);
  for(const [key,attribute] of [['position','position'],['normal','normal'],['skinIndex','traceIndices'],['skinWeight','traceWeights']]){
    const src=part.source.geometry.getAttribute(key),n=src.itemSize;
    const values=key==='skinIndex'?new Uint16Array(vertices.length*n):new Float32Array(vertices.length*n);
    for(let i=0;i<vertices.length;i++)for(let k=0;k<n;k++)values[i*n+k]=src.getComponent(vertices[i],k);
    geometry.setAttribute(attribute,new T.BufferAttribute(values,n));
  }
  const channels=run?4:3;
  const phase=new T.InstancedBufferAttribute(new Float32Array(capacity*channels),channels).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('tracePhase',phase);
  const mesh=new T.InstancedMesh(geometry,mat,capacity);
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled=false;
  mesh.castShadow=level===0; mesh.receiveShadow=level<2; mesh.count=0;
  if(mesh.castShadow){
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
    animate(depth,table,joint,vertices.length,run);mesh.customDepthMaterial=depth;
  }
  group.add(mesh);
  return {mesh,phase,tris:geometry.index!.count/3,table};
}

async function bakeRig(index:number,bind:Binding,frames:readonly Sample[],capacity:number,mobile:boolean,group:T.Group,knock:KnockTrace,sprint?:SprintCycle){
  const r=bind.rigs[index],limit=bind.rigs[index+1]?.root??bind.names.length;
  const loop=gait(r,limit,bind,frames);
  const root=new T.Group();root.rotation.x=-Math.PI/2;
  const bodies=bind.names.slice(r.root,limit).map(()=>new T.Object3D());
  root.add(...bodies);
  const id=(key:string)=>bind.names.indexOf(key+r.suffix), skull=r.skull;
  const skin=await Skin.load('lab/zombies/'+r.id+'.glb',key=>bodies[id(key)-r.root]??null,root.quaternion,{
    pos:key=>id(key)<0?null:vec(bind.rest.pos,id(key)),
    quat:key=>id(key)<0?null:quat(bind.rest.rot,id(key)),
    skull:skull?{at:new T.Vector3(skull.x,skull.z,-skull.y),r:skull.r}:null,
  },true);
  try{
    const parts:Submesh[]=[];
    skin.root.traverse(o=>{
      if((o as T.SkinnedMesh).isSkinnedMesh) parts.push(sampleMap(o as T.SkinnedMesh,mobile?384:768));
    });
    const chain=r.id==='legless'?null:legBones(skin.root),paths:Float32Array[]=[];
    const poses:Float32Array[][]=parts.map(()=>[]);
    const start=frames[loop.start].pos,base=r.root*3, bone=new T.Matrix4();
    const bearing=walkBearing(index),turn=new T.Quaternion(0,0,Math.sin(bearing/2),Math.cos(bearing/2));
    if(Math.abs(Math.atan2(loop.dy,loop.dx)+bearing)>1e-5)throw Error('Crowd walk and angle bank disagree for '+r.id);
    const record=(pos:Float32Array,rot:Float32Array,offset:number,x:number,y:number,local?:[number,number])=>{
      for(let i=0;i<bodies.length;i++){
        const b=bodies[i],j=3*(offset+i),k=4*(offset+i);
        b.position.set(pos[j]-x,pos[j+1]-y,pos[j+2]);
        b.quaternion.set(rot[k+1],rot[k+2],rot[k+3],rot[k]);
        if(local){
          b.position.applyQuaternion(turn);
          b.position.x+=local[0];b.position.y+=local[1];
          b.quaternion.premultiply(turn);
        }
      }
      root.updateMatrixWorld(true);skin.update();skin.root.updateMatrixWorld(true);
      if(chain&&local)paths.push(legPose(chain));
      parts.forEach(({source},j)=>{
        const sk=source.skeleton,matrices=new Float32Array(sk.bones.length*16);
        sk.bones.forEach((b,i)=>{
          bone.multiplyMatrices(b.matrixWorld,sk.boneInverses[i]).multiply(source.bindMatrix).toArray(matrices,i*16);
        });
        poses[j].push(matrices);
      });
    };
    for(let t=loop.start;t<loop.end;t++){
      const a=frames[t],u=(t-loop.start)/(loop.end-loop.start);
      const x=a.pos[base],y=a.pos[base+1];
      record(a.pos,a.rot,r.root,x,y,walkLocal(index,x-start[base]-u*loop.dx,y-start[base+1]-u*loop.dy));
    }
    for(const p of poses)p.push(p[0]); // The last walk frame wraps to the first.
    if(knock.n&&knock.n!==bodies.length)throw Error('Incorrect knockdown rig '+r.id);
    for(let i=0;i<knock.poses.length;i+=7*knock.n)
      record(knock.poses.subarray(i),knock.poses.subarray(i+3*knock.n),0,0,0);
    if(chain)paths.push(paths[0]);
    const first=poses[0].length-(loop.end-loop.start+1);
    const joints=poses.map(list=>jointTable(list.splice(loop.end-loop.start+1),chain?capacity:0));
    const ik=chain?new StepIK(paths,parts.map(p=>p.source.skeleton.bones),poses,joints,first):null;
    // Append a second loop only on rigs with an accepted solver trace.
    // Keep the walk closure and the entire joint-palette address space intact.
    const walkCount=loop.end-loop.start;
    let run:T.Vector4|undefined;
    if(sprint){
      for(const {pos,rot} of sprint.poses){
        record(pos,rot,0,0,0);
        if(chain)paths.push(legPose(chain));
      }
      if(chain)paths.push(paths[walkCount+1]);
      for(const list of poses)list.push(list[walkCount+1]);
      run=new T.Vector4(sprint.cycles/walkCount,sprint.offset,sprint.poses.length,walkCount+1);
    }
    const budgets=mobile?[4600,2250,740,180]:[8400,2850,990,246];
    const batches=levels.map(l=>parts.map((part,j)=>{
      // The detailed hoodie exports torso and skull separately.
      const share=parts.length===1?1:j===0?.76:.24;
      return buildBatch(part,Math.round(budgets[l]*share),l,capacity,poses[j],joints[j],group,run);
    }));
    const shoes=chain?new ShoeTrace(batches[0][0],parts[0].source.skeleton.bones,paths,
      walkCount,loop.distance,sprintStrides[index]):null;
    return {batches,loop,joints,ik,run,shoes,maps:parts.map(p=>p.map)};
  }finally{skin.dispose()}
}

// Contact shading is one draw for the entire visible set. No per-zombie shadow
// cameras or 3D clones. Near meshes also cast full animated shadows.
function contact(group:T.Group,capacity:number) {
  const geo=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 spot;
      void main() {
        spot=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 spot;
      void main(){
        float f=max(0.,1.-dot(spot,spot));
        gl_FragColor=vec4(0.,0.,0.,.51*f*f);
      }`
  });
  const mesh=new T.InstancedMesh(geo,mat,capacity);mesh.count=0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
  group.add(mesh);return mesh;
}

function submit(b:Batch|undefined,mesh:T.InstancedMesh){
  const n=mesh.count;
  mesh.visible=n>0;
  if(!n)return;
  const m=mesh.instanceMatrix;
  m.clearUpdateRanges();m.addUpdateRange(0,n*16);m.needsUpdate=true;
  if(b){
    b.phase.clearUpdateRanges();b.phase.addUpdateRange(0,n*b.phase.itemSize);b.phase.needsUpdate=true;
    const rgb=mesh.instanceColor!;
    rgb.clearUpdateRanges();rgb.addUpdateRange(0,n*3);rgb.needsUpdate=true;
  }
}

export async function buildMassRenderer(renderer:T.WebGLRenderer,scene:T.Scene,bind:Binding,
  frames:readonly Sample[],capacity:number,knocks:KnockTrace[],progress?:(done:number)=>void,sprints:SprintBank=[]) {
  const mobile=renderer.capabilities.maxTextureSize<=4096 || matchMedia('(pointer: coarse)').matches;
  const group=new T.Group();group.name='Crowd • measured poses';
  const perRig=Math.ceil(capacity/bind.rigs.length);
  // Keep only two decoded source rigs resident during baking.
  const actors:Array<Awaited<ReturnType<typeof bakeRig>>>=[],stride=new Float32Array(bind.rigs.length);
  let next=0,done=0;
  await simplify.ready;
  async function load(){
    while(next<bind.rigs.length){
      const i=next++;
      const actor=await bakeRig(i,bind,frames,perRig,mobile,group,knocks[i],sprints[i]);
      actors[i]=actor;stride[i]=actor.loop.distance;progress?.(++done);
    }
  }
  await Promise.all([load(),load()]);
  const batches=actors.flatMap(a=>a.batches.flat());
  const tables=[...batches.map(b=>b.table),...actors.flatMap(a=>a.joints)];
  const tableBytes=tables.reduce((sum,t)=>sum+t.image.data!.byteLength,0);
  const contactMesh=contact(group,capacity);scene.add(group);
  const frustum=new T.Frustum(),proj=new T.Matrix4(),sphere=new T.Sphere(),matrix=new T.Matrix4();
  let previous:Flow|undefined;
  const counts={visible:0,near:0,textured:0,mid:0,far:0,triangles:0};
  const swatches=new Float32Array(capacity*3);
  for(let i=0;i<capacity;i++){
    const k=Math.imul(i+812,0x9e3779b1)>>>0;
    const shade=.72+.44*((k&1023)/1023),warm=((k>>>13&255)/255-.5)*.24;
    swatches.set([shade+warm,shade,shade-warm],3*i);
  }
  const mode=new URLSearchParams(location.search).get('quality');
  const quality=mode==='eco'?.69:mode==='detail'?1.29:mobile?.83:1;
  const level=new Uint8Array(capacity).fill(255);
  const ground=new GroundStride(capacity);
  const crawler=bind.rigs.findIndex(r=>r.id==='legless'),giant=bind.rigs.findIndex(r=>r.id==='bloated_giant');
  function update(camera:T.Camera,crowd:Flow,inspection?:{on:boolean;proxy?:number;other?:number;highlight?:number},time?:number) {
    if(previous!==crowd){
      if(crowd.count>capacity)throw Error('Crowd count exceeds instance capacity');
      crowd.stride?.set(stride);
      previous=crowd;ground.reset();
    }
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const b of batches)b.mesh.count=0;
    for(const a of actors)a.ik?.reset();
    const steps=crowd.steps;
    contactMesh.count=0;
    const pixels=camera.projectionMatrix.elements[5]*Math.min(renderer.domElement.height,1280)*.5*quality;
    const near=pixels/232,medium=pixels/115,far=pixels/52;
    counts.near=counts.textured=counts.mid=counts.far=counts.triangles=0;
    for(let i=0;i<crowd.count;i++){
      if(inspection?.other!==undefined&&i!==inspection.proxy&&i!==inspection.other)continue;
      const k=crowd.rig[i],x=crowd.x[i],z=-crowd.y[i],y=crowd.z[i],big=k===giant,low=k===crawler;
      const age=crowd.knockdown[i],down=age>=0&&!low;
      sphere.center.set(x,y+(low?.35:down?.57:big?1.1:.9),z);
      sphere.radius=down?(big||k===8?2.14:1.71):big?1.62:1.34;
      if(!frustum.intersectsSphere(sphere))continue;
      const dist=sphere.center.distanceToSquared(camera.position)/(big?2.25*2.25:k===8?2.15*2.15:1.77*1.77);
      // A small hysteresis band stops a shuffling actor changing mesh on
      // every other frame near a projection threshold.
      const last=level[i];
      const l=level[i]=dist<near*near*(last===0?1.18:1)?0:dist<medium*medium*(last===1?1.18:1)?1:dist<far*far*(last===2?1.18:1)?2:3;
      if(l===0)counts.near++;
      else if(l===1)counts.textured++;
      else if(l===2)counts.mid++;
      else counts.far++;
      const actor=actors[k],strideFrames=actor.loop.end-actor.loop.start;
      const sample=strideFrames*(crowd.phase[i]-Math.floor(crowd.phase[i]));
      const running=actor.run?Math.min(1,Math.max(0,crowd.waves?.run[i]??0)):0;
      let second=0,blend=0;
      let flatten=0,yaw=crowd.yaw[i],shadowYaw=yaw;
      if(down){
        ground.release(i);
        const side=crowd.knockSide[i],{fall,rest,rise}=knockTiming(k);
        second=knockFrame(k,side,age);
        blend=knockBlend(k,age);
        const a=crowd.knockYaw[i]-yaw;
        yaw+=Math.atan2(Math.sin(a),Math.cos(a))*blend;
        flatten=Math.max(0,Math.min(1,age/fall,(fall+rest+rise-age)/(.58*rise)));
        shadowYaw=yaw-side*Math.PI*.5*flatten;
      }else if(actor.ik&&Math.max(steps.stepLeft[i],steps.stepRight[i],steps.stepHip[i])>.0005){
        ground.release(i);
        second=actor.ik.write(sample,steps.stepLeft[i],steps.stepRight[i],steps.stepHip[i],
          steps.stepLX[i],steps.stepLY[i],steps.stepRX[i],steps.stepRY[i]);
        // Fade the last of a sprint into the solved step as contact begins.
        // Give full priority to supported feet above 2.5 cm.
        blend=running?Math.min(1,40*Math.max(steps.stepLeft[i],steps.stepRight[i],steps.stepHip[i])):1;
      }else if(actor.ik&&actor.shoes&&time!==undefined&&l<=1){
        // Keep surface contacts local to visible, high-detail shoes. Fade
        // before changing LOD. The background still uses two atlas reads.
        const weight=Math.min(1,Math.max(0,(pixels/Math.sqrt(dist)-128)/68));
        const gait=actor.run;
        let run=0;
        if(gait&&running){
          const t=sample*gait.x+gait.y;
          run=gait.w+Math.min(gait.z-.00003,(t-Math.floor(t))*gait.z);
        }
        if(weight&&ground.sample(i,time,actor.shoes,x,-z,yaw,sample,run,running,weight)){
          second=actor.ik.write(sample,ground.left,ground.right,0,
            ground.lx,ground.ly,ground.rx,ground.ry,run,running);
          blend=1;
        }
      }
      matrix.makeRotationY(yaw).setPosition(x,y,z);
      // During inspection subdue the crowd samples, so the neural characters
      // stand out in a crush. No rig, colour or geometry changes in normal play.
      const dim=inspection?.highlight!==undefined?(inspection.highlight===i||inspection.proxy===i?1:.34):
        inspection?.on&&inspection.proxy!==i?(inspection.proxy===undefined?.42:.155):1;
      for(const b of actor.batches[l]){
        const j=b.mesh.count++;
        if(j>=perRig)throw Error('Rig distribution exceeds batch capacity');
        b.mesh.instanceColor!.setXYZ(j,swatches[3*i]*dim,swatches[3*i+1]*dim,swatches[3*i+2]*dim);
        b.mesh.setMatrixAt(j,matrix);
        if(actor.run)b.phase.setXYZW(j,sample,second,blend,running);
        else b.phase.setXYZ(j,sample,second,blend);
        counts.triangles+=b.tris;
      }
      if(down)matrix.makeRotationY(shadowYaw).setPosition(x,y,z);
      const m=matrix.elements,rx=(low?1.77:big?1.55:1.02)+flatten*(k===8?1.8:1.24),rz=(big?1.36:.85)+flatten*.22;
      m[0]*=rx;m[2]*=rx;m[8]*=rz;m[10]*=rz;m[13]+=.022;
      contactMesh.setMatrixAt(contactMesh.count++,matrix);
    }
    for(const a of actors)a.ik?.flush();
    for(const b of batches)submit(b,b.mesh);
    submit(undefined,contactMesh);
    counts.visible=contactMesh.count;
    return counts;
  }
  function dispose(){
    group.removeFromParent();
    for(const table of tables)table.dispose();
    for(const {mesh} of batches){
      mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();mesh.customDepthMaterial?.dispose();
    }
    for(const a of actors)for(const map of a.maps)map.dispose();
    contactMesh.dispose();contactMesh.geometry.dispose();contactMesh.material.dispose();
  }
  return {update,dispose,reset(){ground.reset()},stride,loops:actors.map(a=>a.loop),tableBytes};
}
