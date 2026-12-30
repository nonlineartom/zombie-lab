import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PlayerFigure } from './feel.ts';
// The lab's spectator figure wears a rescue suit so the target is legible in the crush.
// As in the solo lab it follows the measured velocity of the upright player cylinder.
export function responder(){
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

export function shadowTexture(){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d')!, grad=ctx.createRadialGradient(32,32,1,32,32,32);
  grad.addColorStop(0,'#000b');grad.addColorStop(.44,'#0005');grad.addColorStop(1,'#0000');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);return new T.CanvasTexture(c);
}
