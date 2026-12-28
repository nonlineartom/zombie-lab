import { Fever } from './fever.ts';
import { feverWeights } from './feverWeights.ts';
import { SwarmNet } from './swarmNet.ts';
import { wildWeights } from './wildWeights.ts';
import { variants } from './variantWeights.ts';
import type { CrowdFlow } from './crowdFlow.ts';
import type { SwarmFlock } from './swarmFlock.ts';

// Perception is shared by the reduced swarm and the articulated platform test.
// Neither caller needs access to the other's movement integrator.
type GroupState={
  count:number;
  waves?:Pick<NonNullable<CrowdFlow['waves']>,'lone'|'patch'|'drive'|'sound'>;
  contacts:Pick<CrowdFlow['contacts'],'compression'>;
};

export function signalGain(value:string|null){
  const v=Number(value);
  return value!==null&&value!==''&&Number.isFinite(v)?Math.max(0,Math.min(1.5,v)):1;
}
export const strains=['echo','vortex','tangle','stampede'] as const;
type Expert=typeof strains[number];
type Variant=`cell${number}`;
export type Strain=Expert|'mix'|'fever'|'draw'|Variant;
export const groupNames=['Bursts','Quiet','Roam','Push'];
export const cells=variants.map(v=>({id:`cell${v.key}` as Variant,key:v.key,group:v.group,links:v.links}));
export const names:Record<Strain,string>={mix:'Wild mix',fever:'Fever',echo:'Echo',vortex:'Vortex',tangle:'Tangle',stampede:'Stampede',draw:'Wild draw'};
for(const {id,key,group} of cells)names[id]='#'+key+' · '+groupNames[group];
export function variantIndex(s:Strain){return cells.findIndex(c=>s===c.id)}
export function expertIndex(s:Strain){return strains.findIndex(k=>s===k)}
export function readyStrain(s:Strain):boolean{
  const live=(w:ArrayLike<number>)=>Array.prototype.some.call(w,(x:number)=>x!==0);
  if(s==='fever')return live(feverWeights)&&wildWeights.every(live);
  if(s==='draw')return variants.length>0&&variants.every(v=>live(v.w));
  const i=variantIndex(s);
  if(i>=0)return live(variants[i].w);
  return s==='mix'?wildWeights.every(live):expertIndex(s)>=0&&live(wildWeights[expertIndex(s)]);
}
export function readStrain(s:unknown):Strain|undefined{
  if(s==='mix'||s==='fever'||s==='draw')return s;
  return strains.find(v=>v===s)??cells.find(v=>v.id===s)?.id;
}
const signed=(x:number)=>Math.max(-1,Math.min(1,x));
const unit=(x:number)=>Math.max(0,Math.min(1,x));
function hash(n:number){
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}

// The specialists and archive share sensors and actuators. Only the weights
// differ. A neighbour can communicate arousal, but never a position or a
// destination through this channel. Everything feeds the normal gait.
export class WildCrowd {
  readonly nets:SwarmNet[];
  readonly defaults:readonly ArrayLike<number>[];
  readonly colours?:Uint8Array;
  private readonly fixed:number;
  readonly kind:Strain;
  readonly fever?:Fever;
  // Zero blocks only the signal produced by nearby networks. Cohesion,
  // sight, hearing and contact stay active.
  gain=1;
  readonly type:Uint8Array;
  readonly call:Float32Array;
  readonly adaptation:Float32Array;
  readonly brace:Float32Array;
  readonly pace:Float32Array;
  readonly spin:Float32Array;
  readonly chorus:Float32Array;
  readonly bond:Float32Array;
  readonly turn:Float32Array;
  readonly anchor:Int32Array;
  readonly hand:Float32Array;
  private readonly impulse:Float32Array;
  private readonly contact:Float32Array;
  private readonly chirality:Float32Array;
  private readonly vx:Float32Array;
  private readonly vy:Float32Array;
  private readonly handed:Float32Array;
  private readonly signal:Float32Array;
  private readonly best:Float32Array;
  private readonly affinity:Float32Array;
  private readonly attention:Int32Array;
  dx=0;dy=0;
  constructor(n:number,kind:Strain){
    this.kind=kind;if(kind==='fever')this.fever=new Fever(n);
    const cell=variantIndex(kind);
    // The lottery samples actual evolved weights. It has no access to
    // the measured score column or the timing of the training encounters.
    const set=kind==='draw'?variants:cell<0?undefined:[variants[cell]];
    this.defaults=set?set.map(v=>v.w):wildWeights;
    this.nets=this.defaults.map(w=>new SwarmNet(w));
    this.colours=set?Uint8Array.from(set,v=>v.group):undefined;
    this.fixed=cell>=0?0:expertIndex(kind);
    const f=()=>new Float32Array(n);
    this.type=new Uint8Array(n);this.chirality=f();this.hand=f();
    this.call=f();this.adaptation=f();this.brace=f();this.pace=f();
    this.spin=f();this.chorus=f();this.bond=f();this.turn=f();
    this.impulse=f();this.contact=f();this.vx=f();this.vy=f();
    this.handed=f();this.signal=f();this.best=f();this.affinity=f();
    this.anchor=new Int32Array(n);this.attention=new Int32Array(n);
  }
  reset(f:GroupState,seed:number){
    const fixed=this.fixed;
    for(let i=0;i<f.count;i++){
      // Neighbours often begin with related temperaments. Nothing refers
      // to that group again, even if the original patch completely splits.
      const u=hash(seed^Math.imul(i+1,7919)),patch=f.waves!.patch[i];
      const kin=hash(seed^Math.imul(patch+1,0x8538ec13));
      this.type[i]=fixed>=0?fixed:Math.floor(this.nets.length*(u<.14||f.waves!.lone[i]?hash(seed^Math.imul(65537,i+1)):kin));
      this.chirality[i]=hash(seed^Math.imul(i+1,21739))-.5+.69*(hash(seed^Math.imul(23289,patch+7))-.5);
      this.adopt(i);
    }
  }
  adopt(i:number){
    this.fever?.adopt(i,this.type[i]);
    this.anchor[i]=this.attention[i]=-1;
    this.pace[i]=1;this.hand[i]=this.chirality[i];
    this.call[i]=this.adaptation[i]=this.brace[i]=this.bond[i]=this.turn[i]=0;
    this.spin[i]=this.chorus[i]=this.impulse[i]=this.contact[i]=0;
    this.vx[i]=this.vy[i]=this.best[i]=this.affinity[i]=this.signal[i]=this.handed[i]=0;
  }
  replace(i:number){
    // A promotion reuses the array index for a different body. Forget
    // links pointing to the old occupant as well as the occupant's state.
    this.adopt(i);
    for(let j=0;j<this.anchor.length;j++){
      if(this.anchor[j]===i){this.anchor[j]=-1;this.affinity[j]=0}
      if(this.attention[j]===i)this.attention[j]=-1;
    }
  }
  // The perception batch finishes before any participant can emit again.
  begin(i:number){
    this.fever?.begin(i);
    this.spin[i]=this.chorus[i]=this.impulse[i]=this.handed[i]=this.signal[i]=0;
    this.best[i]=this.vx[i]=this.vy[i]=0;this.attention[i]=-1;
  }
  peer(i:number,j:number,x:number,y:number,d:number,w:number,closing:number,rvx:number,rvy:number){
    const q=w/(.3+d);
    this.spin[i]+=q*(x*rvy-y*rvx);
    this.chorus[i]+=w*this.call[j];this.handed[i]+=w*this.hand[j];
    this.signal[i]+=w;
    this.impulse[i]+=w*Math.max(0,closing);
    // With attention to one familiar neighbour there is a cost to
    // switching allegiance. Losing sight immediately breaks the link.
    const score=q*(j===this.anchor[i]?1+2*this.affinity[i]:1);
    if(score>this.best[i]){
      this.best[i]=score;this.attention[i]=j;
      this.vx[i]=x/d;this.vy[i]=y/d;
    }
  }
  sense(i:number,f:GroupState,s:SwarmFlock,base:Float32Array,ux:number,uy:number,free:number,room:number){
    const w=f.waves!,net=this.nets[this.type[i]],b=net.obs;
    const inv=1/Math.max(1,this.signal[i]);
    const spin=this.spin[i]=signed(this.spin[i]*inv*2.4);
    const voices=this.chorus[i]=signed(this.chorus[i]*inv*this.gain);
    const hand=this.hand[i]=signed(.78*this.hand[i]+.25*this.handed[i]*inv+.086*this.chirality[i]+.22*spin);
    const side=hand<0?-1:1,local=unit(this.signal[i]*.54);
    this.affinity[i]=this.attention[i]<0?0:this.attention[i]===this.anchor[i]?Math.min(1,this.affinity[i]+.22):.16;
    this.anchor[i]=this.attention[i];
    const pressure=s.pressure[i],shock=unit(this.impulse[i]*inv*2.25);
    const load=unit(pressure*.58+f.contacts.compression[i]*9+shock*.45);
    const surge=load-this.contact[i];this.contact[i]+=.28*surge;
    const activity=Math.max(s.confidence[i],w.sound[i]*.9);
    b[0]=1;b[1]=base[1];b[2]=activity*2-1;b[3]=base[3];
    b[4]=s.density[i]*2-1;b[5]=2*load-1;b[6]=signed(3*surge);
    b[7]=spin*side;b[8]=base[8];b[9]=base[14];
    b[10]=this.affinity[i]*2-1;b[11]=voices;b[12]=this.call[i];b[13]=this.adaptation[i];
    b[14]=this.turn[i]*side;b[15]=this.brace[i];b[16]=this.pace[i]-1;b[17]=w.drive[i]*2-1;
    const a=this.fever?this.fever.blend(i,this.type[i],b,this.nets,this.gain):net.run();
    this.call[i]+=.63*(a[4]-this.call[i]);
    this.adaptation[i]+=.09*(this.call[i]-this.adaptation[i]);
    const turn=this.turn[i]+=.43*(side*a[0]-this.turn[i]);
    const bond=this.bond[i]+=.39*(a[1]-this.bond[i]);
    this.pace[i]+=.46*(1+.94*a[2]-this.pace[i]);
    this.brace[i]+=.47*(a[3]-this.brace[i]);
    // Freedom for bends and lateral movement disappears at a blind
    // corner or during a close lunge. Keep a genuine route out of a jam.
    const weight=(.17+.83*free)*(.12+.88*room)*local;
    const theta=turn*1.95*weight,c=Math.cos(theta),t=Math.sin(theta);
    const pull=weight*bond*(1.18-.34*pressure);
    this.dx=c*ux-t*uy+pull*(.78*s.cohereX[i]+.68*this.vx[i]);
    this.dy=t*ux+c*uy+pull*(.78*s.cohereY[i]+.68*this.vy[i]);
  }
  effort(i:number,pace:number){
    const v=this.pace[i]-1;
    return v<0?pace*(1+v):Math.min(Math.max(1.96,pace),pace+v*(1.51-.41*pace));
  }
}
