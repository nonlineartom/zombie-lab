// Freeze the actual positions reported at seed 90, without depending on
// subsequent changes to the pilot's route. Try all four wall orientations.
// From web/: node tests/travel-wall.mjs
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {district} from '../src/district.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {CrowdFlow as OldFlow} from '../../evidence/crush/oldFlow.ts';
const fixtures=[
  [20.44,8.896008222447191,-6.715647321239273,9.430000305175781,-6.75543212890625],
  [20.48,8.89594469367715,-6.752603711090061,9.430000305175781,-6.733902454376221],
  [20.50,8.894564227322407,-6.770024659693698,9.430000305175781,-6.715183258056641]
];
const records=[];
const rig=4525%11;
for (const Flow of [OldFlow,CrowdFlow]){
for(const [t,px,py,x,y] of fixtures)for(let turns=0;turns<4;turns++)for(const learned of [false,true]){
  function rotate(x,y){
    for(let k=0;k<turns;k++)[x,y]=[-y,x];
    return {x,y};
  }
  const walls=district.map(b=>({...rotate(b.x,b.y),w:turns%2?b.d:b.w,d:turns%2?b.w:b.d}));
  const r=new Flow(11,90).radius[rig];
  // This crawler's swept body now reserves more wall clearance. Keep
  // the measured *gaps* on both sides of the actor for the new footprint.
  const extra=r-.32;
  const f=new Flow(1,90,walls,learned),p=rotate(px-2*extra,py),d=rotate(x-extra,y);
  f.rig[0]=rig;f.radius[0]=r;
  f.adopt(0,d.x,d.y,0,0,Math.atan2(p.y-d.y,p.x-d.x),0);
  let minWall=Infinity,minPlayer=Infinity,maxStep=0,firstGap,marginTick=0;
  for(let tick=1;tick<=12;tick++){
    const a=f.x[0],b=f.y[0];
    f.step(1/30,p.x,p.y,[{x:0,y:0,radius:.4}]);
    const step=Math.hypot(f.x[0]-a,f.y[0]-b),range=Math.hypot(f.x[0]-p.x,f.y[0]-p.y);
    if(tick===1)firstGap=range-r-.22;
    if(!marginTick&&range>=1.04-1e-6)marginTick=tick;
    minPlayer=Math.min(minPlayer,range-r-.22);maxStep=Math.max(maxStep,step);
    for(const w of walls)minWall=Math.min(minWall,Math.max(Math.abs(f.x[0]-w.x)-w.w*.5-r,Math.abs(f.y[0]-w.y)-w.d*.5-r));
  }
  assert.ok(minWall>=-1e-6);
  if(learned||Flow===CrowdFlow){
    assert.ok(minPlayer>=-1e-6);
    assert.ok(maxStep<.11001);
    if(learned)assert.ok(marginTick>0);
  }else assert.ok(firstGap<-.001);
  records.push({legacy:Flow===OldFlow,t,turns,learned,firstGap,minWall,minPlayer,maxStep,marginTick});
}
}
await writeFile(new URL('../../evidence/travel/wall.json',import.meta.url),JSON.stringify(records,null,2)+'\n');
console.log(records.length/2+' paired wall tests passed');
