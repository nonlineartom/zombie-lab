// Render original high-detail poses from the test capture with a fixed
// inspection camera. Other actors and walls are hidden after simulation.
import * as T from 'three';
import {sole} from '../src/sole.ts';

export function closeViews(renderer,sc,draw,f,frames,shots,set){
  const w=480,h=300;
  const canvas=document.createElement('canvas');
  canvas.width=3*w;canvas.height=2*h;
  const ctx=canvas.getContext('2d');
  const camera=new T.PerspectiveCamera(24,w/h,.03,20);
  renderer.setSize(2*w,2*h);
  renderer.setClearColor(0x34404a);
  sc.add(new T.HemisphereLight(0xfffaf1,0xc8d4e4,2.1));
  const sun=new T.DirectionalLight(0xffeed3,2.5);
  const ground=new T.Mesh(new T.PlaneGeometry(18,18),new T.MeshStandardMaterial({color:0x565d63}));
  ground.rotateX(-Math.PI/2);
  const grid=new T.GridHelper(8,32,0x8a9396,0x646f76);
  grid.position.y=.003;
  sc.add(sun,ground,grid);
  f.x.fill(100);
  const center=(a,leg)=>{
    const p={};
    sole(p,a.rig,a.phase,leg);
    p.x+=leg?a.RX:a.LX;p.y+=leg?a.RY:a.LY;
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw);
    return [a.x+p.x*c-p.y*s,a.y+p.x*s+p.y*c,p.z+(leg?a.R:a.L)];
  };
  return shots.map(([walker,base,start,dt,angle,leg=0,dist=1.9,elevation=.42])=>{
    const found=frames.filter(x=>x.sub&&x.walker.id===walker&&x.body.id===base);
    if(!found.length)throw Error('Missing shot pair '+walker+'/'+base);
    const pick=t=>found.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b);
    const mid=pick(start+2.5*dt),[x,y,z]=center(mid.walker,leg);
    const a=angle*Math.PI/180;
    camera.position.set(dist*Math.cos(a),z+elevation,-dist*Math.sin(a));
    camera.lookAt(0,z+.085,0);
    sun.position.copy(camera.position);sun.position.y+=2.5;
    for(let i=0;i<6;i++){
      const frame=pick(start+i*dt),{walker:u,body:v}=frame;
      set(0,u,u.x-x,u.y-y);set(1,v,v.x-x,v.y-y);
      f.z[0]=u.Z;f.z[1]=v.Z;
      if(draw.update(camera,f).near!==2)throw Error('Expected two high-detail meshes');
      renderer.render(sc,camera);
      const ox=i%3*w,oy=Math.floor(i/3)*h;
      ctx.drawImage(renderer.domElement,ox,oy,w,h);
      ctx.fillStyle='#0d151bf0';ctx.fillRect(ox,oy,180,22);
      ctx.font='bold 13px monospace';ctx.fillStyle='#f7f9fb';
      ctx.fillText('#'+walker+' / #'+base+'  '+frame.t.toFixed(3)+' s',ox+6,oy+15);
    }
    return canvas.toDataURL('image/jpeg',.9).split(',')[1];
  });
}
