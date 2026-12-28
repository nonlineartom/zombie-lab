// A fifth policy acts as the gate between four trained policies. Evaluate
// a transmission only after a new behaviour has lasted, and look for
// changes in actual gait as well as the coefficients inside the model.
import {school} from './wild-arena.mjs';
const unit=x=>Math.max(0,Math.min(1,x));
export function outbreak(c,w,observer,setup){
  const n=c.count;
  const ints=()=>new Int32Array(n).fill(-100);
  const change=ints(),parent=ints(),from=ints(),history=ints();
  const before=new Float32Array(n),prev=before.slice(),contact=before.slice();
  const strain=new Uint8Array(n),resident=strain.slice(),seen=new Uint8Array(16);
  let spreads=0,chains=0,bounces=0,survival=0,motion=0,exchange=0,mixed=0,entropy=0,exposed=0;
  let samples=0,passes=0,departures=0;
  const cases=new Uint32Array(4);
  const sample=data=>{
    const {f,frame}=data,p=f.wild,g=p.fever;
    if(frame===1){strain.set(p.type);resident.set(strain);before.set(f.speed);return}
    history.set(change);cases.fill(0);
    for(let i=0;i<n;i++){
      if(f.knockdown[i]>=0||f.rig[i]===4)continue;
      const k=g.dominant[i],old=strain[i],j=p.anchor[i];
      cases[k]++;samples++;exposed+=+(g.exposure[i]>.15);
      const weight=g.weights[i*4+k],diversity=1-weight;
      mixed+=unit(diversity*3.1);
      // A proxy placed beside a louder one is insufficient. Credit a
      // genuine change in a walking neighbour, not a flickering tie.
      if(k!==old&&weight>.49&&g.exposure[i]>.04){
        if(frame-change[i]<4)bounces++;
        parent[i]=j;from[i]=old;resident[i]=k;change[i]=frame;
        prev[i]=before[i];strain[i]=k;
      }
      if(frame-change[i]===3&&k===resident[i]&&weight>.46){
        const u=parent[i];
        if(u>=0&&u!==i&&g.weights[4*u+k]>.24&&f.knockdown[u]<0){
          const moving=unit((f.speed[i]+f.speed[u])*.95);
          const response=unit(Math.abs(f.speed[i]-prev[i])*2.65);
          spreads+=moving;motion+=moving*response;
          if(history[u]<change[i]&&change[i]-history[u]<=9)chains+=moving;
          seen[4*from[i]+k]=1;
          survival+=unit((weight-.46)*3.2);
        }
      }
      const touching=g.exposure[i]>.48;
      if(contact[i]&&!touching){
        departures++;
        exchange+=unit((f.speed[i]-.22)*2.8)*unit((1-weight)*4);
      }
      before[i]=f.speed[i];contact[i]=+touching;
    }
    const size=cases.reduce((s,k)=>s+k,0);
    for(const q of cases)if(q>0)entropy-=q/size*Math.log(q/size);
    passes++;
    observer?.(data);
  };
  const base=school(c,w,sample,setup);
  const rows=Math.max(1,samples),events=seen.reduce((a,b)=>a+b,0)/12;
  const stats={spreads:spreads/rows,chains:chains/rows,bounces:bounces/rows,survival:survival/rows,
    motion:motion/rows,exchange:exchange/rows,mixed:mixed/rows,entropy:entropy/(Math.log(4)*passes),events,
    departures:departures/rows,exposed:exposed/rows};
  const grade=1.35*base.novel+2.5*base.travel+3.4*base.arrival-.45*base.stalled-47*base.hard-9*base.fallen+
    44*base.hit+53*base.relief+2.7*base.coast+3.1*base.knots+4.8*base.pulse+
    64*stats.spreads+41*stats.motion+72*stats.chains-118*stats.bounces+
    22*stats.exchange+stats.events+2.3*stats.entropy+2.1*Math.min(.46,stats.mixed);
  return {...base,...stats,grade};
}
