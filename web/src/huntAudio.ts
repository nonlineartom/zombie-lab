import type {Binding,Frame} from './hordeWorld.ts';
import {Sound} from './sound.ts';
type Screen=(x:number,y:number,z:number)=>{x:number;y:number;visible:boolean};

// Listen for a rising call, favouring closer voices. A contact sound needs
// a resolved solver event. Both the browser and film use the same listener.
export class HuntAudio {
  readonly sound:Sound;
  private readonly rig:Binding;
  private readonly heads:number[];
  private readonly wasCalling:Uint8Array;
  private caller=-1;
  private until=0;
  private last=-1;
  private lastHit=-1;
  constructor(binding:Binding,sound:Sound){
    this.sound=sound;
    this.rig=binding;
    this.heads=binding.rigs.map(r=>binding.names.indexOf('head'+r.suffix));
    this.wasCalling=new Uint8Array(this.heads.length);
  }
  update(f:Frame,project:Screen,width:number,paused:boolean){
    const h=f.hunt;
    if(!h)return;
    const audio=this.sound,dt=f.t-this.last,x=f.pos,p=3*this.rig.player;
    if(dt<0||f.t===0){
      this.caller=-1;this.until=0;this.lastHit=-1;
      this.wasCalling.fill(0);audio.hush();
    }
    let voice=-1,loudest=0;
    for(let i=0;i<this.heads.length;i++){
      const k=this.heads[i]*3;
      if(k<0)continue;
      const call=h.call[i],strength=call/(1+.055*Math.hypot(x[k]-x[p],x[k+1]-x[p+1]));
      if(call>.55&&!this.wasCalling[i]&&strength>loudest){voice=i;loudest=strength}
      if(call>.55||call<.32)this.wasCalling[i]=+(call>.55);
    }
    if(!audio.muted&&!paused&&dt>0){
      const start=voice>=0&&f.t>=this.until;
      if(start){this.caller=voice;this.until=f.t+1.05}
      if(this.caller>=0){
        const i=this.caller,k=this.heads[i]*3,at=project(x[k],x[k+1],x[k+2]);
        const pan=Math.max(-1,Math.min(1,2*at.x/width-1));
        const distance=Math.hypot(x[k]-x[p],x[k+1]-x[p+1]);
        audio.rally(this.rig.rigs[i].id,this.last<0?.02:Math.min(.08,dt),start?h.call[i]:0,
          {x:pan*2,y:0,z:-Math.max(1,distance*.55)});
        if(f.t>this.until+.4){this.caller=-1;audio.hush()}
      }
      const e=f.fight?.event;
      if(e&&e.t>this.lastHit&&f.t-e.t<.15){
        this.lastHit=e.t;
        audio.packContact(e.kind,e.damage);
      }
    }else if(paused||dt<0)audio.hush();
    this.last=f.t;
  }
}
