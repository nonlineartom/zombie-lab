import {ApproachSensors,visible} from './approach.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';
import type {PhysicalHunt} from './huntPhysical.ts';
import type {Rect} from './crowdFlow.ts';

// Every invitation lasts ten observations. Declining leaves the ordinary
// pursuit untouched. Joining still obeys the gate and its per-step cap.
export const windowSteps=10;
export const pulseChoices=[[0,0],[1,.56],[1,1]] as const;
export const windowInputs=58;
export type DecideRush=(i:number,id:string,x:Float32Array)=>number;

const clip=(x:number)=>Math.max(-1,Math.min(1,x));
export class RushWindow{
  private readonly view:ApproachSensors;
  private readonly blocks:readonly Rect[];
  private readonly decide:DecideRush;
  private readonly x=new Float32Array(windowInputs);
  readonly choices:Uint8Array;
  readonly remaining:Uint8Array;
  private warm=5;
  constructor(n:number,blocks:readonly Rect[],w:number,h:number,decide:DecideRush){
    this.blocks=blocks;this.decide=decide;
    this.view=new ApproachSensors(blocks,w,h);
    this.choices=new Uint8Array(n);this.remaining=new Uint8Array(n);
  }
  reset(){this.choices.fill(0);this.remaining.fill(0);this.warm=5}
  clear(i:number){this.choices[i]=this.remaining[i]=0}
  apply(m:PhysicalHunt,actors:Actor[],sims:Sim[],traits:Traits[],p:Motion,scale:Float32Array){
    // Give every rig its first second to settle before changing pace.
    if(this.warm>0){this.warm--;scale.fill(0);return}
    const {choices,remaining,view,x}=this,pulse=m.pulse!;
    for(let i=0;i<actors.length;i++){
      const a=actors[i],s=sims[i],t=traits[i];
      const can=a.up&&!a.crawler&&!a.touching&&s.out===0&&m.flock.seen[i]&&
        Math.hypot(p.x-a.x,p.y-a.y)>1.95;
      if(!can){
        // Never resume a half-finished rush after losing sight, contact or
        // a fall. No new decision until the previous window has expired.
        scale[i]=choices[i]=0;
        if(remaining[i])remaining[i]--;
        continue;
      }
      if(!remaining[i]){
        const u=view.read(i,actors,s,t,p,m);
        x.set(u.subarray(0,32));
        x[32]=m.risk[i];x[33]=m.traffic?.throttle[i]??1;
        x[34]=m.traffic?.danger[i]??0;x[35]=m.stride?.drive[i]??0;
        x[36]=clip(m.flock.density[i]*5);x[37]=m.heard[i];
        x[38]=clip(Math.log(s.totalMass/70));x[39]=clip(1.55*(s.standingHead-1.65));
        x[40]=+a.supported;x[41]=t.ranges.speed![1];x[42]=clip(s.groundZ*3);
        x[43]=choices[i]/2;
        for(let j=0;j<4;j++)x[44+j]=+(m.roles[i]===j);
        x[48]=pulse.sin[i];x[49]=pulse.cos[i];x[50]=pulse.pace[i]-1;x[51]=scale[i];
        // No peer phases. Independent timing has the same visual inputs.
        let peers=0,near=3;
        x.fill(0,52);
        for(let j=0;j<actors.length;j++){
          const b=actors[j];
          if(j===i||!b.up||b.crawler||!visible(a,b,this.blocks))continue;
          peers++;
          const dx=b.x-a.x,dy=b.y-a.y,r=Math.hypot(dx,dy);
          if(r>=near)continue;
          near=r;
          x[52]=1-r/3;
          x[53]=clip((dx*view.ux+dy*view.uy)/3);
          x[54]=clip((dy*view.ux-dx*view.uy)/3);
          x[55]=clip((b.vx*view.ux+b.vy*view.uy)*.7);
          x[56]=clip((b.vy*view.ux-b.vx*view.uy)*.7);
        }
        x[57]=Math.min(1,peers*.25);
        const action=this.decide(i,a.id,x);
        if(!Number.isInteger(action)||!pulseChoices[action])throw Error('Invalid rush choice');
        choices[i]=action;
        remaining[i]=windowSteps;
      }
      remaining[i]--;
      const strengths=pulseChoices[choices[i]];
      scale[i]*=strengths[scale[i]<0?1:0];
    }
  }
}
