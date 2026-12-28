// Group membership affects initial conditions and temperament only. There
// are no release times, formation slots or assigned paths after the reset.
import type { CrowdFlow, Rect } from './crowdFlow.ts';
import { SwarmNet } from './swarmNet.ts';
import { SwarmHearing } from './swarmHearing.ts';
import { packWeights } from './packWeights.ts';
import type { SwarmFlock } from './swarmFlock.ts';

const sat=(v:number)=>Math.max(0,Math.min(1,v));
const tau=Math.PI*2;
function stream(seed:number){
  let s=(seed^0xa31f8427)>>>0;
  return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
}

interface Patch {x:number;y:number;c:number;s:number;w:number;d:number;urge:number;bend:number}
function patches(n:number,rand:()=>number,half:number){
  const groups:Patch[]=[],extent=Math.min(half-1.4,14+.74*Math.sqrt(n));

  const size=Math.min(1,.35+Math.sqrt(n)*.0084);
  const anchors=Math.max(4,Math.round(Math.sqrt(n)*.84));
  for(let j=0;j<anchors;j++){
    let x=0,y=0;
    for(let trial=0;trial<250;trial++){
      x=(rand()*2-1)*(extent-2);y=(rand()*2-1)*(extent-2);
      const pitch=half*(.195-Math.min(.08,trial*.00044));
      if(x*x+y*y>12*12&&groups.every(p=>(p.x-x)**2+(p.y-y)**2>pitch*pitch))break;
    }
    const angle=tau*rand(),urge=rand(),s=Math.sin(angle),c=Math.cos(angle);
    const length=4.1+4.3*rand();
    groups.push({x,y,c,s,w:size*length,d:size*(2.6+2.1*rand()),bend:(rand()-.5)*.72,urge});
  }
  // Small independent posses can occupy the breaks between major groups.
  const small=Math.max(2,Math.round(Math.sqrt(n)*.43));
  for(let i=0;i<small;i++){
    const a=tau*rand();
    groups.push({x:(2*rand()-1)*extent,y:(2*rand()-1)*extent,c:Math.cos(a),s:Math.sin(a),
      w:1.4+rand()*3,d:1+rand()*1.65,bend:rand()-.5,urge:rand()});
  }
  return {groups,large:groups.length-small,extent};
}

export class SwarmWaves {
  readonly run:Float32Array;
  private readonly urge:Float32Array;
  readonly hearing=new SwarmHearing();
  readonly net=new SwarmNet(packWeights);
  readonly drive:Float32Array;
  readonly sound:Float32Array;
  bond=0;
  alignment=0;
  readonly runner:Float32Array;
  readonly energy:Float32Array;
  readonly alert:Float32Array;
  readonly pace:Float32Array;
  readonly lone:Uint8Array;
  readonly patch:Uint16Array;
  readonly chase:Uint8Array;
  constructor(n:number){
    const array=()=>new Float32Array(n);
    this.patch=new Uint16Array(n);
    this.urge=array();this.run=array();this.drive=array();this.runner=array();this.energy=array();
    this.alert=array();this.pace=array();this.sound=array();this.lone=new Uint8Array(n);this.chase=new Uint8Array(n);
  }
  reset(f:CrowdFlow,blocks:readonly Rect[],seed:number){
    this.hearing.reset();
    const {x,y,count,radius,rig}=f,rand=stream(seed),extra=stream(seed^0x158db4a1);
    const {groups,large,extent}=patches(count,rand,f.half);
    const index=Array.from({length:count},(_,i)=>i);
    const order=index.map(i=>radius[i]+.24*rand());
    // Give large bodies room, keep the regular rig ordering in every buffer.
    index.sort((a,b)=>order[b]-order[a]);
    const heads=new Int32Array(102*102).fill(-1),next=new Int32Array(count);
    const cell=(a:number,b:number)=>51+Math.floor(a/1.53)+102*(51+Math.floor(b/1.53));
    const offsets=[0,-1,1,-102,102,-101,101,-103,103];
    for(const i of index){
      const r=radius[i],canRun=rig[i]===5||rig[i]===1;
      const lone=this.lone[i]=+(rand()<(canRun?.076:.009));
      const small=!lone&&rand()<.065;
      const pick=()=>small?large+Math.floor(rand()*(groups.length-large)):Math.floor(rand()*large);
      let key=pick();
      // Blocks and bodies have the same clearance rules at every attempt.
      // Widen the patch if a neighbourhood is too full.
      place:for(let trial=0;;trial++){
        if(trial>2300)throw Error('Could not place the crowd');
        if(trial&&trial%20===0)key=pick();
        const p=groups[key];
        let a:number,b:number;
        if(lone||trial>420){
          a=(2*rand()-1)*extent;b=(2*rand()-1)*extent;
          if(trial>700){a=(2*rand()-1)*(f.half-1);b=(2*rand()-1)*(f.half-1)}
        }else{
          const angle=tau*rand(),d=Math.sqrt(rand())*(.75+trial*.0048);
          const u=p.w*d*Math.cos(angle),v=p.d*d*Math.sin(angle)+p.bend*u*u/p.w;
          a=p.x+p.c*u-p.s*v;b=p.y+p.s*u+p.c*v;
        }
        if(a*a+b*b<Math.max(7.5,7.07+r)**2||Math.abs(a)>f.half-1||Math.abs(b)>f.half-1)continue;
        for(const wall of blocks)if(Math.abs(a-wall.x)<wall.w/2+r+.10&&Math.abs(b-wall.y)<wall.d/2+r+.10)continue place;
        const h=cell(a,b);
        for(const k of offsets)for(let j=heads[h+k];j>=0;j=next[j]){
          if((a-x[j])**2+(b-y[j])**2<(r+radius[j]+.046)**2)continue place;
        }
        x[i]=a;y[i]=b;next[i]=heads[h];heads[h]=i;
        this.patch[i]=key;
        this.drive[i]=sat((lone?rand():p.urge)+(rand()-.5)*.115);
        break;
      }
      // An independent stream keeps position draws invariant as running aptitude changes.
      this.runner[i]=canRun&&rand()<(lone?.72:.116)?.77+rand()*.23:0;
      if(canRun&&!this.runner[i]&&extra()<.53)this.runner[i]=.77+extra()*.23;
      this.adopt(i);
    }
  }
  adopt(i:number){
    this.energy[i]=1;this.sound[i]=this.urge[i]=this.run[i]=this.alert[i]=0;
    this.chase[i]=0;this.pace[i]=.23+.38*this.drive[i];
  }

  // Sample at the network's own decision rate. A group can accelerate
  // together when news or momentum reaches it. Stale news and a crush
  // suppress the response. No time in the episode reaches this calculation.
  sense(i:number,f:SwarmFlock,motion:Float32Array,range:number){
    const forward=motion[8];
    const drive=this.drive[i],news=f.confidence[i],sight=!!f.seen[i];
    const local=sat(forward),pressure=f.pressure[i];
    const b=this.net.obs;
    // Anchor to the same local frame as the steering model. The last
    // seven inputs are the listener's own readings and short-term state.
    for(let j=0;j<=10;j++)b[j]=motion[j];
    b[11]=this.alert[i]*2-1;b[12]=drive*2-1;b[13]=this.pace[i]-1;
    b[14]=this.runner[i]*2-1;b[15]=this.energy[i]*2-1;
    b[16]=this.sound[i]*2-1;b[17]=motion[14];
    const action=this.net.run();

    const free=sat(1-pressure*1.12);
    const clue=Math.max(news,.84*this.sound[i]);
    const direct=sight?sat((12-range)/7):0;
    const nearby=sight&&range<3.7;

    // An unimpeded runner can react to a loud nearby pack. Companions
    // need more evidence before breaking out of a slow search.
    const predator=this.runner[i]>.05;
    const hunt=predator&&(sight||(this.sound[i]>.68-.40*action[4]&&free>.72-.22*action[4]&&f.density[i]<.29+.22*action[4]));
    const excitement=sat(clue*(.82+.05*drive+.025*action[0])+.16*local+.07*direct);
    const response=hunt?.48:(.008+.003*drive+.021*local*local)*(1+.24*action[0]*local*local);
    const a=this.alert[i]+=(excitement-this.alert[i])*(excitement>this.alert[i]?response:.027);
    if(nearby||hunt||a>.564+.039*drive)this.chase[i]=1;
    else if(a<.24-.08*drive)this.chase[i]=0;
    const chase=this.chase[i];
    const room=sat((range-3.2)*.25)*free;
    this.bond=(.33+.36*action[2])*room;
    this.alignment=(.31+.31*action[3])*room;
    const fast=1.76-.38*drive+.12*local+.25*action[1];
    const slow=.019+.02*drive+.02*local+(.3+.38*drive)*sat(1-2.1*news)+.22*this.sound[i];
    const target=nearby?1:chase?fast:slow;
    this.pace[i]+=(target-this.pace[i])*(chase?.55:.33);
    if(!this.runner[i])return;
    const energy=this.energy[i];
    const wish=chase&&clue>.3?sat((a-.18+.36*action[4])*3.1)*sat((range-4.6)/3.1)*free*sat((energy-.08)*3.8):0;
    this.urge[i]+=(wish-this.urge[i])*(wish>this.urge[i]?.42:.62);
    this.energy[i]=sat(energy+.2*(.068-.187*this.run[i]));
  }
  // Blend toward the clear path only in a straight, unoccupied stride.
  // A turn, blocked boot or loaded step gives control back to normal gait.
  stride(i:number,dt:number,f:CrowdFlow,ux:number,uy:number,pace:number,clear:boolean){
    const len=Math.sqrt(ux*ux+uy*uy);
    if(!clear||f.stepLoad[i]>0||f.stepNear[i]>=0||f.stepOver[i]>=0||f.mobility[i]<.95||len<.35){
      this.run[i]*=Math.max(0,1-10*dt);return;
    }
    const heading=Math.atan2(uy,ux);
    let change=heading-f.yaw[i];
    if(change>Math.PI)change-=tau;if(change< -Math.PI)change+=tau;
    const intent=this.urge[i]*sat(1.74-2.1*Math.abs(change))*sat(pace*1.62-.18);
    const blend=this.run[i]+=(intent-this.run[i])*(1-Math.exp(-dt*7));
    if(blend<.005)return;
    const speed=(f.rig[i]===5?2.07:1.71)*this.runner[i];
    f.yaw[i]+=change*blend*(1-Math.exp(-6*dt));
    if(f.yaw[i]>Math.PI)f.yaw[i]-=tau;if(f.yaw[i]<-Math.PI)f.yaw[i]+=tau;
    const amount=blend*(1-Math.exp(-9*dt));
    f.vx[i]+=(speed*ux/len-f.vx[i])*amount;f.vy[i]+=(speed*uy/len-f.vy[i])*amount;
  }
}
