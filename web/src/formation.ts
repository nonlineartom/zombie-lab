import {draw,roleSeed} from './persona.ts';
import type {Actor,Motion} from './hordeWorld.ts';
import type {Sim} from './sim.ts';
import type {Traits} from './traits.ts';

// Each row gives the role at each body. Always use all four exactly once.
function arrangements(a:number[]):number[][]{
  if(!a.length)return [[]];
  return a.flatMap(j=>arrangements(a.filter(k=>k!==j)).map(t=>[j,...t]));
}
export const deals=arrangements([0,1,2,3]);
export const buildInputs=20,formationInputs=28;
const clip=(x:number)=>Math.min(1,Math.max(-1,x));

// A spawn-time observation for the ambush director. No player commands,
// future path, guard, outcome, character ID or previous playthrough.
export function formation(actors:readonly Actor[],sims:readonly Sim[],traits:readonly Traits[],
  rush:Uint8Array|undefined,p:Motion,seed:number,shuffle=0){
  if(actors.length!==4||sims.length!==4||traits.length!==4)throw Error('Expected a four-body ambush');
  const x=new Float32Array(4*formationInputs),key=roleSeed(seed,shuffle);
  let cx=0,cy=0;
  for(const a of actors){cx+=p.x-a.x;cy+=p.y-a.y}
  const d=Math.max(.001,Math.hypot(cx,cy));cx/=d;cy/=d;
  for(let i=0;i<4;i++){
    const a=actors[i],s=sims[i],t=traits[i],r=s.pelvisR();
    const dx=p.x-a.x,dy=p.y-a.y,l=Math.max(.001,Math.hypot(dx,dy)),u=dx/l,v=dy/l;
    let left=0,right=0;
    for(const b of actors){
      if(a===b)continue;
      const ox=b.x-a.x,oy=b.y-a.y;
      const closeness=Math.max(0,1-Math.hypot(ox,oy)/4);
      if(oy*u-ox*v>0)left=Math.max(left,closeness);
      else right=Math.max(right,closeness);
    }
    const k=i*formationInputs;
    x[k]=clip(Math.log(s.totalMass/70));x[k+1]=clip((s.standingHead-1.55)*2);
    x[k+2]=clip(3*(s.standingPelvis-.9));x[k+3]=+s.hasLimb[0];x[k+4]=+s.hasLimb[1];
    for(let j=0;j<8;j++)x[k+5+j]=clip(2*s.ctx[j]-1);
    x[k+13]=clip(t.ranges.speed![1]-1);x[k+14]=clip(2*(t.values.speed-.8));
    x[k+15]=clip(2*t.values.lurch-1);x[k+16]=rush?.[i]??0;
    x[k+17]=2*draw(key,i,5)-1;x[k+18]=2*draw(key,i,6)-1;x[k+19]=2*draw(key,i,7)-1;
    x[k+20]=clip(l-3.2);x[k+21]=u*cx+v*cy;x[k+22]=v*cx-u*cy;
    x[k+23]=clip(2.2*(r[0]*v-r[3]*u));x[k+24]=left;x[k+25]=right;
    x[k+26]=draw(key,i,4)<.5?-1:1;
    x[k+27]=clip(l-actors.reduce((z,b)=>z+Math.hypot(p.x-b.x,p.y-b.y),0)/4);
  }
  return x;
}
