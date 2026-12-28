// Drive the promotion worker from the same 16:9 eye frustum as the repeatable
// promotion benchmark. Inspection cameras can freely orbit this live run. The
// frustum controls which bodies may be exchanged, never a decision or a hit.
import * as T from 'three';
import {readFile} from 'node:fs/promises';
import {Promotion} from '../src/promotion.ts';
export async function filmPool(world,specialists=false,allow=true) {
  const raw=await readFile(new URL('../public/promotion.bin',import.meta.url));
  const pool=new Promotion(world,raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),specialists);
  const camera=new T.PerspectiveCamera(69,16/9,.035,350),matrix=new T.Matrix4();
  const facing=new T.Vector3(1,0,0),focus=new T.Vector3(),desired=new T.Vector3();
  const j=world.pack.sims[0].playerBody*3,dt=world.spec.control_dt;
  const history=[];
  let previous;
  return {
    pool,
    before(){
      if(!allow)return;
      const f=world.frame(),p=f.pos;
      camera.position.set(p[j],p[j+2]+1.62,-p[j+1]);
      if(Math.hypot(f.vx,f.vy)>.25)
        facing.lerp(desired.set(f.vx,0,-f.vy).normalize(),1-Math.exp(-dt*3.5));
      focus.copy(camera.position).addScaledVector(desired.copy(facing).normalize(),3);focus.y-=.55;
      camera.lookAt(focus);camera.updateMatrixWorld();
      history.push({clip:matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(),follow:-1});
      if(history.length>3)history.shift();
      if(world.ticks%3===0)pool.camera(history.length===3?history[0]:undefined);
    },
    after(){
      const e=world.fight?.stats().event;
      if(e&&e!==previous){
        console.log('Contact',e.t.toFixed(3),'#'+pool.ids[e.i],e.kind,e.damage);
        previous=e;
      }
      pool.step();
      const swap=pool.event;
      if(swap)console.log('Pool',swap.at,'#'+swap.inId,'slot',swap.slot,'at',swap.approaching.toFixed(2),'metres');
    },
    frame(watch,walker){
      const f=pool.frame();
      const packet={...f,ids:[...f.ids],packed:[...f.packed],traces:f.traces&&[...f.traces],signals:f.signals&&[...f.signals],run:f.run&&[...f.run]};
      if(watch!==null){
        const id=Number(watch),slot=pool.ids.indexOf(id),index=pool.proxyIds.indexOf(id);
        if(slot<0&&index<0)throw Error('Missing crowd identity '+id);
        const c=slot<0?{x:pool.flow.x[index],y:pool.flow.y[index]}:world.actors[slot];
        packet.subject={id,slot,index,x:c.x,y:c.y,walker:walker?pool.proxyIds.indexOf(Number(walker)):-1};
      }
      return packet;
    },
    dispose(){pool.dispose()}
  };
}
