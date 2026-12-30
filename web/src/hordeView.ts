import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PlayerFigure } from './feel.ts';
import { Skin } from './skin.ts';
import { district } from './district.ts';
import { buildDistrict,buildYard } from './yard.ts';
import { groundZ, slopes, obstacles } from './arena.ts';
import { StepWatch } from './stepWatch.ts';
import type { Frame, Binding } from './hordeWorld.ts';

const V=T.Vector3, Q=T.Quaternion;
const readQ=(a:Float32Array,i:number)=>new Q(a[4*i+1],a[4*i+2],a[4*i+3],a[4*i]);
const readV=(a:Float32Array,i:number)=>new V(a[3*i],a[3*i+2],-a[3*i+1]);

// The lab's spectator figure wears a rescue suit so the target is legible in the crush.
// As in the solo lab it follows the measured velocity of the upright player cylinder.
function responder(){
  const f=new PlayerFigure(),g=f.root;
  const mat=(color:number,roughness=.73)=>new T.MeshStandardMaterial({color,roughness});
  const suit=mat(0xe6450a),dark=mat(0x202429),boot=mat(0x12181d),glass=mat(0x203444,.17),tape=mat(0xfff2bb);
  const box=(p:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r=.012)=>{
    const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,r),m);
    mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;p.add(mesh);return mesh;
  };
  for(const child of g.children.slice()){
    if(child instanceof T.Mesh) child.material=child.position.y>1.5 || child.position.y<1 ? dark : suit;
    else {
      const arm=child.position.y>1;
      child.traverse(o=>{if(o instanceof T.Mesh) o.material=arm?suit:dark});
      const tip=child.children[1];
      if(tip){
        box(tip,boot,arm?0:.045,arm?-.342:-.421,0,arm?.097:.241,.104,.112,.03);
        box(tip,tape,0,arm?-.18:-.28,0,.105,.035,.106);
        if(!arm)box(tip,dark,.045,-.08,0,.063,.13,.114);
      }
      if(arm)box(child,tape,0,-.16,0,.098,.042,.098);
    }
  }
  box(g,suit,0,1.26,0,.272,.395,.401,.09);
  box(g,suit,0,1.65,0,.257,.24,.241,.095);
  box(g,glass,.083,1.624,0,.135,.121,.234,.048);
  box(g,boot,.133,1.55,0,.091,.085,.108,.029);
  box(g,dark,0,1.478,0,.261,.056,.278,.025);
  box(g,dark,0,1.016,0,.283,.073,.355);
  for(const s of [-1,1]){
    box(g,dark,.007,1.28,s*.122,.291,.378,.044,.02);
    box(g,tape,.02,1.286,s*.124,.29,.081,.046);
    box(g,dark,.006,1.005,s*.18,.123,.123,.067);
    box(g,boot,.087,1.57,s*.081,.066,.058,.048);
  }
  box(g,dark,-.172,1.233,0,.15,.38,.30,.043);
  box(g,boot,-.243,1.22,0,.049,.26,.254);
  box(g,suit,-.267,1.214,0,.022,.176,.195);
  box(g,tape,-.28,1.214,0,.007,.115,.038);
  box(g,tape,-.28,1.214,0,.007,.038,.115);
  box(g,tape,-.088,1.656,0,.079,.024,.212);
  return f;
}

function shadowTexture(){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d')!, grad=ctx.createRadialGradient(32,32,1,32,32,32);
  grad.addColorStop(0,'#000b');grad.addColorStop(.44,'#0005');grad.addColorStop(1,'#0000');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);return new T.CanvasTexture(c);
}
export type View='track'|'close'|'eyes'|'wide';
export async function buildView(canvas:HTMLCanvasElement,bind:Binding,progress:(done:number)=>void,seed=7){
  const params=new URLSearchParams(location.search);
  const watch=new StepWatch();
  // Keep this camera read-only. All behaviour still comes from the worker.
  const chosen=Number(params.get('runner'));
  const runner=bind.waves&&params.has('runner')&&Number.isInteger(chosen)&&chosen>=0&&chosen<bind.crowd-bind.rigs.length?chosen:-1;
  // Fixed observation point for repeatable overhead studies. It only
  // moves the camera, and a tracking view cannot trigger a handoff.
  const fixed=(params.get('look')??'').split(',').map(Number);
  const tripod=(!!bind.waves||!!bind.platform)&&fixed.length===2&&fixed.every(v=>Number.isFinite(v)&&Math.abs(v)<bind.half);
  const lowLens=import.meta.env.DEV&&params.has('steps')&&params.has('film');
  const isolated=lowLens&&params.has('isolate');
  // Optional cutaway for the experiment. All eleven rigs still simulate.
  let inspectFeet=false;
  const cutaway=bind.climber!==undefined&&params.has('focus');
  // A film may isolate the members of a measured load path. Their original
  // neighbours stay in the solver. The HUD labels these shots as cutaways.
  const selected=import.meta.env.DEV&&bind.platform&&params.has('film')&&params.has('reveal')
    ?new Set(params.get('reveal')!.split(',').map(Number)):undefined;
  const inFrame=bind.rigs.map((rig,i)=>selected?selected.has(i):!cutaway||i===bind.climber||rig.id==='legless'||rig.id==='mutant_arm');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const scene=new T.Scene(),world=new T.Group(),camera=new T.PerspectiveCamera(45,1,.035,120);
  world.rotation.x=-Math.PI/2;scene.add(world);
  const deck=bind.platform;
  const edge=!!deck&&params.has('edge');
  const forward=!!bind.crowd&&params.has('forward');
  const facing=new V(1,0,0);
  const matrix=new T.Matrix4();
  const owner=new Int16Array(bind.names.length).fill(-1);
  bind.rigs.forEach((rig,i)=>owner.fill(i,rig.root,bind.rigs[i+1]?.root??bind.names.length));
  const yard=bind.crowd?buildDistrict(renderer,scene,world,district,bind.half):buildYard(renderer,scene,world,deck,bind.banks);
  if(bind.crowd)camera.far=350;
  const player=responder(); scene.add(player.root);
  const bodies=bind.names.map(()=>new T.Group());world.add(...bodies);
  const pelvis=bind.rigs.map(r=>bodies[r.root].position),pb=bodies[bind.player].position;
  let done=0;
  const skins=await Promise.all(bind.rigs.map(async r=>{
    const index=(n:string)=>bind.names.indexOf(n+r.suffix),k=r.skull;
    const skin=await Skin.load('lab/zombies/'+r.id+'.glb',n=>bodies[index(n)]??null,world.quaternion,{
      pos:n=>index(n)<0?null:readV(bind.rest.pos,index(n)),
      quat:n=>index(n)<0?null:readQ(bind.rest.rot,index(n)),
      skull:k?{at:new V(k.x,k.z,-k.y),r:k.r}:null
    },true);
    if(bind.banks&&r.id==='hoodie_teen')skin.setHandholds(bind.banks.filter(b=>b.name.startsWith('bank_stone_')));
    skin.root.visible=!isolated;scene.add(skin.root);progress(++done);return skin;
  }));
  const mass=bind.crowd?await (await import('./distant.ts')).distant(renderer,scene,bind,seed,progress):undefined;
  const cine=import.meta.env.DEV&&params.has('film')&&params.has('cine')
    ?(await import('./cinema.ts')).cinema(renderer,scene,camera,bind,params):undefined;
  const shade=shadowTexture(),plane=new T.PlaneGeometry(1,1);
  const blobs=bind.names.flatMap((name,i)=>{
    if(!/foot|pelvis|chest|player$/.test(name))return [];
    const mesh=new T.Mesh(plane,new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}));
    world.add(mesh);
    return [{mesh,body:bodies[i].position,small:name.includes('foot')}];
  });
  const gaze=new V(),eye=new V(),focus=new V(),desired=new V(),previous=new Q(),next=new Q(),point=new V();
  let mode:View='track',instant=true,angle=.58,tilt=.54,zoom=1,heading=deck?Math.PI:0;
  let subject=-1,raise=0,threat=-1;
  // Lift a low lens above the freight container or a crate if it obscures
  // the sightline. Spring back gradually when the lane opens.
  const blockVolumes=(deck?[deck]:bind.crowd?district:obstacles).filter(b=>b.h>1.05).map(b=>new T.Box3(
    new V(b.x-b.w/2-.08,0,-b.y-b.d/2-.08),new V(b.x+b.w/2+.08,b.h+.15,-b.y+b.d/2+.08)
  ));
  const ray=new T.Ray(),intersection=new V();
  function resize(w:number,h:number,dpr:number){
    renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  function draw(a:Frame,b:Frame,alpha:number,dt:number,observer?:{x:number;y:number},fly?:number,queued?:readonly Frame[]){
    const p=a.pos,q=b.pos,u=a.rot,v=b.rot;
    for(let i=1;i<bodies.length;i++){
      const j=3*i,k=4*i+1,g=bodies[i];
      const theta=a.handoff&&b.handoff&&a.handoff.ids[owner[i]]!==b.handoff.ids[owner[i]]?0:alpha;
      g.position.set(p[j]+(q[j]-p[j])*theta,p[j+1]+(q[j+1]-p[j+1])*theta,p[j+2]+(q[j+2]-p[j+2])*theta);
      previous.set(u[k],u[k+1],u[k+2],u[k-1]);next.set(v[k],v[k+1],v[k+2],v[k-1]);
      g.quaternion.slerpQuaternions(previous,next,theta);
    }
    const time=a.t+(b.t-a.t)*alpha;
    mass?.sample(time,pb,pelvis,a.handoff,b.handoff,queued);
    if(mass&&watch.enabled){
      if(watch.observe(time,mass.flow))instant=true;
      mass.inspection.proxy=watch.active?watch.base:undefined;
      mass.inspection.highlight=watch.active?watch.walker:undefined;
      mass.inspection.other=watch.active&&watch.isolate?watch.walker:undefined;
    }
    const pairOnly=isolated||watch.active&&watch.isolate;
    eye.set(pb.x,pb.z+1.62,-pb.y);
    world.updateMatrixWorld(true);
    const feetOnly=inspectFeet&&a.trial?.stack&&b.trial?.stack;
    const mask=feetOnly&&feetOnly.teenBases.length?[...feetOnly.teenBases,...feetOnly.palmBases]:undefined;
    const supports=(a.ascent?.supportMask??0)|(b.ascent?.supportMask??0);
    for(let i=0;i<skins.length;i++){
      skins[i].root.visible=!pairOnly&&(inFrame[i]||!!(supports&(1<<i)))&&(!mask||i===5||mask.includes(i));
      if(i===0&&bind.banks)skins[i].update(a.palm,b.palm,alpha,time);
      else skins[i].update();
      if(i<(bind.passiveFrom??skins.length)){
        const s=b.hunt?.search,k=5*i;
        const target=s?.[k+3]?gaze.set(s[k],s[k+2]+1.62,-s[k+1]):eye;
        skins[i].eyes.update(target,dt);
      }
    }
    const speed=Math.hypot(b.vx,b.vy);
    if(speed>.18) heading=Math.atan2(b.vy,b.vx);
    const fight=b.fight;
    let guard=false;
    if(fight){
      let distance=1.65,candidate=-1;
      for(let i=0;i<pelvis.length;i++){
        const z=pelvis[i],d=Math.hypot(z.x-pb.x,z.y-pb.y)+(z.z-pb.z<.5?.26:0);
        const rank=d-(i===threat?.22:0);
        if(rank<distance){distance=rank;candidate=i}
      }
      threat=fight.target>=0?fight.target:candidate;
      if(threat>=0){
        const z=pelvis[threat];
        heading=fight.pad?Math.atan2(fight.pad.y,fight.pad.x):Math.atan2(z.y-pb.y,z.x-pb.x);
        guard=true;
      }
    }
    player.root.visible=mode!=='eyes'&&!pairOnly;
    player.update(pb.x,-pb.y,b.vx,b.vy,heading,dt,guard);player.root.position.y+=pb.z;
    if(fight)player.defend(fight,guard,dt,instant||dt===0);
    for(const {mesh,body,small} of blobs){
      // Inclined surfaces receive the directional shadow directly. A
      // floor-aligned blob would intersect the near edge of a tilted bank.
      if(selected||mask||cutaway||pairOnly||(bind.banks&&body.x<0)){mesh.visible=false;continue}
      mesh.visible=true;
      const z=mass?0:deck?(body.x>0&&body.x<deck.w&&Math.abs(body.y)<deck.d/2&&body.z>deck.h-.1?deck.h:0):groundZ(body.x,body.y),d=Math.max(0,body.z-z);
      mesh.position.set(body.x,body.y,z+.009);
      mesh.rotation.y=z>0&&z<.3?slopes[body.x<2.25?0:2].angle:0;
      const r=small?.47:1.19;
      mesh.scale.set(r,r*.79,1);
      mesh.material.opacity=(small?.75:.63)*Math.exp(-d*(small?3:.88));
    }
    // Focus follows the player and the nearby pursuers. Manual orbit is relative
    // to the yard, so an abrupt reversal doesn't swing the camera through the cast.
    const group=new V();let sum=0;
    pelvis.forEach(z=>{
      const w=1/(1+Math.pow(Math.hypot(z.x-pb.x,z.y-pb.y)/5,4));
      sum+=w;group.addScaledVector(point.set(z.x,z.z,-z.y),w);
    });
    group.divideScalar(sum);
    desired.copy(eye);desired.y-=.78;
    const gap=Math.hypot(group.x-eye.x,group.z-eye.z);
    if(mode==='wide')desired.set(0,.35,0);
    if(mode==='track')desired.lerp(group,Math.min(.58,3.7/Math.max(gap,.01)));
    if(mode==='close'){
      const i=subject>=0?subject:!fight&&b.load&&b.t-b.load.time<2.2?b.load.top:-1;
      if(i>=0){
        const z=pelvis[i],high=deck&&!bind.banks&&bind.climber===undefined&&bind.passiveFrom===undefined&&!params.has('pressure')&&!params.has('brace');
        desired.set(z.x,Math.max(.54,z.z+.03)+(high?.73:0),-z.y);
        if(b.surge?.i===i){
          desired.y=Math.max(.76,z.z+.20);
          desired.x+=Math.max(.05,Math.min(.90,-z.x*.25));
        }
        if(bind.climber===i&&!cutaway){
          // Keep both the ledge and the feet in view as the pack compresses.
          desired.y=Math.max(1.86,(deck?.h??2.9)*.73);
          desired.x+=.28;
        }
        if(bind.banks&&i===0){
          // Keep the closest foot and the leading hand in frame on banks.
          desired.x+=.22;desired.y=Math.max(.64,desired.y-.10);
        }
        if(bind.passiveFrom&&i===0){
          // Let the runner enter the frame, with a steady view of the lip
          // even if they go down. This camera is never read by the solver.
          desired.x=Math.max(-1.48,desired.x*.65);
          desired.y=Math.max(desired.y,(deck?.h??0)>1.8?(params.has('detail')?1.29:1.86):Math.min(1.15,.78+(deck?.h??0)*.45));
        }
      }
      else if(fight){
        desired.y+=.23;
        if(threat>=0){
          const z=pelvis[threat];
          desired.lerp(point.set(z.x,Math.max(.64,z.z+.17),-z.y),.42);
        }
      }
      else desired.lerp(group,Math.min(.33,1.35/Math.max(.01,gap)));
    }
    if(deck&&mode==='track')desired.set(Math.max(-1.42,group.x*.52),deck.h*.72+.07,-pb.y);
    if(edge&&mode==='close'&&subject<0)desired.set(0,pb.z+.05,-pb.y);
    if(observer){
      if(lowLens)desired.set(observer.x,.68,-observer.y);
      else desired.set(observer.x*.65+pb.x*.35,1.08,-observer.y*.65-pb.y*.35);
    }
    // Inspection lens used by the local film only. Frame the pursuer and
    // the actual player together even while they cannot see one another.
    const paired=import.meta.env.DEV&&mode==='close'&&subject>=0&&params.has('film')&&params.has('duet');
    if(paired)desired.lerp(point.set(pb.x,pb.z+.73,-pb.y),.5);
    if(watch.active)desired.set(watch.x,.75,-watch.y);
    const following=runner>=0&&mode==='track'&&mass&&!watch.enabled;
    if(following){
      const f=mass.flow,h=f.yaw[runner];
      desired.set(f.x[runner]+.47*Math.cos(h),.78,-f.y[runner]-.47*Math.sin(h));
    }
    if(tripod&&mode==='track'&&!following&&!watch.enabled)desired.set(fixed[0],.77,-fixed[1]);
    if(mode==='eyes'){desired.copy(group);desired.y+=.14}
    focus.lerp(desired,instant?1:1-Math.exp(-dt*(following?6:mode==='close'?4:2.85)));
    if(forward&&mode==='eyes'){
      if(speed>.25)facing.lerp(point.set(b.vx,0,-b.vy).normalize(),1-Math.exp(-dt*3.5));
      focus.copy(eye).addScaledVector(point.copy(facing).normalize(),3);focus.y-=.55;
    }
    const aspect=camera.aspect;
    let dist=mode==='wide'?Math.max(21,26/aspect):mode==='close'?4.9:Math.min(13.7,7.75+gap*.53);
    if(mass){
      if(mode==='wide')dist=Math.max(50,Math.min(139*bind.half/50,Math.sqrt(bind.crowd)*2.6+22))*Math.max(1,1/aspect);
      if(mode==='track')dist=following?4.3:19;
    }
    if(deck&&mode==='track')dist=tripod?8.9:7.55+.43*gap;
    if(paired)dist=4.25+.79*Math.hypot(pelvis[subject].x-pb.x,pelvis[subject].y-pb.y);
    if(watch.active)dist=watch.isolate?3.90:5.38;
    if(observer)dist=lowLens?3.5:4.65+.92*Math.hypot(observer.x-pb.x,observer.y-pb.y);
    dist*=zoom*(mode==='wide'?1:Math.max(1,Math.min(1.62,1.27/aspect)));
    let pitch=mode==='wide'?(mass?1.21:1.31):tilt;
    let phi=mode==='wide'?0:angle;
    if(watch.active){
      phi=watch.heading+angle-.5;
      pitch=T.MathUtils.clamp(pitch+(watch.isolate?-.28:.40),.08,1.45);
    }
    // Film-only lens move. No camera data is sent to the controllers.
    if(import.meta.env.DEV&&fly!==undefined&&mass&&mode==='track'){
      const sweep=params.has('sweep');
      const t=T.MathUtils.smootherstep(fly,0,sweep?.49:.72);
      dist=Math.exp(T.MathUtils.lerp(Math.log(Math.min(135*bind.half/50,Math.sqrt(bind.crowd)*2.7)),Math.log(dist),t));
      pitch=T.MathUtils.lerp(1.23,tilt,t);
      phi=T.MathUtils.lerp(0,angle,t)+.18*(fly-t);
      if(sweep){
        const orbit=T.MathUtils.smootherstep(fly,.27,1);
        phi+=1.58*orbit;
        pitch+=.225*Math.sin(orbit*Math.PI);
        dist*=1-.145*orbit;
      }
    }
    if(mode==='eyes')camera.position.copy(eye);
    else {
      const reach=Math.cos(pitch)*dist;
      camera.position.copy(focus).add(point.set(Math.sin(phi)*reach,Math.sin(pitch)*dist,Math.cos(phi)*reach));
      ray.set(focus,point.normalize());
      let lift=0;
      for(const box of blockVolumes){
        if(box.containsPoint(focus)||!ray.intersectBox(box,intersection))continue;
        const fraction=intersection.distanceTo(focus)/dist;
        if(fraction<1)lift=Math.max(lift,Math.min(4,(box.max.y-intersection.y)/Math.max(.15,fraction)));
      }
      raise=instant?lift:T.MathUtils.lerp(raise,lift,1-Math.exp(-dt*(lift>raise?10:3)));
      camera.position.y+=raise;
    }
    const fov=mode==='eyes'?69:mode==='close'?41:45;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
    camera.lookAt(focus);
    cine?.orient(b);
    mass?.render(camera);
    yard.update(camera);
    if(cine)cine.render();else renderer.render(scene,camera);
    if(mass)mass.stats.calls=renderer.info.render.calls;
    instant=false;
  }
  return {draw,resize,mass,watch,
    inspectFeet(on:boolean){inspectFeet=on},
    watchSteps(on:boolean){
      watch.enabled=on;watch.reset();instant=true;
      if(mass)mass.inspection.highlight=mass.inspection.proxy=mass.inspection.other=undefined;
    },
    cameraPacket:()=>mode==='eyes'||mode==='close'?{clip:matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(),follow:subject}:undefined,
    screenPoint:(x:number,y:number,z:number)=>{
      point.set(x,z,-y).project(camera);return {x:(1+point.x)*canvas.width*.5,y:(1-point.y)*canvas.height*.5,visible:Math.abs(point.z)<1};
    },
    perf:()=>({calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,pixels:canvas.width*canvas.height,...(mass?{mass:mass.stats}:{})}),
    stride:()=>player.stride(),
    seek(stride?:ReturnType<PlayerFigure['stride']>){
      watch.reset();
      if(stride){player.restoreStride(stride);if(!stride.phase){facing.set(1,0,0);threat=-1;heading=stride.heading}}
      instant=true;
    },
    pick(u:number,v:number) {
      // Pick against the live physics segments, even on a heavily deformed rig.
      const cast=new T.Raycaster();
      cast.setFromCamera(new T.Vector2(2*u-1,1-2*v),camera);
      let best=Infinity,index=-1;
      bind.rigs.forEach((r,i)=>{
        if(!skins[i]?.root.visible)return;
        for(let j=r.root;j<(bind.rigs[i+1]?.root??bodies.length);j++){
          bodies[j].getWorldPosition(point);
          const d=point.distanceTo(camera.position);
          if(d<best&&cast.ray.distanceToPoint(point)<.23){best=d;index=i}
        }
      });
      return index;
    },
    set(view:View,who=-1){mode=view;subject=Number.isInteger(who)&&who>=0&&who<pelvis.length?who:-1;instant=true;zoom=1;angle=deck?-.57:view==='close'?.43:.58;tilt=deck?.29:view==='close'?.29:mass?.49:.54},
    orbit(dx:number,dy:number){angle+=dx;tilt=T.MathUtils.clamp(tilt+dy,.05,1.52)},
    zoom(factor:number){zoom=T.MathUtils.clamp(zoom*factor,.4,1.85)},
    get deckLens(){return {pan:angle+.57,tilt:tilt-.29,zoom}},
    get heading(){return mode==='wide'?0:mode==='eyes'?Math.atan2(eye.x-focus.x,eye.z-focus.z):angle}
  };
}
