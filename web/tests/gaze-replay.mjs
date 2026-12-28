import * as T from 'three';
import { Skin } from '../src/skin.ts';
import { Horde, loadCast } from '../src/hordeWorld.ts';
import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { nameOf } from '../src/roster.ts';

const V=T.Vector3,Q=T.Quaternion;
const point=(a,i)=>new V(a[3*i],a[3*i+2],-a[3*i+1]);
const quat=(a,i)=>new Q(a[4*i+1],a[4*i+2],a[4*i+3],a[4*i]);
const image=(canvas,type='image/png')=>new Promise(resolve=>canvas.toBlob(resolve,type,.92));

// Record isolated, head-stabilised close-ups of the same simulated chase.
// Only the inspection camera follows the skull. The target comes from the
// actual player's body position and every rig plays in the shared solver.
export async function replay(send,film,attention=false){
  const [mj,assets]=await Promise.all([loadMujoco({locateFile:f=>f.endsWith('.wasm')?wasmUrl:f}),loadCast(async f=>(await fetch('/lab/'+f)).text())]);
  const h=new Horde(mj,assets,8,undefined,false,0,attention), binding=h.binding();
  if(attention&&!h.attention?.weights.length)throw Error('Missing attention checkpoint');
  const world=new T.Group();world.rotation.x=-Math.PI/2;
  const proxies=binding.names.map(()=>new T.Group());world.add(...proxies);
  const reports=[];
  const rigs=[];
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(576,324,false);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.setClearColor(0x171a1c);
  renderer.debug.onShaderError=(gl,p,v,f)=>{throw Error(gl.getShaderInfoLog(v)+' '+gl.getShaderInfoLog(f))};
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(19,16/9,.02,4);
  const light=new T.DirectionalLight(0xffeed0,1.85);
  scene.add(light,new T.HemisphereLight(0xe1f4ff,0xd7bdad,1.87),light.target);
  for(const r of binding.rigs){
    const index=n=>binding.names.indexOf(n+r.suffix),k=r.skull;
    const skin=await Skin.load('/lab/zombies/'+r.id+'.glb',n=>proxies[index(n)]??null,world.quaternion,{
      pos:n=>index(n)<0?null:point(binding.rest.pos,index(n)),
      quat:n=>index(n)<0?null:quat(binding.rest.rot,index(n)),
      skull:k?{at:new V(k.x,k.z,-k.y),r:k.r}:null
    },true);
    const head=skin.root.getObjectByName('Head'),left=skin.root.getObjectByName('LeftEye'),right=skin.root.getObjectByName('RightEye');
    if(!skin.eyes.present||!left||!right)throw Error(r.id+' missing eyes');
    const bind=head.getWorldQuaternion(new Q()).invert();
    const gaze=[left,right].map(node=>({node,bind:node.getWorldQuaternion(new Q()).invert()}));
    const report={id:r.id,frames:0,maxOff:0,inCone:0,withinOneDegree:0,maxAlignmentError:0,maxSocket:0};
    const corneas=skin.root.getObjectByName('Corneas');
    if(corneas&&corneas.geometry.attributes.position.count!==306)throw Error('Bad socket geometry on '+r.id);
    reports.push(report);rigs.push({r,skin,head,left,right,bind,gaze,report,corneas});
  }
  h.reset(8);
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  canvas.width=1152;canvas.height=648;
  const cases=[[0,5,9,4],[3,8,2,10],[6,7,1,0]];
  const frames=75;
  const sheet=document.createElement('canvas');sheet.width=3*476;sheet.height=4*268;
  const rows=sheet.getContext('2d');
  for(let k=0;k<cases.length*frames;k++){
    h.tick();h.tick();
    const f=h.frame(),player=point(f.pos,binding.player);player.y+=1.62;
    for(let i=1;i<proxies.length;i++){
      proxies[i].position.fromArray(f.pos,i*3);proxies[i].quaternion.copy(quat(f.rot,i));
    }
    world.updateMatrixWorld(true);
    const group=cases[Math.floor(k/frames)];
    for(let n=0;n<rigs.length;n++){
      const {r,skin,head,left,right,bind,gaze,report,corneas}=rigs[n];
      skin.update();skin.eyes.update(player,.04);
      const H=head.getWorldQuaternion(new Q()).multiply(bind),Hi=H.clone().invert();
      const front=new V(1,0,0).applyQuaternion(H),up=new V(0,1,0).applyQuaternion(H);
      const mid=left.getWorldPosition(new V()).lerp(right.getWorldPosition(new V()),.5);
      let err=0,inCone=true;
      for(const {node,bind:eyeBind} of gaze){
        const ray=player.clone().sub(node.getWorldPosition(new V())).normalize();
        const look=new V(1,0,0).applyQuaternion(node.getWorldQuaternion(new Q()).multiply(eyeBind));
        const local=ray.clone().applyQuaternion(Hi);
        const yaw=Math.atan2(local.z,local.x)/.73, pitch=Math.asin(local.y)/(local.y>0?.54:.575);
        inCone &&=corneas ? Math.hypot(yaw,pitch)<1 : Math.max(Math.abs(yaw),Math.abs(pitch))<1;
        report.maxSocket=Math.max(report.maxSocket,front.angleTo(look)*180/Math.PI);
        err=Math.max(err,ray.angleTo(look)*180/Math.PI);
      }
      report.frames++;report.maxOff=Math.max(err,report.maxOff);
      if(inCone){report.inCone++;if(err<1)report.withinOneDegree++}
      report.maxAlignmentError=Math.max(report.maxAlignmentError,Math.abs(err-skin.eyes.offTarget));
      if(!(report.maxAlignmentError<.0001&&report.maxSocket<=(corneas?42.001:53)))throw Error('Gaze disagreement: '+r.id);
      const i=group.indexOf(n),check=k===15;
      if(i<0&&!check||!film&&!check)continue;
      scene.add(skin.root);
      cam.position.copy(mid).addScaledVector(front,.40);cam.up.copy(up);cam.lookAt(mid);
      light.position.copy(mid).addScaledVector(front,1.8).addScaledVector(up,1.15).addScaledVector(new V().crossVectors(front,up),.65);
      light.target.position.copy(mid);
      renderer.render(scene,cam);
      scene.remove(skin.root);
      const label=(ctx,x,y)=>{
        ctx.font='bold 15px monospace';ctx.fillStyle='#14191cdf';ctx.fillRect(x+10,y+10,ctx.measureText(nameOf(r.id)).width+17,25);
        ctx.fillStyle='#f8f5e8';ctx.fillText(nameOf(r.id),x+18,y+28);
      };
      if(check){
        const x=n%3*476,y=Math.floor(n/3)*268;
        rows.drawImage(renderer.domElement,x,y,476,268);label(rows,x,y);
      }
      if(i>=0&&film){
        const x=i%2*576,y=Math.floor(i/2)*324;
        context.drawImage(renderer.domElement,x,y);label(context,x,y);
      }
    }
    if(film)await send('frame',await image(canvas,'image/jpeg'));
    if(k===15)await send(attention?'solver-attention.png':'solver.png',await image(sheet));
  }
  const stats=JSON.stringify(reports,(k,v)=>typeof v==='number'?+v.toFixed(5):v,2);
  await send(attention?'metrics-attention.json':'metrics.json',stats);
  for(const r of reports)await send('log',[r.id,r.inCone,r.withinOneDegree,r.maxAlignmentError,r.maxSocket].join(' '));
  for(const {skin} of rigs)skin.dispose();
  h.dispose();renderer.dispose();
}

// Paired trial at the same seed. A body from each run is rendered in
// isolation, camera at eye level looking back along the line to the player.
// All eleven agents stay in each physical world, including off-camera ones.
export async function compare(send,contact=false){
  const [mj,assets]=await Promise.all([loadMujoco({locateFile:f=>f.endsWith('.wasm')?wasmUrl:f}),loadCast(async f=>(await fetch('/lab/'+f)).text())]);
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(576,302,false);renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.setClearColor(0x202526);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(36,576/302,.025,5);
  const light=new T.DirectionalLight(0xffebcf,1.91);
  scene.add(light,new T.HemisphereLight(0xe1f4ff,0xd7bdad,1.82),light.target);
  const cast=[[0,9],[1,7],[5,2]],frames=78;
  const worlds=[];
  for(const attention of [false,true]){
    const h=new Horde(mj,assets,8,undefined,contact,0,attention), binding=h.binding();
    if(attention&&!h.attention?.weights.length)throw Error('Missing attention checkpoint');
    const world=new T.Group();world.rotation.x=-Math.PI/2;
    const proxies=binding.names.map(()=>new T.Group());world.add(...proxies);
    const rigs=[];
    for(const i of cast.flat()){
      const r=binding.rigs[i],index=n=>binding.names.indexOf(n+r.suffix),skull=r.skull;
      const skin=await Skin.load('/lab/zombies/'+r.id+'.glb',n=>proxies[index(n)]??null,world.quaternion,{
        pos:n=>index(n)<0?null:point(binding.rest.pos,index(n)),
        quat:n=>index(n)<0?null:quat(binding.rest.rot,index(n)),
        skull:{at:new V(skull.x,skull.z,-skull.y),r:skull.r}
      },true);
      rigs[i]={skin,id:r.id,neck:index('head')};
    }
    worlds.push({h,binding,world,proxies,rigs});
  }
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=1152;canvas.height=648;
  for(let g=0;g<cast.length;g++){
    for(const {h} of worlds){
      h.reset(8);
      if(contact){
        // Start at close range on an open patch of the yard. The only
        // change is initial position. The pilot and pursuers drive freely.
        h.pack.reset(-5.6,0,h.actors.map((_,i)=>{
          const a=i*2*Math.PI/h.actors.length;
          const r=i%2?1.89:1.63;
          return {x:-5.6+r*Math.cos(a),y:r*Math.sin(a),yaw:a+Math.PI};
        }));
        h.traits.forEach((t,i)=>t.apply(h.pack.sims[i]));
        h.sense();
      }
    }
    for(let k=0;k<frames;k++){
      ctx.fillStyle='#101617';ctx.fillRect(0,0,1152,648);
      for(const [col,{h,binding,world,proxies,rigs}] of worlds.entries()){
        h.tick();h.tick();
        const f=h.frame(),player=point(f.pos,binding.player);player.y+=1.62;
        for(let i=1;i<proxies.length;i++){
          proxies[i].position.fromArray(f.pos,i*3);proxies[i].quaternion.copy(quat(f.rot,i));
        }
        world.updateMatrixWorld(true);
        const x=576*col;
        ctx.fillStyle=col?'#ff905a':'#cecec5';ctx.font='bold 18px monospace';ctx.fillText(col?'LEARNED NECK CONTROL':'ORIGINAL NECK CONTROL',x+18,29);
        for(const [j,n] of cast[g].entries()){
          const {skin,id,neck}=rigs[n];
          skin.update();skin.eyes.update(player,k?.04:0);
          scene.add(skin.root);
          const p=point(f.pos,neck);p.y+=.073;
          const front=player.clone().sub(p).normalize();
          front.y=Math.max(-.19,Math.min(.19,front.y));front.normalize();
          cam.position.copy(p).addScaledVector(front,contact?.81:1.16);cam.lookAt(p);
          const side=new V().crossVectors(front,cam.up);
          light.position.copy(p).addScaledVector(front,1.65).addScaledVector(cam.up,1.38).addScaledVector(side,.83);
          light.target.position.copy(p);
          renderer.render(scene,cam);
          scene.remove(skin.root);
          const y=44+302*j;
          ctx.drawImage(renderer.domElement,x,y);
          ctx.fillStyle='#14191cdf';ctx.font='bold 15px monospace';ctx.fillRect(x+11,y+262,ctx.measureText(nameOf(id)).width+22,28);
          ctx.fillStyle='#f8f5e8';ctx.fillText(nameOf(id),x+22,y+281);
        }
      }
      await send('frame',await image(canvas,'image/jpeg'));
    }
  }
  for(const {h,rigs} of worlds){rigs.forEach(({skin})=>skin.dispose());h.dispose()}
  renderer.dispose();
}
