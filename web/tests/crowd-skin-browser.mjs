// Render real crossing pairs from the top and bottom into adjacent halves
// of the same depth target. Millimetres are encoded in RG channels. This
// reads back the final weighted triangles, including shader and LOD effects.
import * as T from 'three';
import {buildMassRenderer} from '../src/massRenderer.ts';
import {knockBank,knockTiming,knockSides,segments} from '../src/knockPose.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {LegSolve} from '../src/stepIK.ts';
import {sole} from '../src/sole.ts';

// Validate both ends of each skinned leg segment after the articulated solve.
// A knee behind the hip-to-ankle line is a potential hyperextension.
function checkJoints(){
  const original=LegSolve.prototype.solve;
  const stats={legs:0,backward:0,worstKneeMM:0,maxFlex:0,disconnect:0,worstVerticalMM:0,worstHorizontalMM:0};
  LegSolve.prototype.solve=function(a,b,t,left,right,hip,lx,ly,rx,ry){
    const rise=original.call(this,a,b,t,left,right,hip,lx,ly,rx,ry);
    for(const i of [0,3]){
      const p=this.points,d=this.delta;
      const h=p[i],k=p[i+1].clone().applyMatrix4(d[i]),f=p[i+2].clone().applyMatrix4(d[i+2]);
      const axis=f.clone().sub(h).normalize(),pole=k.clone().sub(h);
      pole.addScaledVector(axis,-axis.dot(pole));
      const flex=k.clone().sub(h).angleTo(f.clone().sub(k))*180/Math.PI;
      stats.legs++;if(pole.x<-.003)stats.backward++;
      stats.worstKneeMM=Math.min(stats.worstKneeMM,1000*pole.x);
      stats.maxFlex=Math.max(stats.maxFlex,flex);
      stats.disconnect=Math.max(stats.disconnect,k.distanceTo(p[i+1].clone().applyMatrix4(d[i+1])),
        f.distanceTo(p[i+2].clone().applyMatrix4(d[i+1])));
      stats.worstVerticalMM=Math.max(stats.worstVerticalMM,
        1000*Math.abs(f.y-p[i+2].y+rise-(i?right:left)));
      stats.worstHorizontalMM=Math.max(stats.worstHorizontalMM,
        1000*Math.hypot(f.x-p[i+2].x-(i?rx:lx),f.z-p[i+2].z+(i?ry:ly)));
    }
    return rise;
  };
  return {stats,restore(){LegSolve.prototype.solve=original}};
}
const half=192;
let span=2.2;
async function bytes(file){return new Float32Array(await (await fetch(file)).arrayBuffer())}
function depthMaterial(mesh,opposite){
  const mat=mesh.material,original=mat.onBeforeCompile;
  mat.onBeforeCompile=(s,r)=>{
    original(s,r);
    s.vertexShader='varying vec3 depthTestPair;\n'+s.vertexShader.replace('vec3 transformed=traceP;',`
      float leftFoot=round(abs(instanceMatrix[3].y)*100.);
      float weight=0.;
      for(int j=0;j<4;j++){
        float d=traceIndices[j]-leftFoot;
        if(instanceMatrix[3].y<0.){
          if(traceIndices[j]>=8.&&d< -2.)weight+=traceWeights[j];
        }else if(d==0.||d==1.)weight+=traceWeights[j];
        else if(d==4.||d==5.)weight-=traceWeights[j];
      }
      depthTestPair=vec3(traceP.y,instanceMatrix[3].y,weight);
      vec3 transformed=traceP;
      if(depthTestPair.y>.005)transformed.y=-traceP.y;
    `);
    s.uniforms.opposite=opposite;
    s.fragmentShader=`uniform float opposite;
      varying vec3 depthTestPair;
      void main(){
        if((gl_FragCoord.x<${half}.)!=(depthTestPair.y>.005))discard;
        if(depthTestPair.y>.005&&abs(depthTestPair.z)<.15)discard;
        float mm=floor(500.5+1000.*depthTestPair.x);
        gl_FragDepth=opposite>.5?1.-gl_FragCoord.z:gl_FragCoord.z;
        float code=depthTestPair.y<0.?(depthTestPair.z>.5?255.:0.):(depthTestPair.z>0.?0.:255.);
        gl_FragColor=vec4(floor(mm/256.),mod(mm,256.),code,255.)/255.;
      }`;
  };
  mat.customProgramCacheKey=()=>'mass-depth-test';
}

// Fit the contact end of each shoe in its current pose. A broad rigid
// boot and a thin bare foot need different extents, angle and toe height.
function shoeShape(points){
  const low=Math.min(...points.map(p=>p.z));
  const hits=points.filter(p=>p.z<low+.09);
  if(hits.length<12)throw Error('Incomplete shoe depth');
  let x=0,y=0;
  for(const p of hits){x+=p.x;y+=p.y}
  x/=hits.length;y/=hits.length;
  let xx=0,xy=0,yy=0;
  for(const p of hits){
    const u=p.x-x,v=p.y-y;
    xx+=u*u;xy+=u*v;yy+=v*v;
  }
  const angle=.5*Math.atan2(2*xy,xx-yy),c=Math.cos(angle),s=Math.sin(angle);
  const rise=span/(2*half);
  for(const p of hits){p.u=c*p.x+s*p.y;p.v=c*p.y-s*p.x}
  const lo=Math.min(...hits.map(p=>p.u)),hi=Math.max(...hits.map(p=>p.u));
  const row=[c,s];
  for(let j=0;j<3;j++){
    const part=hits.filter(p=>Math.min(2,Math.floor(3*(p.u-lo)/(hi-lo)))===j);
    const u0=Math.min(...part.map(p=>p.u)),u1=Math.max(...part.map(p=>p.u));
    const v0=Math.min(...part.map(p=>p.v)),v1=Math.max(...part.map(p=>p.v));
    const u=.5*(u0+u1),v=.5*(v0+v1),z=Math.min(...part.map(p=>p.z));
    row.push(u*c-v*s,u*s+v*c,z,.5*(u1-u0)+rise,.5*(v1-v0)+rise);
  }
  if(!row.every(Number.isFinite))throw Error('Invalid shoe region');
  return row.map(n=>Math.round(n*1000));
}

export async function test({templates,frames,leftFoot,bake,shoes,shots}){
  if(bake)span=3.456;
  if(shoes)span=1.536;
  const renderer=new T.WebGLRenderer({antialias:false});
  renderer.setSize(1280,1280,false);
  renderer.setClearColor(0,0);
  const sc=new T.Scene(),camera=new T.OrthographicCamera(-span,span,span/2,-span/2,.01,8);
  camera.position.set(0,bake?2.3:2.75,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
  const [walk,knocks]=await Promise.all(['crowd-walk.bin','crowd-knock.bin'].map(bytes));
  const [,n,count,dt]=walk;
  const poses=Array.from({length:count},(_,i)=>{
    const j=4+i*7*n;
    return {t:dt*i,pos:walk.subarray(j,j+3*n),rot:walk.subarray(j+3*n,j+7*n)};
  });
  const f=new CrowdFlow(22,7,[],true,true);
  const draw=await buildMassRenderer(renderer,sc,templates,poses,f.count,knockBank(knocks));
  if(shots){
    try{
      const {closeViews}=await import('./crowd-skin-close.mjs');
      return {shots:closeViews(renderer,sc,draw,f,frames,shots,set)};
    }finally{draw.dispose();renderer.dispose()}
  }
  const opposite={value:0};
  sc.traverse(o=>{
    if(!o.isMesh)return;
    if(o.geometry.getAttribute('tracePhase'))depthMaterial(o,opposite);
    else o.layers.set(1);
  });
  const target=new T.WebGLRenderTarget(half*2,half);
  const bytesOut=new Uint8Array(half*half*8),back=new Uint8Array(bytesOut.length);
  renderer.setRenderTarget(target);
  f.x.fill(100);
  function set(i,a,dx,dy){
    f.rig[i]=a.rig;f.x[i]=dx;f.y[i]=dy;f.z[i]=i?(bake?0:-leftFoot[a.rig]*.01):leftFoot[a.rig]*.01;
    f.yaw[i]=a.yaw;f.phase[i]=a.phase;f.knockdown[i]=a.age;
    f.knockYaw[i]=a.facing;f.knockSide[i]=a.side;
    f.steps.stepLeft[i]=a.L;f.steps.stepRight[i]=a.R;f.steps.stepHip[i]=a.H;
    f.steps.stepLX[i]=a.LX??0;f.steps.stepLY[i]=a.LY??0;
    f.steps.stepRX[i]=a.RX??0;f.steps.stepRY[i]=a.RY??0;
  }
  function foot(a,side){
    const p={};sole(p,a.rig,a.phase,side);
    p.x+=(side?a.RX:a.LX)??0;p.y+=(side?a.RY:a.LY)??0;
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    return {x:c*p.x-s*p.y,y:s*p.x+c*p.y,z:1000*(p.z+(side?a.R:a.L)),floor:Infinity,min:Infinity,solid:Infinity,arm:Infinity,armPixels:0,top:0,hits:0,X:0,Y:0,count:0,weight:0};
  }
  const joints=checkJoints();
  const rows=[];
  const depth=(k,bytes=bytesOut)=>bytes[k]*256+bytes[k+1]-500;
  try{
    if(shoes){
      const shapes=[];
      for(let i=0;i<templates.rigs.length;i++){
        const row=[],{start,end}=draw.loops[i];
        shapes.push(row);
        if(i===4)continue;
        for(let t=0;t<end-start;t++){
          const phase=t/(end-start);
          set(0,{rig:i,phase,age:-1,facing:0,side:0,yaw:0,L:0,R:0,H:0},-span/2,0);
          const counts=draw.update(camera,f);
          if(counts.visible!==1||counts.near!==1)throw Error('Expected one detailed rig');
          renderer.render(sc,camera);
          renderer.readRenderTargetPixels(target,0,0,2*half,half,bytesOut);
          const err=renderer.getContext().getError();if(err)throw Error('WebGL error '+err);
          const feet=[[],[]];
          for(let y=0;y<half;y++)for(let x=0;x<half;x++){
            const k=(2*y*half+x)*4;
            if(!bytesOut[k+3])continue;
            if(!x||!y||x===half-1||y===half-1)throw Error('Shoe outside measurement raster');
            const side=bytesOut[k+2]?1:0;
            feet[side].push({x:span*((x+.5)/half-.5),y:span*((y+.5)/half-.5),z:depth(k)*.001});
          }
          for(const foot of feet)row.push(...shoeShape(foot));
        }
      }
      return {shapes};
    }
    if(bake){
      // An 18 mm depth raster becomes one 36 mm support cell per 2x2
      // pixels. Keep the highest hit and quantize vertical depth to 5 mm.
      const samples=[],size=half/2;
      let border=0;
      for(let i=0;i<templates.rigs.length;i++)if(i!==4){
        const {fall,rest}=knockTiming(i);
        for(const side of knockSides)for(let t=0;t<=segments[1];t++){
          const age=fall+rest*t/segments[1];
          set(1,{rig:i,phase:0,age,facing:0,side,yaw:0,L:0,R:0,H:0},span/2,0);
          const counts=draw.update(camera,f);
          if(counts.visible!==1||counts.near!==1)throw Error('Expected one detailed rig');
          renderer.render(sc,camera);
          renderer.readRenderTargetPixels(target,0,0,2*half,half,bytesOut);
          const err=renderer.getContext().getError();if(err)throw Error('WebGL error '+err);
          const z=new Uint8Array(size*size);
          for(let y=0;y<half;y++)for(let x=0;x<half;x++){
            const k=((2*y+1)*half+x)*4;
            if(!bytesOut[k+3])continue;
            const a=(y>>1)*size+(x>>1);
            if(!x||!y||x===half-1||y===half-1)border++;
            z[a]=Math.max(z[a],Math.round(depth(k)/5));
          }
          let count=0;
          for(let j=0;j<z.length;j++)if(z[j]){
            const start=j;
            while(j+1<z.length&&z[j+1]&&j+1-start<255)j++;
            samples.push(start>>8,start&255,j+1-start,...z.subarray(start,j+1));count+=j+1-start;
          }
          if(count<80)throw Error('Missing depth samples for '+i);
          samples.push(255,255);
        }
      }
      return {samples,border,size,metres:span/size};
    }
    for(const {walker:a,body:b} of frames){
      set(0,a,-span/2,0);set(1,b,span/2+b.x-a.x,b.y-a.y);
      const counts=draw.update(camera,f);
      if(counts.visible!==2||counts.near!==2)throw Error('Expected two nearest LOD meshes '+JSON.stringify(counts));
      opposite.value=0;
      renderer.render(sc,camera);
      renderer.readRenderTargetPixels(target,0,0,2*half,half,bytesOut);
      opposite.value=1;
      renderer.render(sc,camera);
      renderer.readRenderTargetPixels(target,0,0,2*half,half,back);
      const err=renderer.getContext().getError();if(err)throw Error('WebGL error '+err);
      const feet=[foot(a,0),foot(a,1)];
      for(let i=0;i<half;i++)for(let j=0;j<half;j++){
        const k=(2*half*i+j)*4;if(!bytesOut[k+3])continue;
        const p=feet[bytesOut[k+2]?1:0],z=depth(k);
        p.floor=Math.min(p.floor,z);
        const x=span*((j+.5)/half-.5),y=span*((i+.5)/half-.5);
        const w=Math.exp(Math.max(-10,Math.min(10,(p.z-z)/36)));
        p.X+=w*x;p.Y+=w*y;p.weight+=w;p.count++;
        const base=k+half*4;
        if(!bytesOut[base+3])continue;
        // The two rasters use local heights so the walker can be inverted.
        // Add the actual world lift of a body resting on another body.
        const lift=Math.round(1000*(b.Z||0)),top=depth(base)+lift;
        p.hits++;
        p.top=Math.max(p.top,top);
        // A foot passing beneath a raised boot can project onto its crown.
        // Report both the signed height and a conservative interval overlap.
        if(back[base+3]&&back[k+3]){
          const gap=Math.max(z-top,depth(base,back)+lift-depth(k,back));
          p.solid=Math.min(p.solid,gap);
          if(bytesOut[base+2]){p.arm=Math.min(p.arm,gap);p.armPixels++}
        }
        if(z-top<p.min){p.min=z-top;p.hitX=x;p.hitY=y;p.hitZ=top}
      }
      rows.push(feet.map(p=>[p.floor,p.min,p.top,p.hits,Math.round(p.z),
        p.X/p.weight,p.Y/p.weight,p.hitX,p.hitY,p.hitZ,p.x,p.y,p.solid,p.arm,p.armPixels]));
    }
    return {rows,joints:joints.stats,tableBytes:draw.tableBytes};
  }finally{
    joints.restore();draw.dispose();target.dispose();renderer.dispose();
  }
}
