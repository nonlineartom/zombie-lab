// Calibrated in the head's bind pose against the original painted eyelids.
// Dimensions in mm relative to the Head joint, looking straight at the face.
// [horizontal, vertical, half-width, half-height, outer tilt].  Mesh vertex
// counts identify these exact exports. Never guess on an unfamiliar head.
import * as T from 'three';

type Socket = [number, number, number, number, number];
// unit: millimetres per number here, for a skull far from life size (then the eyeball grows with it). second: the face on bone Head2.
type Fit = {right: Socket; left: Socket; iris: number; pupil: number; radius: number; unit?: number; second?: Fit};
const fits: Record<number, Fit> = {
  22769: {right: [-42.4,210,11.1,6.2,.9], left: [22.3,210.6,11.5,6.5,-.9], iris: 0x998762, pupil: 1.8, radius: 5.9}, // giant
  21538: {right: [-44.3,155.5,14.5,5,1.2], left: [28.2,155.5,14.9,5,-1.2], iris: 0x899680, pupil: 2, radius: 6}, // builder
  21321: {right: [-31,139.8,9.9,5.6,1.2], left: [34.7,139.5,10.2,5.6,-1.2], iris: 0xb5865c, pupil: 1.65, radius: 5.3}, // farmer
  22657: {right: [-28.5,110,11.1,5.3,.6], left: [35.6,110,11.1,5.3,-.6], iris: 0x86a8ae, pupil: 1.9, radius: 5.7}, // teen
  20203: {right: [-30.6,165.5,9.9,6.8,.3], left: [31.6,165.8,9.6,6.5,-.6], iris: 0xa1ac94, pupil: 1.45, radius: 5.6}, // stalker
  29005: {right: [-27.9,103.3,9,5.6,.6], left: [27.9,103.6,9,5.6,-.6], iris: 0xa39463, pupil: 1.8, radius: 5.2}, // crawler
  22403: {right: [-27.9,101.1,10.8,5.6,.6], left: [32.2,100.2,10.8,5.6,-.3], iris: 0x9d9989, pupil: 2, radius: 5.7}, // mutant
  20870: {right: [-27.9,122.8,13.6,5,-1.2], left: [34,122.8,13.6,5,1.2], iris: 0x73938d, pupil: 1.7, radius: 5.6}, // nurse
  22698: {right: [-27.5,120,10.8,5,.3], left: [34.4,120.3,10.8,5.3,0], iris: 0x8a9a99, pupil: 1.9, radius: 5.6}, // office worker
  22045: {right: [-29.7,132.5,12.7,5.3,.9], left: [35,132.2,12.7,5.3,-.9], iris: 0x997e5f, pupil: 1.85, radius: 5.8}, // one-armed man
  // second cast, 28 Dec 2026: measured with tools/face_grid.py and face_axes.py
  29198: {right: [-31.5, 141.5, 14, 5.2, 0], left: [38, 141.5, 14, 5.2, 0], iris: 0x9aa39c, pupil: 1.7, radius: 5.6}, // riot_officer
  27036: {right: [-44, 143.8, 10.9, 5, 0], left: [31.2, 143.4, 11, 5, 0], iris: 0xa39a78, pupil: 1.7, radius: 5.4, unit: 1.25}, // knuckle_brute
  26167: {right: [-27, 108, 13, 4.8, -1], left: [35, 108, 13, 4.8, 1], iris: 0x7fb4c6, pupil: 1.9, radius: 5.7}, // bride
  27274: {right: [-36, 129.5, 13, 5.5, 0], left: [36.5, 129.5, 12.8, 5.5, 0], iris: 0xa9ada0, pupil: 1.8, radius: 5.8}, // chef
  28553: {right: [-32, 121, 11.5, 4.8, 0], left: [32, 121, 11.5, 4.8, 0], iris: 0x8c9690, pupil: 1.6, radius: 5.4}, // old_woman
  26767: {right: [-31, 138.7, 12.8, 5.2, 0], left: [39, 138.7, 12.3, 5.2, 0], iris: 0xa87f4c, pupil: 1.7, radius: 5.2}, // runner
  28807: {right: [-21.5, 83.7, 11, 5.7, 0], left: [26, 83.7, 10.8, 5.7, 0], iris: 0x9db4a8, pupil: 1.7, radius: 5.2}, // tiny_husk
  27634: {right: [-24.5, 173.4, 14, 5, -0.5], left: [45, 173.4, 14, 5, 0.5], iris: 0xb4b9b2, pupil: 1.4, radius: 5.7}, // stilt_legs
  28591: {right: [-32, 108.7, 14, 6.1, 0], left: [38.5, 108.7, 14, 6.1, 0], iris: 0x7f9a9c, pupil: 2, radius: 6}, // ball
  25287: {right: [-33.5, 140.3, 12.7, 5, 0], left: [34, 140.3, 12.5, 5, 0], iris: 0x5f8f8a, pupil: 1.6, radius: 5.2}, // armless
  27617: {right: [-33.5, 116.2, 13, 4.4, -0.4], left: [35, 116.2, 13, 4.4, 0.4], iris: 0xa3aa9c, pupil: 1.6, radius: 5.6}, // one_leg
  28013: {right: [-36.5, 91.7, 13, 4.9, 0], left: [34.5, 92, 13, 4.9, 0], iris: 0x8fb0c4, pupil: 1.9, radius: 6}, // half_crawler
  32197: {right: [-40, 147.5, 13.5, 5.6, 0], left: [30.5, 147.5, 13.3, 5.6, 0], iris: 0x7d8c92, pupil: 2.1, radius: 5.6}, // scythe_arm
  26685: {right: [-24.1, 55.4, 11, 5, 0], left: [21.6, 55.4, 10.8, 5, 0], iris: 0x93a399, pupil: 1.55, radius: 3.9, unit: 4.4}, // big_head
  26739: {right: [-39.5, 144, 14.5, 7.2, 0], left: [32.5, 143.4, 14.5, 7, 0], iris: 0x9cbcb0, pupil: 1.8, radius: 5.7, second:
    {right: [-34.5, 142.9, 14.5, 7, 0], left: [40, 142.9, 14.3, 7, 0], iris: 0xa2bdb4, pupil: 1.8, radius: 5.7}}, // two_heads
};

const R = 11.25; // eyeball radius
// One material for both corneas. Fixed lid margins follow the original paint.
// The iris is a circle on the eyeball, foreshortened and occluded by the lids
// as the eye turns. Three supplies scene lighting, shadows and tone mapping.
function corneas(fit: Fit, gaze: T.Vector3[]) {
  const mat = new T.MeshStandardMaterial({roughness: .38, metalness: 0});
  mat.customProgramCacheKey = () => 'zombie-lab-cornea-1';
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      gaze: {value:gaze}, irisColor: {value:new T.Color(fit.iris)},
      irisRadius:{value:fit.radius}, pupilRadius:{value:fit.pupil}, globeRadius:{value:R},
    });
    shader.vertexShader = 'attribute vec4 socket; varying vec4 lens; varying float ocularSide;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlens=socket;ocularSide=uv.x;');
    shader.fragmentShader = `
      varying vec4 lens;
      varying float ocularSide;
      uniform vec3 gaze[2];
      uniform vec3 irisColor;
      uniform float irisRadius, pupilRadius, globeRadius;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
      vec2 xy = lens.xy / globeRadius;
      vec3 cornea = normalize(vec3(xy, sqrt(max(.00001,1.-dot(xy,xy)))));
      vec3 dir = mix(gaze[0],gaze[1],ocularSide);
      // The lids open over the cornea on an upward glance. Their edge is
      // driven by the current eye direction, never by elapsed time.
      float lid = lens.w / (1. + (lens.w>0. ? .45 : .26)*smoothstep(.05,.49,dir.y*sign(lens.w)));
      if (abs(lid) > 1.) discard;
      vec3 rightAxis = normalize(vec3(dir.z,0.,-dir.x));
      vec2 uvIris = vec2(dot(cornea,rightAxis),dot(cornea,cross(dir,rightAxis))) * globeRadius;
      float d = length(uvIris);
      float aa = clamp(fwidth(d)*.68,.35,1.75);
      float haze = .127 + .072*sin(1.24*lens.x + sin(lens.y))*.55 + .021*cos(2.1*lens.y+sin(.82*lens.x));
      float a = atan(uvIris.y,uvIris.x) + 3.7*ocularSide;
      float grain = sin(31.*a+d*.29)*sin(a*16.-.7*d)*.22+sin(52.*a+.24*d)*.07;
      float fibres = 1.+grain*(1.-smoothstep(.5,1.2,aa))*.85+.08*cos(12.*a+.38*d);
      vec3 iris = irisColor*fibres*(.68+.56*smoothstep(1.,5.,d));
      iris *= 1.-.73*smoothstep(irisRadius-1.,irisRadius-.18,d);
      iris = mix(vec3(.017,.021,.02),iris,smoothstep(pupilRadius-aa,pupilRadius+aa,d));
      iris = mix(iris,vec3(.36,.43,.42),haze+smoothstep(pupilRadius,irisRadius,d)*.12);
      float side = abs(lens.z);
      float redness = smoothstep(.28,1.,side);
      vec3 white = mix(vec3(.593,.537,.434),vec3(.27,.055,.039),redness);
      float vein = abs(sin(.72*lens.y+.37*lens.x+.42*sin(lens.x*.8+.7*ocularSide)+.18*sin(1.84*lens.x)));
      white *= 1.-vec3(.12,.65,.58)*(1.-smoothstep(0.,.28,vein))*smoothstep(.01,.65,side);
      white *= .92+haze*.6;
      vec3 eyeColor = mix(iris,white,smoothstep(irisRadius-aa,irisRadius+aa,d));
      eyeColor *= (1.-.72*smoothstep(-.17,1.,lid))*(1.-.37*redness);
      eyeColor *= .77+.17*haze;
      float edge = max(side,abs(lid));
      eyeColor = mix(eyeColor,vec3(.075,.021,.016),smoothstep(.65,.98,edge));
      eyeColor += vec3(.41,.21,.14)*smoothstep(.69,.8,-lid)*(1.-smoothstep(.8,.93,-lid))*(1.-side)*haze;
      float glint = 1.-smoothstep(.14,.82,length(uvIris-vec2(-1.48,1.45)));
      glint *= 1.-smoothstep(.52,.86,edge);
      diffuseColor.rgb = eyeColor + vec3(.74,.81,.86)*glint;
      `);
  };
  return mat;
}

type Point = {x:number;y:number;z:number};
type Face = [Point,Point,Point];
// One bind-time projection, performed only on the two strips around the
// sockets. Per-eye depth follows that rig's nose, temples and brow.
function project(mesh:T.SkinnedMesh, origin:T.Vector3, fit:Fit, scale:number) {
  const g=mesh.geometry, v=new T.Vector3(), pos=g.attributes.position;
  const bottom=Math.min(fit.right[1],fit.left[1])-22, top=Math.max(fit.right[1],fit.left[1])+22;
  const points: (Point|undefined)[] = new Array(pos.count);
  const faces:Face[]=[];
  for(let i=0;i<pos.count;i++) {
    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).sub(origin).multiplyScalar(1000/scale);
    if (v.y>=bottom&&v.y<=top&&Math.abs(v.z)<95)points[i]={x:-v.z,y:v.y,z:v.x};
  }
  const index=g.index;
  if(!index)return;
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)];
    if(a&&b&&c)faces.push([a,b,c]);
  }
  return (x:number,y:number)=>{
    let z=-Infinity;
    for(const [a,b,c] of faces){
      if(x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x)||y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue;
      const det=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y);
      if(Math.abs(det)<.00001)continue;
      const u=((x-a.x)*(c.y-a.y)-(y-a.y)*(c.x-a.x))/det;
      const w=((b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x))/det;
      if(u>=-.0001&&w>=-.0001&&u+w<=1.0001)z=Math.max(z,a.z+(b.z-a.z)*u+(c.z-a.z)*w);
    }
    return z;
  };
}

export function fitGaze(model:T.Object3D,head:T.Object3D,which=0) {
  const fitted=new Map<T.Object3D,T.Vector3>();
  const meshes:T.SkinnedMesh[]=[];
  model.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)meshes.push(o as T.SkinnedMesh)});
  if(meshes.length!==1)return fitted;
  const mesh=meshes[0], face=fits[mesh.geometry.attributes.position.count], fit=which?face?.second:face;
  if(!fit)return fitted;
  const origin=head.getWorldPosition(new T.Vector3()),scale=model.getWorldScale(new T.Vector3()).x*(fit.unit??1);
  const depth=project(mesh,origin,fit,scale);
  if(!depth)return fitted;
  const vertices:number[]=[], sockets:number[]=[],uv:number[]=[],indices:number[]=[];
  const local=head.matrixWorld.clone().invert(), point=(x:number,y:number,z:number)=>
    new T.Vector3(z,y,-x).multiplyScalar(scale/1000).add(origin).applyMatrix4(local);
  const gaze=[new T.Vector3(0,0,1),new T.Vector3(0,0,1)];
  const nx=16,ny=8;
  for(const eye of [0,1]){
    const [cx,cy,w,h,tilt]=eye?fit.left:fit.right;
    const ball=new T.Object3D();
    ball.name=eye?'LeftEye':'RightEye';
    ball.position.copy(point(cx,cy,depth(cx,cy)-R));
    for(let j=0;j<=ny;j++)for(let k=0;k<=nx;k++){
      const u=(k*2/nx-1)*.999,v=j*2/ny-1;
      const aperture=v*(v>0?1.45:1.26);
      const dx=u*w,dy=u*tilt+aperture*h*Math.pow(1-u*u,.72)+.13*Math.sin(11*u+eye)+.07*Math.cos(7*u);
      const x=cx+dx,y=cy+dy,z=depth(x,y);
      if(!Number.isFinite(z))return new Map<T.Object3D,T.Vector3>();
      const p=point(x,y,z+.32+1.52*(1-u*u)*(1-v*v));
      const a=vertices.length/3;
      vertices.push(p.x,p.y,p.z);sockets.push(dx,dy,u,aperture);uv.push(eye,0);
      if(k<nx&&j<ny)indices.push(a,a+1,a+nx+1,a+nx+1,a+1,a+nx+2);
    }
    fitted.set(ball,gaze[eye]);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('socket',new T.Float32BufferAttribute(sockets,4));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const surface=new T.Mesh(geo,corneas(fit,gaze));
  surface.name='Corneas';surface.receiveShadow=true;
  head.add(...fitted.keys(),surface);
  head.updateWorldMatrix(true,true);
  return fitted;
}
