import {yardBearing,yawCos,yawSin} from './spawnTrig.ts';

// Teams seen by the small-pack trainer. The third team was held out
// from training. Draw the formation independently of the physics RNG.
export const ambushTeams=[
  ['office_worker','nurse','lanky_stalker','builder'],
  ['farmer','hoodie_teen','hoodie_premium','one_arm'],
  ['mutant_arm','bloated_giant','nurse','office_worker'],
] as const;
export function ambushTeam(q:URLSearchParams){
  if(q.has('crowd')||q.get('cast')!=='ambush')return;
  const team=q.get('team');
  return team==='1'||team==='2'?Number(team):0;
}
export function ambushCast<T extends {id:string}>(pool:T[],team:number){
  const ids=ambushTeams[team];
  if(!ids)throw Error('Unknown ambush team');
  return ids.map(id=>{
    const body=pool.find(c=>c.id===id);
    if(!body)throw Error('Missing ambush body '+id);
    return body;
  });
}

type Spawn={x:number;y:number;yaw:number};
export function ambushLayout(rng:()=>number,clear:(px:number,py:number,spawns:Spawn[])=>boolean){
  const px=-4.83+.41*rng(),py=-.24+.6*rng(),side=rng()<.5?-1:1;
  // Reject overlapping starts before the clock runs. Randomise the
  // centre and the wings so role, anatomy and starting slot can differ.
  for(let attempt=0;attempt<=64;attempt++){
    const spread=.76+rng()*.43,phase=(rng()-.5)*.25;
    const spawns=[-1.2,-.4,.4,1.2].map((v,j)=>{
      const a=v*spread+phase+(rng()-.5)*.2;
      const r=2.55+rng()*1.1+((j&1)&&spread<.93?.55:0);
      const x=px-r*yawCos(a),y=Math.max(-3.13,py+r*yawSin(a));
      return {x,y,yaw:yardBearing(py-y,px-x)+(rng()-.5)*.45};
    });
    if(spawns.some((s,j)=>spawns.slice(0,j).some(q=>Math.hypot(s.x-q.x,s.y-q.y)<1.38)))continue;
    for(let i=3;i>0;i--){
      const j=Math.floor((i+1)*rng());
      [spawns[i],spawns[j]]=[spawns[j],spawns[i]];
    }
    if(clear(px,py,spawns))return {draws:attempt+1,side};
  }
  throw Error('Unable to separate four ambush bodies');
}
