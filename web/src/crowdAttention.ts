import { AttentionModel, profiles, type Profile } from './attentionModel.ts';
import { AttentionTracks, CAPACITY, type Reading } from './attentionTracks.ts';
import { checkMix, profileIndex, type AttentionMix } from './attentionTraits.ts';
import { draw } from './persona.ts';
import type { SoundMemory } from './soundMemory.ts';
import type { CrowdFlow } from './crowdFlow.ts';
import type { SwarmFlock } from './swarmFlock.ts';

const unit=(x:number)=>Math.min(1,Math.max(0,x));
const SECTORS=12, ARC=2*Math.PI/SECTORS;
const sector=(angle:number)=>(Math.round(angle/ARC)%SECTORS+SECTORS)%SECTORS;
const diff=(i:number,j:number)=>Math.min(Math.abs(i-j),SECTORS-Math.abs(i-j));

export type AttentionOptions = {
  mix?:AttentionMix;
  // A directional call is an explicit experimental channel. Body mode
  // substitutes the observed facing of the caller. Neither shares a point.
  signals?:'call'|'body'|'off';
  variation?:number;
};
export type Disturbance = Reading & {radius:number};
type Audience=(id:number,slot:number)=>boolean;

export class CrowdAttention {
  readonly id:Uint32Array;
  readonly profile:Uint8Array;
  readonly urgency:Float32Array;
  readonly focus:Int32Array; // positive = heard key, 0 = original, -1 = neighbour
  readonly goalX:Float32Array;
  readonly goalY:Float32Array;
  readonly confidence:Float32Array;
  readonly signal:Float32Array;
  readonly muted:Uint8Array;
  readonly margin:Float32Array;
  readonly evidence:Float32Array;
  readonly peerLevel:Float32Array;
  readonly tracks:AttentionTracks;
  recall?:SoundMemory;
  private readonly flow:CrowdFlow;
  private readonly net:AttentionModel;
  private readonly mix:AttentionMix;
  private readonly signals:'call'|'body'|'off';
  private readonly variation:number;
  private readonly overrides=new Map<number,Profile>();
  private readonly second:Uint8Array;
  private readonly blend:Float32Array;
  private readonly bearing:Uint8Array;
  private readonly calls:Float32Array;
  private readonly neighbours:Uint8Array;
  private seed=0;
  private time=0;
  private pulse=0;

  constructor(flow:CrowdFlow,model:AttentionModel,seed:number,options:AttentionOptions={}){
    if(!flow.swarm)throw Error('Attention requires local district sensing');
    this.flow=flow;this.net=model;this.mix=checkMix(options.mix??'balanced');
    this.signals=options.signals??'call';this.variation=options.variation??.15;
    if(!['call','body','off'].includes(this.signals)||!(this.variation>=0&&this.variation<=.5))
      throw Error('Invalid attention options');
    const n=flow.count,f=()=>new Float32Array(n),u=()=>new Uint8Array(n);
    this.tracks=new AttentionTracks(n);
    this.id=new Uint32Array(n);this.profile=u();this.second=u();this.blend=f();this.urgency=f();
    this.focus=new Int32Array(n);this.goalX=f();this.goalY=f();this.confidence=f();
    this.signal=f();this.muted=u();this.margin=f();this.evidence=f();this.peerLevel=f();
    this.bearing=u();this.calls=new Float32Array(n*SECTORS);this.neighbours=u();
    this.reset(seed);
  }

  reset(seed:number){
    this.seed=seed;this.time=this.pulse=0;this.recall?.reset(seed);
    for(let i=0;i<this.id.length;i++)this.replace(i,this.flow.firstId+i);
  }

  // A slot changing owners keeps no evidence. The profile follows the id.
  replace(i:number,id:number){
    this.slot(i);
    this.recall?.replace(i,id);
    this.id[i]=id;this.muted[i]=0;this.urgency[i]=draw(this.seed,id,188);
    this.deal(i);this.clear(i);
  }

  private deal(i:number){
    const id=this.id[i],override=this.overrides.get(id);
    const p=this.profile[i]=override?profiles.indexOf(override):profileIndex(this.seed,id,this.mix);
    this.second[i]=(p+1+Math.floor(draw(this.seed,id,186)*4))%5;
    this.blend[i]=this.variation*draw(this.seed,id,187);
  }

  assign(id:number,profile?:Profile){
    if(profile===undefined)this.overrides.delete(id);
    else {
      if(!profiles.includes(profile))throw Error('Unknown attention profile');
      this.overrides.set(id,profile);
    }
    const i=this.id.indexOf(id);
    if(i>=0)this.deal(i);
  }

  clear(i:number){
    this.tracks.clear(i);this.recall?.clear(i);this.begin(i);
    this.focus[i]=this.goalX[i]=this.goalY[i]=this.confidence[i]=this.signal[i]=0;
    this.margin[i]=this.evidence[i]=this.peerLevel[i]=this.bearing[i]=0;
  }
  advance(dt:number){this.time+=dt}
  private slot(i:number){
    if(!Number.isInteger(i)||i<0||i>=this.id.length)throw Error('Invalid attention slot');
  }

  // Hosts with their own sensor model can deliver per-listener estimates.
  hear(i:number,reading:Reading){
    this.slot(i);
    const k=this.tracks.hear(i,reading,this.time);
    if(k!==undefined)this.recall?.hear(i,k,reading,this.time);
  }
  reject(i:number,key:number){
    this.slot(i);
    if(this.recall&&!this.recall.outcome(this.tracks.find(i,key,this.time),-1))return false;
    return this.tracks.reject(i,key);
  }
  // A verified find affects subsequent encounters only.
  confirm(i:number,key:number){
    this.slot(i);
    return this.recall?.outcome(this.tracks.find(i,key,this.time),1)??false;
  }

  // Optional synthetic sensor for headless studies. Obstructions muffle
  // sound and localisation has independent seeded error at each listener.
  emit(r:Disturbance,audience?:Audience){
    if(!(r.radius>0&&Number.isFinite(r.radius)&&r.level>0&&r.level<=1&&
         Number.isFinite(r.x)&&Number.isFinite(r.y)))throw Error('Invalid disturbance');
    const f=this.flow,flock=f.swarm!.flock,channel=250+4*this.pulse++;
    let heard=0;
    for(let i=0;i<this.id.length;i++){
      if(f.floorHeight[i]>0||f.mobility[i]<=0||(audience&&!audience(this.id[i],i)))continue;
      const dx=r.x-f.x[i],dy=r.y-f.y[i],d=Math.hypot(dx,dy);
      if(d>=r.radius)continue;
      const level=r.level*(1-d/r.radius)*(flock.clear(f.x[i],f.y[i],dx,dy)?1:.32);
      if(level<.12)continue;
      const id=this.id[i],error=.16+.28*(1-level);
      const x=r.x+error*(draw(this.seed,id,channel)+draw(this.seed,id,channel+1)-1);
      const y=r.y+error*(draw(this.seed,id,channel+2)+draw(this.seed,id,channel+3)-1);
      this.hear(i,{key:r.key,origin:r.origin,signature:r.signature,x,y,level});heard++;
    }
    return heard;
  }

  // SwarmFlock filters peers against the same walls and 3 m range as
  // social pressure. Every listener samples before this batch acts.
  begin(i:number){
    if(this.neighbours[i])this.calls.fill(0,i*SECTORS,(i+1)*SECTORS);
    this.neighbours[i]=0;
  }
  peer(i:number,j:number,w:number){
    if(this.signals==='off'||!this.signal[j]||this.muted[j])return;
    const k=this.signals==='body'?sector(this.flow.yaw[j]):this.bearing[j];
    const base=i*SECTORS,a=w*this.signal[j];
    this.calls[base+k]+=a;
    this.calls[base+(k+1)%SECTORS]+=.36*a;
    this.calls[base+(k+SECTORS-1)%SECTORS]+=.36*a;
    this.neighbours[i]=1;
  }

  decide(i:number,f:SwarmFlock,speed:number){
    const t=this.tracks,b=i*CAPACITY,h=i*SECTORS,net=this.net,x=net.input;
    const prev=this.focus[i],oldSector=this.bearing[i];
    this.focus[i]=this.signal[i]=this.margin[i]=this.confidence[i]=0;
    this.evidence[i]=this.peerLevel[i]=0;
    t.expire(i,this.time);
    if(!this.neighbours[i]&&!t.key[b]&&!t.key[b+1]&&!t.key[b+2])return false;
    const ax=this.flow.x[i],ay=this.flow.y[i];
    x[11]=f.confidence[i];
    x[12]=x[11]?unit(Math.hypot(f.goalX[i]-ax,f.goalY[i]-ay)/20):0;
    x[13]=f.seen[i];x[14]=f.pressure[i];
    x[15]=unit(Math.max(.525,speed)/1.5);x[16]=this.urgency[i];
    let covered=0;
    for(let k=b;k<b+CAPACITY;k++){
      if(!t.key[k])continue;
      const dx=t.x[k]-ax,dy=t.y[k]-ay,bin=sector(Math.atan2(dy,dx));
      // Suppress a duplicate peer bearing for a locally inspected track.
      covered|=(1<<bin)|(1<<((bin+1)%SECTORS))|(1<<((bin+SECTORS-1)%SECTORS));
      x.set(t.observe(k,net));
      x[5]=t.level[k];x[6]=unit(Math.hypot(dx,dy)/20);x[7]=1;
      x[8]=unit(this.calls[h+bin]);x[9]=t.corroborated(k,this.time);x[10]=+(prev===t.key[k]);
      this.offer(i,t.key[k],bin,t.x[k],t.y[k],k);
    }
    if(this.neighbours[i]){
      // Only actual peaks can be followed. Two opposing calls never
      // manufacture a waypoint at their midpoint.
      let best=0,bin=0;
      for(let j=0;j<SECTORS;j++){
        const a=this.calls[h+j];
        if((covered&(1<<j))||a<=best||a<this.calls[h+(j+1)%SECTORS]||
          a<this.calls[h+(j+SECTORS-1)%SECTORS])continue;
        best=a;bin=j;
      }
      if(best>0){
        x.fill(0,0,11);x[8]=unit(best);x[10]=+(prev===-1&&diff(oldSector,bin)<=1);
        this.offer(i,-1,bin,ax+6*Math.cos(bin*ARC),ay+6*Math.sin(bin*ARC));
      }
    }
    return this.focus[i]!==0;
  }

  private offer(i:number,key:number,bin:number,gx:number,gy:number,slot=-1){
    const y=this.net.score(),p=this.profile[i],q=this.second[i],w=this.blend[i];
    const x=this.net.input;
    const memory=slot<0?undefined:this.recall?.score(i,slot,x[8],
      (p===2?1-w:0)+(q===2?w:0),x[9],x);
    const advantage=y[p]+w*(y[q]-y[p])+(memory?.[0]??0);
    if(advantage<=this.margin[i])return;
    this.margin[i]=advantage;this.focus[i]=key;
    this.goalX[i]=gx;this.goalY[i]=gy;this.bearing[i]=bin;
    this.confidence[i]=unit(.52+advantage);
    this.evidence[i]=this.net.input[0];this.peerLevel[i]=this.net.input[8];
    // A turn seen second-hand cannot create another call.
    this.signal[i]=key>0?unit((y[5+p]+w*(y[5+q]-y[5+p]))*(1+(memory?.[1]??0))):0;
  }
}

// Opt-in only. No model import, allocation or source is added to the default scene.
export function attachAttention(flow:CrowdFlow,weights:unknown,seed:number,options?:AttentionOptions){
  return flow.attention=new CrowdAttention(flow,new AttentionModel(weights),seed,options);
}
