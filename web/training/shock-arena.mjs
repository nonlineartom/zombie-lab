import {ShoveSensor} from '../src/shoveChain.ts';
import {school} from './wild-arena.mjs';

const unit=x=>Math.max(0,Math.min(1,x));
// Track actual pressure through a second and third walking body. Count
// only pre-projection closing velocities. A correction in the iterative
// solver or motion of an already falling body cannot advance a chain.
export function shoveMeter(n,record){
  const array=()=>new Float32Array(n);
  const time=array().fill(-100),u=array(),v=array(),x=array(),y=array(),power=array();
  let sensor;
  let t=0,encounters=0,wave=0,shoves=0,saved=0,released=0,links=0,cascades=0,energy=0,idle=0;
  let neighbours=0,samples=0,peak=0;
  const attach=(p,f)=>{
    sensor=new ShoveSensor(f,(i,j,now,chain,q,nx,ny,dot)=>{
      encounters++;shoves+=q;
      if(chain>=2){links++;wave+=q*dot;if(chain>=3)cascades++}
      peak=Math.max(peak,chain);
      if(record)record({i,j,t:now,chain,force:q,x:f.x[i],y:f.y[i]});
      time[i]=now;u[i]=nx;v[i]=ny;x[i]=f.x[i];y[i]=f.y[i];power[i]=q;
    });
    sensor.time=t;f.contacts.pair=sensor.pair;
  };
  attach.clock=now=>{t=now;if(sensor)sensor.time=now};
  const observe=({f})=>{
    for(let i=0;i<n;i++){
      if(f.knockdown[i]>=0)continue;
      const b=Math.max(0,f.wild.brace[i]);
      samples++;energy+=b*b;
      if(f.density[i]<.06){idle+=b*b}else neighbours++;
      if(power[i]&&t-time[i]>.4){
        const moved=(f.x[i]-x[i])*u[i]+(f.y[i]-y[i])*v[i];
        const carried=unit(moved*4.6)*power[i];
        saved+=carried;
        if(f.density[i]<.5&&f.speed[i]>.34)released+=carried;
        power[i]=0;
      }
    }
  };
  const result=()=>{
    const q=1/Math.max(1,samples);
    return {encounters,links,cascades,peak,shove:q*shoves,chain:q*wave,triple:q*cascades,
      saved:q*saved,released:q*released,energy:q*energy,idle:q*idle,crowded:q*neighbours};
  };
  return {attach,observe,result};
}

export function surge(c,w,record,setup){
  const {attach,observe,result}=shoveMeter(c.count,record);
  const prepare=(p,f)=>{attach(p,f);setup?.(p,f)};prepare.clock=attach.clock;
  const a=school(c,w,observe,prepare),m=result();
  const grade=1.5*a.novel+2.4*a.travel+3.7*a.arrival-1.4*a.stalled-90*a.hard-16*Math.max(0,a.fallen-.032)+
    96*m.shove+3900*m.chain+1920*m.triple+248*m.saved+156*m.released+
    35*a.hit+42*a.relief+2*a.fast-4.4*m.idle;
  return {...a,...m,grade};
}
