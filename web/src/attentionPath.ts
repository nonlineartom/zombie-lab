// Offline scoring only. No path sampling or movement takes place here.
// Coordinates are in metres in the same plane as CrowdFlow.
import type { CrowdFlow } from './crowdFlow.ts';

export type Trail = {x:number;y:number;endX:number;endY:number;radius:number;level:number};
export type Reference = {x:number;y:number};
export const pathFeatures = [
  'seen','confidence','range','facing','velocity','speed','density','pressure','runner',
  'urgency','obsessive','impulsive','social','suspicious','instigator','radius','level',
  'initialLevel','initialRange','initialBearing','middleLevel','middleRange','middleBearing',
  'finalLevel','finalRange','finalBearing',
] as const;
export const fields=pathFeatures.length;
const unit=(x:number)=>Math.min(1,Math.max(0,x));

export function clearTrail(flow:CrowdFlow,p:Trail){
  if(!flow.swarm||![p.x,p.y,p.endX,p.endY,p.radius,p.level].every(Number.isFinite)||
     !(p.radius>0&&p.level>0&&p.level<=1)||
     Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.endX),Math.abs(p.endY))>flow.half-1.5)
    return false;
  return flow.swarm.flock.clear(p.x,p.y,p.endX-p.x,p.endY-p.y);
}

// The candidate is evaluated against the pre-event state. Project samples
// on radial directions around the reference to share weights across angles.
export function encodePath(flow:CrowdFlow,ref:Reference,p:Trail,
                           visit:(i:number,v:Float32Array)=>void){
  if(!flow.swarm||!flow.attention)throw Error('Attach district attention first');
  const f=flow.swarm.flock,a=flow.attention,v=new Float32Array(fields);
  const sx=p.endX-p.x,sy=p.endY-p.y,s2=sx*sx+sy*sy;
  const bound=(p.radius+7)**2;
  for(let i=0;i<flow.count;i++){
    const x=flow.x[i],y=flow.y[i],dx=x-p.x,dy=y-p.y;
    const closest=s2?unit((dx*sx+dy*sy)/s2):0;
    if((dx-sx*closest)**2+(dy-sy*closest)**2>bound)continue;
    const rx=x-ref.x,ry=y-ref.y,r=Math.max(.01,Math.hypot(rx,ry));
    const u=rx/r,w=ry/r;
    v[0]=f.seen[i];v[1]=f.confidence[i];v[2]=unit(r/48);
    v[3]=Math.cos(flow.yaw[i])*u+Math.sin(flow.yaw[i])*w;
    v[4]=(flow.vx[i]*u+flow.vy[i]*w)/2;v[5]=unit(flow.speed[i]/2);
    v[6]=f.density[i];v[7]=f.pressure[i];v[8]=flow.waves?.runner[i]??0;
    v[9]=a.urgency[i];
    for(let j=0;j<5;j++)v[10+j]=+(a.profile[i]===j);
    v[15]=p.radius/32;v[16]=p.level;
    for(let j=0;j<3;j++){
      const a=j*.5*sx-dx,b=j*.5*sy-dy,d=Math.max(.01,Math.hypot(a,b));
      const h=17+j*3;
      v[h]=p.level*unit(1-d/p.radius)*(f.clear(x,y,a,b)?1:.32);
      v[h+1]=unit(d/36);v[h+2]=(a*u+b*w)/d;
    }
    visit(i,v);
  }
}
