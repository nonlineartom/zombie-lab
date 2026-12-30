import * as T from 'three';
import {Skin} from './skin.ts';
import {responder,shadowTexture} from './responder.ts';
import {huntRandom} from './huntRandom.ts';
import type {Hit,Interaction} from './interaction.ts';

type Pose={pos:Float32Array;rot:Float32Array};
type Snapshot=Pose & {t:number;vx:number;vy:number;up:boolean;plan:number;
  fight:ReturnType<Interaction['stats']>};
type Rig={id:string;names:string[];root:number;skull:null|{x:number;y:number;z:number;r:number};
  rest:Pose;player:number;suffix:string;crawler:boolean;canLead:boolean};
export type Bout={role:number;frames:Snapshot[];events:(Hit&{side:number})[];damage:number;first:number|null};
export type Run={seed:number;motion:string;defend:boolean;binding:Rig;rows:Bout[];duration:number};
type Contact=Bout['events'][number];
export function recent(row:Bout,t:number,marked?:Contact){
  if(marked&&row.events.includes(marked))return marked;
  for(let i=row.events.length-1;i>=0;i--){
    const e=row.events[i];
    if(e.t>t+1e-6)continue;
    // Let the hit read when a defence follows within a few ticks.
    const prior=row.events[i-1];
    if(!e.damage&&prior?.damage&&e.t-prior.t<.08)return prior;
    return e;
  }
}
const V=T.Vector3,Q=T.Quaternion;

function floor(){
  // One-metre survey marks on a worn concrete floor. Purely visual.
  const map=document.createElement('canvas');
  map.width=map.height=1536;
  const ctx=map.getContext('2d')!,rng=huntRandom(48511);
  ctx.fillStyle='#859198';ctx.fillRect(0,0,1536,1536);
  for(let i=0;i<9500;i++){
    const x=rng()*1536,y=rng()*1536,w=3+112*rng();
    ctx.fillStyle=rng()>.5?'#cad2d50c':'#3547510a';
    ctx.fillRect(x,y,w,2+rng()*29);
  }
  for(let i=0;i<=1536;i+=384){
    ctx.fillStyle='#45505b8c';ctx.fillRect(i-1,0,2,1536);ctx.fillRect(0,i-1,1536,2);
    ctx.fillStyle='#d2dfdf68';ctx.fillRect(i+1,0,1,1536);ctx.fillRect(0,i+1,1536,1);
  }
  for(const s of [-1,1]){
    const y=768+220*s;
    ctx.fillStyle='#fff5d2c7';ctx.fillRect(0,y-3,1536,6);
    for(let j=0;j<1536;j+=32)ctx.fillRect(j-1,y,3,s*(j%128?10:25));
    ctx.fillStyle='#f4bc5acb';ctx.fillRect(0,y+s*43,1536,8);
  }
  const a=ctx.getImageData(0,0,1536,1536);
  for(let k=0;k<a.data.length;k+=4){
    const d=(rng()-.5)*25+(rng()<.016?-rng()*75:0);
    for(let j=0;j<3;j++)a.data[k+j]+=d;
  }
  ctx.putImageData(a,0,0);
  const tex=new T.CanvasTexture(map);
  tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.repeat.set(2,2);tex.offset.set(.5,.5);tex.anisotropy=4;
  return tex;
}

function lane(scene:T.Scene){
  scene.background=new T.Color(0x647680);
  scene.fog=new T.Fog(0x89959b,5.2,17);
  const plane=new T.Mesh(new T.PlaneGeometry(24,24),new T.MeshStandardMaterial({map:floor(),roughness:.94}));
  plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;scene.add(plane);
  const box=new T.BoxGeometry(1,1,1);
  const steel=new T.MeshStandardMaterial({color:0x334e5d,roughness:.85});
  const seam=new T.MeshStandardMaterial({color:0x1b3038});
  const rail=new T.MeshStandardMaterial({color:0xf8aa46});
  for(let j=0;j<4;j++){
    const wall=new T.Group();
    const add=(x:number,y:number,z:number,w:number,h:number,d:number,material:T.Material)=>{
      const o=new T.Mesh(box,material);
      o.scale.set(w,h,d);o.position.set(x,y,z);o.receiveShadow=true;wall.add(o);
    };
    add(0,3,-12,24,6,.1,steel);
    for(let x=-12;x<=12;x+=2)add(x,3,-11.91,.13,6,.15,seam);
    add(0,.41,-11.78,24,.09,.17,rail);
    add(0,.19,-11.71,24,.3,.2,seam);
    wall.rotation.y=Math.PI*j/2;scene.add(wall);
  }
  const light=new T.DirectionalLight(0xffe2be,3.9);
  light.position.set(3.4,6.5,3.1);
  light.castShadow=true;light.shadow.mapSize.set(1024,1024);
  Object.assign(light.shadow.camera,{left:-4,right:4,bottom:-4,top:4,near:.1,far:18});
  light.shadow.normalBias=.018;light.shadow.bias=-.0003;
  light.shadow.camera.updateProjectionMatrix();
  const fill=new T.HemisphereLight(0xdbf0ff,0x96918a,1.8);
  const rim=new T.DirectionalLight(0xc7e8ff,2.1);rim.position.set(-2,2,-4);
  scene.add(light,fill,rim);
}

function recordStride(b:Bout,player:ReturnType<typeof responder>,rig:Rig){
  const p=rig.player*3,z=rig.root*3;
  player.restoreStride({phase:0,swing:0,heading:Math.PI});
  return b.frames.map(f=>{
    const a=f.pos;
    const angle=Math.atan2(a[z+1]-a[p+1],a[z]-a[p]);
    player.update(a[p],-a[p+1],f.vx,f.vy,angle,.02,true);
    return player.stride();
  });
}
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export function contactView(canvas:HTMLCanvasElement){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),world=new T.Group(),camera=new T.PerspectiveCamera(38,1,.035,45);
  lane(scene);world.rotation.x=-Math.PI/2;scene.add(world);
  const player=responder();scene.add(player.root);
  let id='',skin:Skin|undefined,bodies:T.Group[]=[];
  let strides:ReturnType<typeof recordStride>[]=[];
  const shadow=shadowTexture(),plane=new T.PlaneGeometry(1,1);
  const shadows=new T.Group();world.add(shadows);
  const shadowMat=new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false});
  let blobs:{mesh:T.Mesh;index:number;size:number}[]=[];
  let loading=0;
  async function prepare(data:Run){
    const run=++loading,r=data.binding;
    if(!skin||r.id!==id){
      const nodes=r.names.map(()=>new T.Group());
      const index=(n:string)=>r.names.indexOf(n+r.suffix);
      const k=r.skull;
      const next=await Skin.load('lab/zombies/'+r.id+'.glb',s=>nodes[index(s)]??null,world.quaternion,{
        pos:name=>{
          const j=3*index(name),a=r.rest.pos;
          return j<0?null:new V(a[j],a[j+2],-a[j+1]);
        },
        quat:name=>{
          const j=4*index(name),a=r.rest.rot;
          return j<0?null:new Q(a[j+1],a[j+2],a[j+3],a[j]);
        },skull:k?{at:new V(k.x,k.z,-k.y),r:k.r}:null
      },true);
      if(run!==loading){next.dispose();return}
      if(skin){scene.remove(skin.root);skin.dispose();world.remove(...bodies)}
      skin=next;id=r.id;bodies=nodes;world.add(...bodies);scene.add(next.root);
      shadows.clear();
      blobs=r.names.flatMap((n,index)=>{
        if(!/foot|pelvis|chest|player$/.test(n))return [];
        const mesh=new T.Mesh(plane,shadowMat);
        shadows.add(mesh);return [{mesh,index,size:n.includes('foot')?.51:1.12}];
      });
    }
    strides=data.rows.map(b=>recordStride(b,player,r));
  }
  const qa=new Q(),qb=new Q(),eye=new V(),target=new V();
  let yaw=.23,tilt=.24,scale=1;
  function reset(){yaw=.23;tilt=.24;scale=1}
  const resize=()=>{
    renderer.setPixelRatio(Math.min(1.7,window.devicePixelRatio||1));
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  };
  resize();
  const marker=new T.Mesh(new T.RingGeometry(.029,.041,32),new T.MeshBasicMaterial({
    color:0xfff2af,depthTest:false,transparent:true,side:T.DoubleSide,toneMapped:false
  }));
  marker.renderOrder=5;scene.add(marker);
  function paint(data:Run,cursor:number,regions:DOMRect[],points:boolean,marked?:Contact){
    if(!skin||data.binding.id!==id)return;
    const {binding:r,rows}=data;
    const index=Math.floor(cursor),alpha=cursor-index;
    const box=canvas.getBoundingClientRect();
    const distanceByRole=rows.map(b=>{
      const p=b.frames[index].pos,i=3*r.root,j=3*r.player;
      return Math.hypot(p[i]-p[j],p[i+1]-p[j+1]);
    });
    const span=Math.max(...distanceByRole);
    renderer.setScissorTest(false);renderer.setClearColor(0x0c1215);renderer.clear();
    renderer.setScissorTest(true);
    for(const [k,b] of rows.entries()){
      const region=regions[k];
      if(!region.width||!region.height)continue;
      const a=b.frames[index],z=b.frames[index+1]??a;
      for(let i=1;i<bodies.length;i++){
        const j=3*i,q=4*i,node=bodies[i];
        node.position.set(a.pos[j]+(z.pos[j]-a.pos[j])*alpha,
          a.pos[j+1]+(z.pos[j+1]-a.pos[j+1])*alpha,a.pos[j+2]+(z.pos[j+2]-a.pos[j+2])*alpha);
        qa.set(a.rot[q+1],a.rot[q+2],a.rot[q+3],a.rot[q]);
        qb.set(z.rot[q+1],z.rot[q+2],z.rot[q+3],z.rot[q]);
        node.quaternion.slerpQuaternions(qa,qb,alpha);
      }
      const p=bodies[r.player].position,root=bodies[r.root].position;
      eye.set(p.x,p.z+1.6,-p.y);
      world.updateMatrixWorld(true);skin.update();skin.eyes.update(eye,0);
      // One rig is rendered four times. Restore each timeline's player
      // stride so neither seeking nor render order can affect its pose.
      player.restoreStride(strides[k][index]);
      player.update(p.x,-p.y,a.vx,a.vy,Math.PI,0,true);player.root.position.y+=p.z;
      player.defend(a.fight,true,0,true);
      for(const {mesh,index:i,size} of blobs){
        const point=bodies[i].position;
        mesh.position.set(point.x,point.y,.008);
        mesh.scale.setScalar(size*Math.max(.15,1-point.z*.48));
      }
      const w=region.width,h=region.height;
      camera.aspect=w/h;camera.updateProjectionMatrix();
      const height=Math.max(1.83,(r.skull?.z??1.6)+(r.skull?.r??.14));
      const tall=height*.5+.34,wide=(span*.5+.62)/camera.aspect;
      const distance=(Math.max(tall,wide)/Math.tan(camera.fov*Math.PI/360)+.14)*scale;
      target.set(.5*(root.x+p.x),height*.49,-.5*(root.y+p.y));
      camera.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt))
        .multiplyScalar(distance).add(target);
      camera.lookAt(target);
      const e=recent(b,marked?.t??cursor/50,marked);
      marker.visible=points&&!!e&&a.t-e.t<.20;
      if(e&&marker.visible){
        marker.position.set(e.x,e.z,-e.y);marker.quaternion.copy(camera.quaternion);
        marker.scale.setScalar(1+2*(a.t-e.t));marker.material.opacity=Math.max(.2,1-3*(a.t-e.t));
      }
      const x=region.left-box.left,y=box.bottom-region.bottom;
      renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);
      renderer.render(scene,camera);
    }
    renderer.setScissorTest(false);
  }
  return {prepare,paint,resize,reset,
    orbit(x:number,y:number){yaw-=x*.007;tilt=clamp(tilt+y*.006,.06,1.5)},
    zoom(v:number){scale=clamp(scale*Math.exp(v*.0012),.55,1.7)}};
}
