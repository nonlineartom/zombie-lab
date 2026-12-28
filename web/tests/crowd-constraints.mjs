// Independent spatial audit after every simulation tick. The checker uses
// 2 m bins instead of the solver's 1.5 m bins and is outside timings.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const previous=process.argv.includes('previous');
const prior=process.argv.includes('prior');
const {CrowdFlow}=await import(previous?'../../evidence/crush/oldFlow.ts':prior?'../../evidence/crush/prior-support/crowdFlow.ts':'../src/crowdFlow.ts');
import {district} from '../src/district.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {canStep} from '../src/crowdContacts.ts';
const read=name=>readFileSync(new URL('../../evidence/travel/actors-holdout.'+name,import.meta.url));
const meta=JSON.parse(read('json')),raw=read('f32');
const track=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
const ticks=Number(process.argv[3]??600),dt=1/meta.hz;
const seed=Number(process.env.CROWD_SEED??meta.seeds[0]),offset=meta.seeds.indexOf(seed)*meta.ticks;
assert.ok(offset>=0,'Unknown holdout seed');
const offsets=[0,1,-1,52,-52,53,-53,51,-51];
for(const count of (process.argv[2]??'1000,6000').split(',').map(Number)){
  const near=meta.radii.map(radius=>({x:0,y:0,radius}));
  const n=count-near.length,flow=new CrowdFlow(n,seed,district,true,true);
  const falls=previous||process.argv.includes('bare')?null:new Knockdowns(flow);
  const bins=new Int32Array(52*52),next=new Int32Array(n);
  const {x,y,radius}=flow,prevX=x.slice(),prevY=y.slice(),times=[];
  const rest=flow.restRadius??radius;
  let layerPairs=0,layerDepth=0,loaded=0,stacks=0,highest=0;
  let edgePairs=0,edgeDepth=0,edgeLift=0;
  let restHits=0,restPair=0,restOwners=0,restOwner=0,restPlayers=0,restPlayer=0;
  let compressed=0,largestCut=0,minWalking=Infinity,minFalling=Infinity;
  const low=new Uint8Array(n);
  // Inspect reset before even one correction pass. Count every pair
  // close enough to violate the margin, independently of the 1.5 m grid.
  const initial={pair:Infinity,wall:Infinity,player:Infinity,owner:Infinity};
  bins.fill(-1);
  for(let i=0;i<n;i++){
    const a=x[i],b=y[i],r=radius[i],j=offset*meta.dim;
    initial.wall=Math.min(initial.wall,50-r-Math.abs(a),50-r-Math.abs(b));
    for(const w of district)initial.wall=Math.min(initial.wall,
      Math.max(Math.abs(a-w.x)-w.w*.5-r,Math.abs(b-w.y)-w.d*.5-r));
    initial.player=Math.min(initial.player,Math.hypot(a-track[j],b-track[j+1])-r-.22);
    for(let k=0;k<near.length;k++)initial.owner=Math.min(initial.owner,
      Math.hypot(a-track[j+2+k*2],b-track[j+3+k*2])-r-near[k].radius);
    const cell=Math.floor(a*.5+26)+52*Math.floor(b*.5+26);
    for(let d=0;d<9;d++)for(let t=bins[cell+offsets[d]];t>=0;t=next[t])
      initial.pair=Math.min(initial.pair,Math.hypot(a-x[t],b-y[t])-r-radius[t]);
    next[i]=bins[cell];bins[cell]=i;
  }
  if(!process.argv.includes('probe'))assert.ok(Math.min(...Object.values(initial))>=-1e-6);
  let drift=0,crossings=0,held=0,prone=0,open=0,jumps=0,hardShifts=0;
  const floorX=new Float32Array(n),floorY=new Float32Array(n);
  let pair=0,wall=0,player=0,owner=0,hits=0,hard=0,maxStep=0,contacts=0,fast=0,detail=[],down=0;
  for(let k=0;k<ticks;k++){
    const j=(offset+k%meta.ticks)*meta.dim,px=track[j],py=track[j+1];
    for(let b=0;b<near.length;b++){near[b].x=track[j+2+b*2];near[b].y=track[j+3+b*2]}
    const start=performance.now();
    flow.step(dt,px,py,near);
    if(k>=60)times.push(performance.now()-start);
    down=Math.max(down,falls?.down??0);
    bins.fill(-1);
    for(let i=0;i<n;i++){
      const a=x[i],b=y[i],r=radius[i],move=(a-prevX[i])**2+(b-prevY[i])**2;
      if(move>.11001**2)fast++;
      if(move>.17**2)jumps++;
      if(move>.4**2)hardShifts++;
      if(flow.stepOver?.[i]>=0)crossings++;
      if(flow.supportBase?.[i]>=0){
        const j=flow.supportBase[i];
        assert.ok(flow.floorHeight[j]>0&&flow.supportBase[j]<0&&flow.knockdown[i]>=0);
        stacks++;
        if(flow.z[i]>.02)loaded++;
        highest=Math.max(highest,flow.z[i]);
      }
      if(rest[i]-r>.00001){
        compressed++;largestCut=Math.max(largestCut,rest[i]-r);
        if(flow.knockdown[i]>=0)minFalling=Math.min(minFalling,r);
        else minWalking=Math.min(minWalking,r);
      }
      if(flow.floorHeight?.[i]>0){
        if(low[i])drift=Math.max(drift,(a-floorX[i])**2+(b-floorY[i])**2);
        else{floorX[i]=a;floorY[i]=b}
        low[i]=1;prone++;if(flow.recovering[i]&&flow.occupied[i])held++;
      }else low[i]=0;
      if(move>.17**2&&process.argv.includes('trace'))console.error('jump',JSON.stringify({k,i,a,b,prev:[prevX[i],prevY[i]],r,age:flow.knockdown?.[i],px,py,near:near.filter(c=>Math.hypot(c.x-a,c.y-b)<1.6)}));
      maxStep=Math.max(maxStep,move);prevX[i]=a;prevY[i]=b;
      assert.ok(Number.isFinite(a+b+flow.yaw[i])&&flow.phase[i]>=0&&(flow.phase[i]<1||(previous&&flow.phase[i]===1)));
      if(flow.contacts?.compression[i]>0)contacts++;
      if(!low[i]){
        const d=Math.sqrt((a-px)**2+(b-py)**2);
        player=Math.max(player,r+.22-d);
        const extra=rest[i]+.22-d;
        if(extra>.001)restPlayers++;
        restPlayer=Math.max(restPlayer,extra);
      }
      wall=Math.max(wall,Math.abs(a)+r-50,Math.abs(b)+r-50);
      for(const o of district)wall=Math.max(wall,Math.min(o.w*.5+r-Math.abs(a-o.x),o.d*.5+r-Math.abs(b-o.y)));
      if(!low[i])for(const ownerBody of near){
        const u=a-ownerBody.x,v=b-ownerBody.y;
        if(Math.abs(u)<1.5&&Math.abs(v)<1.5){
          const d=Math.sqrt(u*u+v*v),depth=r+ownerBody.radius-d;
          const normal=rest[i]+ownerBody.radius-d;
          if(normal>.001)restOwners++;
          restOwner=Math.max(restOwner,normal);
          if(depth>.001&&depth>owner&&process.argv.includes('trace'))console.error(JSON.stringify({k,i,a,b,r,depth,px,py,close:near.filter(o=>Math.hypot(a-o.x,b-o.y)<1.7)}));
          owner=Math.max(owner,depth);
        }
      }
      const cell=Math.floor(a*.5+26)+52*Math.floor(b*.5+26);
      for(let d=0;d<9;d++)for(let t=bins[cell+offsets[d]];t>=0;t=next[t]){
        const u=a-x[t],v=b-y[t],limit=r+radius[t],dd=u*u+v*v;
        if(dd>=(rest[i]+rest[t])**2)continue;
        const d=Math.sqrt(dd);
        if(flow.supportBase?.[i]===t||flow.supportBase?.[t]===i){
          layerPairs++;layerDepth=Math.max(layerDepth,rest[i]+rest[t]-d);continue;
        }
        if(flow.edgeStep?.[i]===t||flow.edgeStep?.[t]===i){
          const walker=flow.edgeStep[i]===t?i:t;
          edgePairs++;edgeDepth=Math.max(edgeDepth,rest[i]+rest[t]-d);
          edgeLift=Math.max(edgeLift,flow.steps.stepLeft[walker],flow.steps.stepRight[walker]);continue;
        }
        if((flow.floorHeight?.[i]>0&&canStep(flow,t,i))||(flow.floorHeight?.[t]>0&&canStep(flow,i,t))){open++;continue}
        const normal=rest[i]+rest[t]-d;
        if(normal>.001)restHits++;
        restPair=Math.max(restPair,normal);
        const depth=limit-d;
        if(depth>pair){pair=depth;detail=[k,i,t,+a.toFixed(2),+b.toFixed(2),+(flow.knockdown?.[i]??-1).toFixed(2),+(flow.knockdown?.[t]??-1).toFixed(2)]}
        if(depth>.001)hits++;if(depth>.01)hard++;
      }
      next[i]=bins[cell];bins[cell]=i;
    }
  }
  times.sort((a,b)=>a-b);
  const ms=q=>+times[Math.floor(q*times.length)].toFixed(3),mm=x=>+(x*1000).toFixed(3);
  const initialGapMm=Object.fromEntries(Object.entries(initial).map(([k,v])=>[k,mm(v)]));
  const tolerance={compressed,largestCutMm:mm(largestCut),minWalkingMm:mm(minWalking),minFallingMm:mm(minFalling),
    restHits,restPairMm:mm(restPair),restOwners,restOwnerMm:mm(restOwner),restPlayers,restPlayerMm:mm(restPlayer)};
  const layers={stacks,loaded,highestMm:mm(highest),layerPairs,layerDepthMm:mm(layerDepth),edgePairs,edgeDepthMm:mm(edgeDepth),edgeLiftMm:mm(edgeLift)};
  console.log(JSON.stringify({count,seed,ticks,initialGapMm,ms50:ms(.5),ms95:ms(.95),ms99:ms(.99),peakStepMm:mm(Math.sqrt(maxStep)),fast,jumps,hardShifts,contacts,pairMm:mm(pair),wallMm:mm(wall),playerMm:mm(player),ownerMm:mm(owner),hits,hard,detail,down,falls:falls?.total,prone,held,crossings,open,driftMm:mm(Math.sqrt(drift)),tolerance,layers}));
  if(!process.argv.includes('probe')){
    assert.ok(Math.max(pair,wall,owner,player)<.001);
    assert.ok(drift<.001**2,'Drifted over 1 mm from first ground contact');
  }
}
