// Dev camera for the lab reel. The only inputs from a run are world-space
// poses and the simulation clock. All coordinates below use the lab's Z up.
import * as T from 'three';
import type {Binding,Frame} from './hordeWorld.ts';

type XYZ=[number,number,number];
type Take={
  id:string; target?:string; second?:string; mix?:number; lockZ?:number;
  from:XYZ; to?:XYZ; endAt?:XYZ; at?:XYZ; focus?:number; endFocus?:number;
  fov:number; roll?:number; endRoll?:number; lag?:number; ease?:number; jitter?:number;
  iris?:number; ev?:number; haze?:number; sun?:XYZ; dust?:number; key?:number; sky?:number;
};
const v=(a:XYZ)=>new T.Vector3(a[0],a[2],-a[1]);
const zero:XYZ=[0,0,0];

export function cinema(renderer:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera,bind:Binding,params:URLSearchParams){
  const take:Take=JSON.parse(params.get('cine')!);
  const step=(params.has('slow')||params.has('fps50')?1:2)*Number(params.get('rate')??1);
  const start=Math.round(50*Number(params.get('start')??0));
  const frames=Number(params.get('frames'));
  const body=(id?:string)=>{
    if(id==='p')return bind.player;
    if(!id)return -1;
    const [slot,part]=id.split('.');
    const r=bind.rigs[Number(slot)];
    if(!r)throw Error('Unknown camera subject '+id);
    if(!part)return r.root;
    const k=bind.names.indexOf(part+r.suffix);
    if(k<0)throw Error('Unknown camera joint '+id);
    return k;
  };
  const a=body(take.target),b=body(take.second);
  const tracked=new T.Vector3(),focus=new T.Vector3();
  const from=v(take.from),to=v(take.to??take.from),offset=v(take.at??zero),end=v(take.endAt??take.at??zero);
  let previous=-1;
  cam.name='CAM_'+take.id;
  cam.near=.049;
  const light=scene.children.find(o=>o instanceof T.DirectionalLight&&o.castShadow) as T.DirectionalLight;
  const rim=scene.children.find(o=>o instanceof T.DirectionalLight&&!o.castShadow) as T.DirectionalLight;
  const dome=scene.children.find(o=>o instanceof T.HemisphereLight) as T.HemisphereLight;
  const sun=v(take.sun??[-19,13,17]);
  light.position.copy(sun);light.color.set(0xffd09b);light.intensity=take.key??5.1;
  light.shadow.mapSize.setScalar(bind.crowd?2048:3072);
  light.shadow.normalBias=.010;
  rim.color.set(0x91c7f1);rim.intensity=1.16;
  rim.position.set(-sun.x*.54,6,-sun.z*.35);
  dome.color.set(0xc5deff);dome.groundColor.set(0x99917b);dome.intensity=take.sky??1.17;
  const fog=scene.fog as T.Fog;
  fog.color.set(0x8fabae);
  // Directional atmospheric glow, in the same direction as the shadow key.
  const sky=new T.Mesh(new T.SphereGeometry(cam.far*.91,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{sun:{value:sun.clone().normalize()}},
    vertexShader:'varying vec3 loc; void main(){loc=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 loc;uniform vec3 sun;
    void main(){
      vec3 rd=normalize(loc);float light=max(dot(rd,sun),0.);
      vec3 c=mix(vec3(.27,.375,.41),vec3(.054,.101,.154),smoothstep(-.08,.56,rd.y));
      c+=vec3(.95,.54,.24)*(.92*pow(light,6.)+3.0*pow(light,146.));
      gl_FragColor=vec4(c,1.);
    }`
  }));
  sky.renderOrder=-1;scene.add(sky);
  // Small bits of dust suspended in the same 3D volume as the characters.
  let rng=21;
  const sample=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  const points=new T.BufferGeometry();
  points.setAttribute('position',new T.BufferAttribute(Float32Array.from({length:3*(bind.crowd?1350:2100)},(_,i)=>i%3===1?sample()*6:(sample()-.5)*(bind.crowd?52:21)),3));
  const dust=new T.Points(points,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{gain:{value:take.dust??.26}},
    vertexShader:`varying float alpha;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(7.4/max(.1,-p.z),1.,4.);
      alpha=smoothstep(.32,1.7,-p.z)*(1.-smoothstep(4.,12.,-p.z));
    }`,
    fragmentShader:`varying float alpha;uniform float gain;
    void main(){
      float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(1.,.77,.45,gain*alpha*(1.-smoothstep(.0,.5,d)));
    }`
  }));
  if(take.dust!==0)scene.add(dust);
  // Resolve linear colour and scene depth together. The CoC is zero at the
  // tracked plane. Reject near occluders when sampling a blurred background.
  const rt=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:params.has('proof')?0:4,
    depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)});
  const post=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const uniforms={
    col:{value:rt.texture},dep:{value:rt.depthTexture},inv:{value:new T.Vector2()},
    iris:{value:take.iris??6},fl:{value:2},time:{value:0},
    zn:{value:cam.near},zf:{value:cam.far},ev:{value:take.ev??1.04},
    sunUV:{value:new T.Vector2()},glow:{value:0},
  };
  const material=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
    varying vec2 st;
    uniform sampler2D col,dep;
    uniform vec2 inv,sunUV;
    uniform float iris,fl,zn,zf,ev,time,glow;
    float rangeAt(vec2 p){return zn*zf / (zf-texture2D(dep,p).r*(zf-zn));}
    float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
    void main(){
      float d=rangeAt(st);
      float g=grain(gl_FragCoord.xy+time*vec2(3.,-13.));
      float c=clamp(iris*abs(1.-fl/d),0.,14.);
      float aspect=inv.y/inv.x;
      vec2 v=st-.5,dir=vec2(cos(6.283*g),sin(6.283*g));
      vec2 px=vec2(1./aspect,1.)/900.;
      vec3 base=texture2D(col,st).rgb;
      vec3 sum=base;float w=1.;vec3 diffuse=vec3(0.);
      for(int j=0;j<21;j++){
        float frac=(float(j)+.5)/21.;
        dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        if(c>.48){
          vec2 p=st+dir*sqrt(frac)*c*px;
          float accepted=smoothstep(.77,.97,rangeAt(p)/d);
          sum+=accepted*texture2D(col,p).rgb;w+=accepted;
        }
        if(j<12){
          vec3 bloom=texture2D(col,st+dir*px*(2.+34.*frac)).rgb;
          diffuse+=max(vec3(0.),bloom-vec3(.64))*.008;
        }
      }
      vec3 rgb=sum/w+diffuse;
      vec2 direct=(st-sunUV)*vec2(aspect,1.);
      rgb+=glow*vec3(.56,.264,.084)*(exp(-2.2*dot(direct,direct))+.16*exp(-abs(direct.y)*155.-abs(direct.x)*2.7));
      float vignette=1.-.40*smoothstep(.024,.53,dot(v,v));
      gl_FragColor=vec4(max(vec3(0.),ev*rgb*vignette),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 k=gl_FragColor.rgb;
      float lum=dot(k,vec3(.2126,.7152,.0722));
      k=mix(vec3(lum),k,.88);
      k=1.067*k-.022;
      k+=vec3(.009,.029,.039)*(1.-smoothstep(.0,.43,lum));
      k+=vec3(.018,.001,-.022)*smoothstep(.53,.93,lum);
      k+=(g-.5)*.019;
      gl_FragColor=vec4(k,1.);
    }`
  });
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),material);screen.frustumCulled=false;post.add(screen);
  function orient(frame:Frame){
    const index=Math.round(frame.t*50);
    const q=T.MathUtils.clamp(((index-start)/step-1)/Math.max(1,frames-1),0,1);
    const t=T.MathUtils.lerp(q,q*q*(3-2*q),take.ease??.35);
    const xyz=(i:number)=>i<0?new T.Vector3():new T.Vector3(frame.pos[3*i],frame.pos[3*i+2],-frame.pos[3*i+1]);
    const target=xyz(a);
    if(b>=0)target.lerp(xyz(b),take.mix??.5);
    if(take.lockZ!==undefined)target.y=take.lockZ;
    if(index<=start||previous<0||index<previous)tracked.copy(target);
    else tracked.lerp(target,1-Math.exp(-(index-previous)*.02/(take.lag??.105)));
    previous=index;
    focus.copy(tracked).add(offset).lerp(end.clone().add(tracked),t);
    cam.position.copy(tracked).add(from).lerp(to.clone().add(tracked),t);
    const j=take.jitter??0,u=frame.t;
    cam.position.x+=j*(.016*Math.sin(8*u)+.004*Math.sin(23*u+.6));
    cam.position.y+=j*(.019*Math.sin(11.3*u+.3)+.003*Math.cos(27*u));
    cam.position.z+=j*(.019*Math.cos(9.6*u)+.008*Math.sin(22*u));
    cam.fov=take.fov;cam.updateProjectionMatrix();cam.lookAt(focus);
    cam.rotateZ(T.MathUtils.degToRad(T.MathUtils.lerp(take.roll??0,take.endRoll??take.roll??0,t)+j*.26*Math.cos(12*u)));
    cam.updateMatrixWorld();
    sky.position.copy(cam.position);dust.position.set(.5*Math.sin(.25*u),.15*Math.cos(.49*u),u*.21);
    uniforms.fl.value=cam.position.distanceTo(focus)*T.MathUtils.lerp(take.focus??1,take.endFocus??take.focus??1,t);
    uniforms.time.value=index;
    const uv=sun.clone().normalize().multiplyScalar(50).add(cam.position).project(cam);
    uniforms.sunUV.value.set(uv.x*.5+.5,uv.y*.5+.5);
    uniforms.glow.value=.25*Math.pow(Math.max(0,cam.getWorldDirection(new T.Vector3()).dot(sun.clone().normalize())),4);
  }
  function render(){
    const {width,height}=renderer.domElement;
    if(rt.width!==width||rt.height!==height)rt.setSize(width,height);
    uniforms.inv.value.set(1/width,1/height);
    const scale=take.haze??1;
    fog.near=Math.max(bind.crowd?5.8:1.8,cam.position.y*.974);
    fog.far=fog.near+scale*(bind.crowd?Math.max(42,cam.position.y*1.1):25);
    renderer.setRenderTarget(rt);renderer.render(scene,cam);
    renderer.setRenderTarget(null);renderer.render(post,flat);
  }
  return {orient,render};
}
