import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Eyes} from '../src/eyes.ts';

export async function sheet(args,send){
 if(args.includes('compare')){
   const {compare}=await import('./gaze-replay.mjs');
   await compare(send,args.includes('contact'));return;
 }
 if(args.includes('solver')||args.includes('film')){
   const {replay}=await import('./gaze-replay.mjs');
   await replay(send,args.includes('film'),args.includes('attention'));
   return;
 }
 const {rigs}=await(await fetch('/lab/manifest.json')).json();
 const scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 const n=420;
 renderer.setSize(n,n,false);
 renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.setClearColor(0x1f262a);
 const dir=new T.DirectionalLight(0xffeecc,1.85);dir.position.set(2,1,-1);scene.add(dir,new T.HemisphereLight(0xfffeee,0xefeeee,2));
 const models=[];
 for(const rig of rigs){
   const root=new T.Group();
   root.add((await new GLTFLoader().loadAsync('/lab/zombies/'+rig+'.glb')).scene);
   root.rotation.y=Math.PI/2;root.updateMatrixWorld(true);
   const head=root.getObjectByName('Head'),base=head.getWorldPosition(new T.Vector3());
   const eyes=new Eyes(root,new T.Vector3(1,0,0));
   await send('log', rig+' '+eyes.present+' '+root.getObjectByName('LeftEye')?.getWorldPosition(new T.Vector3()).toArray().map(n=>n.toFixed(4)).join(' '));
   models.push({rig,root,head,base,eyes});
 }
 if(args.includes('target'))return pointer(models,scene,renderer,send);
 for(const name of args){
 const canvas=document.createElement('canvas');canvas.width=n*3;canvas.height=n*4;
 const ctx=canvas.getContext('2d');
 for(let i=0;i<models.length;i++){
   const {rig,root,head,base,eyes}=models[i];
   scene.add(root);
   const centres=[30,95,115,161,150,83,158,161,135,138,123];
   const close=name.startsWith('detail');
   const w=close?.13:.35,cx=(i%3)*n,cy=Math.floor(i/3)*n;
   const main=base.clone().add(new T.Vector3(.08,.06+(close?(210-centres[i])/1200:0),0));
   const cam=new T.OrthographicCamera(-w/2,w/2,w/2,-w/2,.02,5);
   cam.position.copy(main).add(new T.Vector3(1,0,0));cam.lookAt(main);
   const target=main.clone().add(new T.Vector3(1,0,0));
   if(name.includes('right'))target.z-=.51;
   if(name.includes('left'))target.z+=.58;
   if(name.includes('three')){cam.position.z-=.78;cam.lookAt(main)}
   if(name.includes('up'))target.y+=.36;
   eyes.update(target,0);
   renderer.render(scene,cam);
   ctx.drawImage(renderer.domElement,cx,cy);
   if(name.includes('grid')){
     for(let k=-(close?65:170);k<=(close?65:170);k+=close?5:10){
       const q=n/2+k*n/w/1000;
       ctx.beginPath();ctx.moveTo(cx+q,cy);ctx.lineTo(cx+q,cy+n);ctx.moveTo(cx,cy+q);ctx.lineTo(cx+n,cy+q);
       ctx.strokeStyle=k%(close?10:50)===0?'#a0f8ff88':'#9bffff3f';ctx.stroke();
     }
   }
   ctx.fillStyle='#16161a';ctx.fillRect(cx,cy,195,23);ctx.fillStyle='#ffd670';ctx.font='15px monospace';ctx.fillText(rig,cx+8,cy+16);
   scene.remove(root);
 }
 await send(name+'.png',await new Promise(resolve=>canvas.toBlob(resolve)));
 }
}

// An isolated calibration target moves within the socket's usable field.
// Heads stay in the GLB bind pose. No game code reads the diagnostic target.
async function pointer(models,scene,renderer,send){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=1152;canvas.height=648;
  renderer.setSize(576,298,false);
  const cam=new T.PerspectiveCamera(15,576/298,.02,3);
  const order=[[9,4,8,1],[5,6,2,0],[7,10,3,9]];
  const count=75;
  let maxError=0;
  for(let i=0;i<3*count;i++){
    const q=(i%count)/(count-1), angle=q*Math.PI*2;
    const right=.58*Math.sin(angle),up=.24*Math.sin(angle*2);
    const rows=order[Math.floor(i/count)];
    ctx.fillStyle='#101617';ctx.fillRect(0,0,1152,648);
    ctx.font='bold 17px monospace';ctx.fillStyle='#eee9de';ctx.fillText('EYE TEST',19,31);
    ctx.fillStyle='#56605f';ctx.fillRect(160,25,947,2);
    ctx.fillStyle='#ff7846';ctx.beginPath();ctx.arc(633+right*802,26-up*64,9,0,2*Math.PI);ctx.fill();
    for(let j=0;j<rows.length;j++){
      const {root,eyes,rig}=models[rows[j]];
      const mid=root.getObjectByName('LeftEye').getWorldPosition(new T.Vector3()).lerp(root.getObjectByName('RightEye').getWorldPosition(new T.Vector3()),.5);
      cam.position.copy(mid).add(new T.Vector3(.411,0,0));cam.lookAt(mid);
      const target=mid.clone().add(new T.Vector3(1,up,-right));
      eyes.update(target,.04);
      maxError=Math.max(maxError,eyes.offTarget);
      const x=j%2*576,y=52+Math.floor(j/2)*298;
      scene.add(root);renderer.render(scene,cam);scene.remove(root);
      ctx.drawImage(renderer.domElement,x,y);
      ctx.font='bold 15px monospace';ctx.fillStyle='#14191cdf';ctx.fillRect(x+9,y+9,ctx.measureText(rig).width+17,24);
      ctx.fillStyle='#f8f5e8';ctx.fillText(rig.replaceAll('_',' '),x+17,y+26);
    }
    await send('frame',await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94)));
  }
  if(maxError>.05)throw Error('In-range tracking error '+maxError);
  await send('log', 'All 11 tracking within '+maxError.toFixed(5)+' degrees of the moving calibration target.');
}
