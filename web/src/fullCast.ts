import {yardBearing} from './spawnTrig.ts';
import {groundZ,HX,HY,obstacles} from './arena.ts';

// The second cast trained with local ground-height probes. The probes
// sample the same ground, containers, boxes and boundaries as the solver.
export function yardSurface(x:number,y:number){
  if(Math.abs(x)>HX||Math.abs(y)>HY)return 2.8;
  for(const o of obstacles)if(Math.abs(x-o.x)<=.5*o.w&&Math.abs(y-o.y)<=.5*o.d)return o.h;
  return groundZ(x,y);
}

const size:Record<string,number>={
  legless:1.25,half_crawler:1.28,one_leg:1.2,bloated_giant:.9,knuckle_brute:.87,
  ball:.9,stilt_legs:.8,scythe_arm:.83,mutant_arm:.79,lanky_stalker:.77,
};
const lanes=[[-5,0],[6,1],[.2,4.6],[-.4,-5.4]];

// Two dense groups and two smaller flanking groups. Place the widest
// footprints first. Never move a joint to rescue a failed placement.
export function fullStarts(ids:string[],rand:()=>number,scatter:boolean){
  const player=scatter?{x:(rand()-.5)*2-.95,y:(rand()-.5)*2}:{x:-.95,y:(rand()-.5)*.27};
  const taken=[{...player,r:1.7}];
  const slots=ids.map(()=>({x:0,y:0,yaw:0}));
  const order=ids.map((id,i)=>({i,r:size[id]??.65})).sort((a,b)=>b.r-a.r);
  for(const {i,r} of order){
    const [a,b]=lanes[[0,1,0,1,2,3][i%6]];
    let found=false;
    for(let k=0;k<1000;k++){
      const any=scatter||k>=90;
      const x=any?(rand()*2-1)*(HX-r):a+(rand()-.5)*6.7;
      const y=any?(rand()*2-1)*(HY-r):b+(rand()-.5)*7.2;
      if(Math.abs(x)>HX-r||Math.abs(y)>HY-r||groundZ(x,y)>0)continue;
      if(obstacles.some(o=>Math.abs(x-o.x)<o.w*.5+r&&Math.abs(y-o.y)<o.d*.5+r))continue;
      if(taken.some(o=>(x-o.x)**2+(y-o.y)**2<(r+o.r)**2))continue;
      taken.push({x,y,r});slots[i]={x,y,yaw:yardBearing(player.y-y,player.x-x)+(rand()-.5)*.88};
      found=true;break;
    }
    if(!found)throw Error('No free footprint for '+ids[i]);
  }
  return {player,slots};
}
