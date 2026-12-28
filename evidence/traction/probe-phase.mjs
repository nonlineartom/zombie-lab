// Check the actual 23-slot worker timeline, including transfers and tread
// eligibility. Inspect solved states before each possible identity exchange.
import {readStrain} from '../../web/src/wildCrowd.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Horde} from '../../web/src/hordeWorld.ts';
import {resources} from '../../web/training/evaluate.mjs';
import {filmPool} from '../../web/scripts/film-pool.mjs';
import {canStep,canStepNear,canStepHeight} from '../../web/src/crowdContacts.ts';
import {district} from '../../web/src/district.ts';

const [seed=7,seconds=36,count=1000,near=23]=process.argv.slice(2).map(Number);
const json=async path=>JSON.parse(await readFile(new URL('../../web/public/'+path+'.json',import.meta.url)));
const [mj,assets]=await resources(),students=[await json('student'),...await json('specialists')];
const strain=readStrain(process.argv.find(s=>s.startsWith('strain='))?.slice(7));
const waves=!!strain||process.argv.includes('packs'),expanded=waves&&count>=3000;
const h=new Horde(mj,assets,seed,undefined,true,count,true,students,true,false,{
  autoDefense:true,travel:true,near,treads:true,scheduledTouch:true,waves,expanded,strain,swarm:waves||process.argv.includes('uniform')});
h.reset(seed);
const ctrl=await filmPool(h,true,!process.argv.includes('fixed')),{pool}=ctrl,f=pool.flow;
const cells=new Int32Array(78*78),next=new Int32Array(f.count);
const offsets=[0,1,-1,78,-78,79,-79,77,-77];
const {x,y,radius:r,floorHeight:floor,knockdown:age}=f;
const mm=d=>Math.round(1e6*d)/1000;
const stats={seed,seconds,count,near,waves,strain,steps:0,layers:0,peakZ:0,edge:0,drift:0,
  stepOffTicks:0,stepOffMaxTicks:0,stepOffTopMm:0,peakStepMm:0,shuffles:0};
const off=new Uint16Array(f.count);
const report=()=>({hits:0,maxMm:0,at:null});
const actor=i=>[pool.proxyIds[i],f.rig[i],+age[i].toFixed(3)];
const shifts=report(),walls=report(),players=report(),owners=report(),pairs=report();
const trace=process.argv.includes('trace');
const names=new Map([[shifts,'shift'],[walls,'wall'],[players,'player'],[owners,'owner'],[pairs,'pair']]);
function check(rec,d,i,j,threshold=.001){
  if(d<=threshold)return;
  rec.hits++;
  if(rec.maxMm<mm(d)){
    rec.maxMm=mm(d);
    rec.at=[+h.time.toFixed(3),actor(i),j==null?null:rec===pairs?actor(j):j];
  }
  if(trace){
    const tx=orgX[i],ty=orgY[i],row=(a,b,rad,id)=>[id,mm(a-tx),mm(b-ty),mm(rad)];
    const obs=[row(h.player.x,h.player.y,.22,'player')];
    for(const [k,b] of f.nearBodies.entries())if(Math.hypot(tx-b.x,ty-b.y)<1.65)
      obs.push([...row(b.x,b.y,b.radius,'n'+pool.ids[k]),b.ground?.top]);
    for(let t=0;t<f.count;t++)if(t!==i&&Math.hypot(tx-x[t],ty-y[t])<1.65)
      obs.push([...row(x[t],y[t],r[t],pool.proxyIds[t]),mm(floor[t]),f.recovering[t],f.rig[t],mm(age[t])]);
    console.error(JSON.stringify({type:names.get(rec),time:+h.time.toFixed(3),depth:mm(d),actor:actor(i),
      j:rec===pairs?actor(j):j,from:[mm(tx),mm(ty)],to:row(x[i],y[i],r[i],i),floor:floor[i],obs}));
  }
}
const orgX=x.slice(),orgY=y.slice(),wasLow=new Uint8Array(f.count);
const step=f.step.bind(f);
f.step=(dt,px,py,ownersNow)=>{
  orgX.set(x);orgY.set(y);
  for(let i=0;i<f.count;i++)wasLow[i]=floor[i]>0;
  const watch=process.argv.find(x=>x.startsWith('watch='))?.slice(6),i0=watch?pool.proxyIds.indexOf(Number(watch)):-1;
  const observe=watch&&i0>=0&&h.time>seconds-1.44;
  const prev=observe&&[f.stepNear[i0],f.stepOver[i0],f.knockdown[i0],f.stepHeight[i0]];
  step(dt,px,py,ownersNow);
  if(observe){
    const q=i0;
    const owners=[];
    for(const [k,b] of f.nearBodies.entries()){
      if(Math.hypot(x[q]-b.x,y[q]-b.y)>.95&&Math.hypot(orgX[q]-b.x,orgY[q]-b.y)>1.03)continue;
      const gg=pool.ground[k],p=h.pack.data.xpos;
      owners.push([k,pool.ids[k],Math.hypot(orgX[q]-b.x,orgY[q]-b.y),b.ground?.top??0,p[gg.pelvis*3+2],p[gg.head*3+2],h.pack.data.qfrc_applied[h.pack.sims[k].rootV+2],b.x-orgX[q],b.y-orgY[q],gg.ax-orgX[q],gg.ay-orgY[q],gg.bx-orgX[q],gg.by-orgY[q]]);
    }
    console.error(JSON.stringify({t:h.time,q,prev,feet:[f.stepLoad[q],f.steps.bodyWeight(f,q),f.steps.stepLeft[q],f.steps.stepRight[q],f.steps.stepHip[q],f.yaw[q],f.speed[q],f.density[q]],next:[f.stepNear[q],f.stepOver[q],f.knockdown[q],f.stepHeight[q]],delta:Math.hypot(x[q]-orgX[q],y[q]-orgY[q]),owners},(k,v)=>typeof v==='number'?+v.toFixed(4):v));
  }
  cells.fill(-1);stats.steps++;
  for(let i=0;i<f.count;i++){
    const a=x[i],b=y[i],rr=r[i];
    const dist=Math.hypot(a-orgX[i],b-orgY[i]);
    stats.peakStepMm=Math.max(stats.peakStepMm,mm(dist));
    if(dist>.17)stats.shuffles++;
    const leaving=ownersNow[f.stepNear[i]]?.ground;
    if(leaving&&!canStepHeight(f,i,leaving.top)){
      assert.ok(f.treads.crossed(i,leaving));
      stats.stepOffTicks++;
      stats.stepOffMaxTicks=Math.max(stats.stepOffMaxTicks,++off[i]);
      stats.stepOffTopMm=Math.max(stats.stepOffTopMm,mm(leaving.top));
    }else off[i]=0;
    check(shifts,dist,i,null,.4);
    if(wasLow[i]&&floor[i])stats.drift=Math.max(stats.drift,mm(dist));
    if(f.supportBase[i]>=0){
      stats.layers++;
      assert.ok(floor[f.supportBase[i]]>0&&f.supportBase[f.supportBase[i]]<0);
      stats.peakZ=Math.max(stats.peakZ,mm(f.z[i]));
    }
    if(f.edgeStep[i]>=0)stats.edge++;
    if(!floor[i]){
      check(players,rr+.22-Math.hypot(px-a,py-b),i);
      for(let j=0;j<ownersNow.length;j++){
        const q=ownersNow[j],u=q.x-a,v=q.y-b;
        if(Math.abs(u)>1.5||Math.abs(v)>1.5||q.ground&&canStepNear(f,i,q.ground))continue;
        check(owners,rr+q.radius-Math.sqrt(u*u+v*v),i,pool.ids[j]);
      }
    }
    check(walls,Math.max(Math.abs(a),Math.abs(b))+rr-f.half,i);
    for(const q of district){
      check(walls,Math.min(q.w*.5+rr-Math.abs(q.x-a),q.d*.5+rr-Math.abs(q.y-b)),i);
    }
    const bin=Math.floor(a*.5+39)+78*Math.floor(b*.5+39);
    for(const offset of offsets)for(let j=cells[bin+offset];j>=0;j=next[j]){
      const dx=a-x[j],dy=b-y[j],sq=dx*dx+dy*dy;
      if(sq>=(rr+r[j])**2||f.supportBase[i]===j||f.supportBase[j]===i||
        f.edgeStep[i]===j||f.edgeStep[j]===i||floor[i]&&canStep(f,j,i)||floor[j]&&canStep(f,i,j))continue;
      check(pairs,rr+r[j]-Math.sqrt(sq),i,j);
    }
    next[i]=cells[bin];cells[bin]=i;
  }
};
const log=console.log;
try{
  console.log=()=>{};
  for(let i=0;i<seconds*50;i++){
    ctrl.before();h.tick(null);ctrl.after();
  }
  log(JSON.stringify({...stats,swaps:pool.count,shifts,walls,players,owners,pairs}));
  assert.equal(stats.drift,0);
  assert.ok(!h.pack.sims[0].warningCount());
  if(process.argv.includes('strict'))assert.equal(walls.hits+players.hits+owners.hits+pairs.hits+shifts.hits,0);
}finally{
  console.log=log;ctrl.dispose();h.dispose();
}
