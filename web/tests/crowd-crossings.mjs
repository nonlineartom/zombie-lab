// Count unscripted crossings in an ordinary worker rollout using the camera
// that captures the inspection videos. No injected contacts or positions.
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {filmPool} from '../scripts/film-pool.mjs';
import {readFile} from 'node:fs/promises';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {applyPromotionFrame} from '../src/promotion.ts';
import {knockTiming} from '../src/knockPose.ts';
import {district} from '../src/district.ts';
import assert from 'node:assert/strict';

const [seed=7,seconds=30,n=1000,near=23]=process.argv.slice(2).map(Number);
const json=async path=>JSON.parse(await readFile(new URL('../public/'+path+'.json',import.meta.url)));
const [mj,assets]=await resources(),students=[await json('student'),...await json('specialists')];
const h=new Horde(mj,assets,seed,undefined,true,n,true,students,true,false,{autoDefense:true,travel:true,near,treads:true});
h.reset(seed);
const ctrl=await filmPool(h,true),{pool}=ctrl,f=pool.flow,draw=new CrowdFlow(f.count,seed,district,true,true);
const layers=new Map();
const hash=new Map(),low=new Map(),all=[],observations=[],held=new Map();
let millimetres=0,upDrift=0,peakDown=0,peakWalking=0,still=0,entered=0,cross=0,rising=0,maxStay=0;
const {model:m,data:d,sims}=h.pack;
const cut=m.nbody-m.nmocap;
assert.equal(h.binding().names.length,cut);
assert.ok(m.nmocap>0);
const real=new Map(),loaded=new Map();
let under=0,nearCross=0;
function observeFeet(){
  if(!pool.supports.peak)return;
  const cs=d.contact;
  for(let k=0;k<d.ncon;k++){
    const c=cs.get(k);
    try{
      const a=sims[0].geomBody[c.geom1],b=sims[0].geomBody[c.geom2];
      if(a<cut&&b<cut)continue;
      const actor=a<cut?a:b,slot=m.body_mocapid[a<cut?b:a],j=pool.supports.body[slot];
      const i=h.rootIndex[sims[0].bodyRoot[actor]];
      assert.ok(i>=0&&j>=0,'support contact without an owner');
      const name=h.joints[actor].split('_p')[0];
      if(!name.endsWith('_foot'))continue;
      mj.mj_contactForce(m,d,k,h.f6);
      const w=h.f6.GetView(),R=c.frame;
      const up=(a<cut?-1:1)*(R[2]*w[0]+R[5]*w[1]+R[8]*w[2])/(9.81*sims[i].totalMass);
      if(up<.08)continue;
      const id=pool.ids[i]+'/'+pool.proxyIds[j];
      const v=real.get(id)??{actor:pool.ids[i],base:pool.proxyIds[j],start:h.time,max:0,z:0,samples:0};
      v.samples++;v.max=Math.max(v.max,up);v.end=h.time;v.z=Math.max(v.z,c.pos[2]);
      real.set(id,v);
    }finally{c.delete()}
  }
  cs.delete();
}
const out=console.log;console.log=()=>{};
try{
for(let t=0;t<seconds*50;t++){
  ctrl.before();h.tick(null);observeFeet();ctrl.after();
  if(pool.steps===still)continue;
  still=pool.steps;
  const frame=pool.frame();
  applyPromotionFrame(draw,frame);
  for(const k of ['stepLeft','stepRight','stepHip','stepLX','stepLY','stepRX','stepRY'])assert.deepEqual(draw.steps[k],f.steps[k]);
  assert.deepEqual(draw.knockdown,f.knockdown);
  assert.deepEqual(draw.z,f.z);assert.deepEqual(draw.supportBase,f.supportBase);
  for(let i=0;i<f.count;i++)if(f.steps.stepLeft[i]||f.steps.stepRight[i]||f.steps.stepHip[i])assert.equal(draw.stepOver[i],f.stepOver[i]);
  for(const j of pool.supports.body)if(j>=0){
    assert.equal(f.supportBase[j],-1,'A layered body kept a static collider');
    assert.equal(f.supportBase.indexOf(j),-1,'A loaded base kept a static collider');
  }
  if(still%90===0)observations.push([h.time,frame.down,frame.stepping,low.size]);
  peakDown=Math.max(peakDown,frame.down);peakWalking=Math.max(peakWalking,frame.stepping);
  for(let i=0;i<f.count;i++){
    const x=f.x[i],y=f.y[i];
    if(f.supportBase[i]>=0){
      const id=pool.proxyIds[i],base=pool.proxyIds[f.supportBase[i]],key=id+'/'+base;
      const a=layers.get(key)??{actor:id,base,t:h.time,peak:0,rig:f.rig[i],baseRig:f.rig[f.supportBase[i]]};
      if(f.z[i]>a.peak){a.peak=f.z[i];a.at=h.time}
      a.end=h.time;layers.set(key,a);
    }
    const k=f.stepNear[i];
    if(k>=0){
      under++;
      const id=pool.proxyIds[i]+'/'+pool.ids[k],q=pool.near[k];
      const a=loaded.get(id)??{t:h.time,x,y,u:x-q.x,v:y-q.y,cross:false};
      a.z=Math.max(a.z??0,f.steps.stepLeft[i],f.steps.stepRight[i]);
      if(!a.cross&&(x-q.x)*a.u+(y-q.y)*a.v<0&&Math.hypot(x-a.x,y-a.y)>.65&&a.z>.16){a.cross=true;nearCross++}
      loaded.set(id,a);
    }
    let base=low.get(i);
    if(f.floorHeight[i]){
      if(!base){
        const d=knockTiming(f.rig[i]);
        base={actor:pool.proxyIds[i],t:h.time,x,y,end:d.fall+d.rest+d.rise*.35,rig:f.rig[i],height:f.floorHeight[i]};
        low.set(i,base);entered++;
      }
      millimetres=Math.max(millimetres,Math.hypot(x-base.x,y-base.y)*1000);
      maxStay=Math.max(maxStay,h.time-base.t);
    }else if(base){
      low.delete(i);rising++;held.set(i,base);
    }
    const on=held.get(i);
    if(on){
      if(f.knockdown[i]>=on.end||f.knockdown[i]<0)held.delete(i);
      else upDrift=Math.max(upDrift,Math.hypot(x-on.x,y-on.y)*1000);
    }
    const j=f.stepOver[i],a=hash.get(i);
    if(a&&j!==a.j){hash.delete(i);a.end=h.time}
    if(j<0)continue;
    const b=low.get(j)??{actor:pool.proxyIds[j],rig:f.rig[j],x:f.x[j],y:f.y[j]};
    const r=hash.get(i)??{actor:pool.proxyIds[i],rig:f.rig[i],j,base:b.actor,baseRig:b.rig,t:h.time,x,y,bx:b.x,by:b.y,
      dist:0,closest:100,walk:0,L:0,R:0,H:0,d:0};
    if(!hash.has(i)){hash.set(i,r);all.push(r)}
    r.dist=Math.hypot(x-r.x,y-r.y);
    r.closest=Math.min(Math.hypot(x-b.x,y-b.y),r.closest);
    r.L=Math.max(r.L,f.steps.stepLeft[i]);r.R=Math.max(r.R,f.steps.stepRight[i]);r.H=Math.max(r.H,f.steps.stepHip[i]);
    r.walk=h.time-r.t;r.d=Math.max(r.d,Math.hypot(h.player.x-x,h.player.y-y));
    if((x-b.x)*(r.x-b.x)+(y-b.y)*(r.y-b.y)<0&&r.dist>.65&&Math.max(r.L,r.R)>.16&&!r.crossed){
      r.crossed=h.time;r.yaw=Math.atan2(y-r.y,x-r.x);cross++;
    }
  }
}
const crossed=all.filter(a=>a.crossed).sort((a,b)=>b.L+b.R-a.L-a.R);
const {accepted,peak,rejected,skipped}=pool.supports;
const hybrid={accepted,peak,rejected,skipped,under,nearCross,feet:[...real.values()]};
out(JSON.stringify({seed,n,seconds,downs:pool.falls.total,peakDown,peakWalking,entered,rising,low:low.size,maxStay,mm:millimetres,upDrift,cross,attempts:all.length,hybrid,layers:[...layers.values()],observations,crossed,all},
 (k,v)=>typeof v==='number'?+v.toFixed(4):v));
assert.ok(!h.pack.sims[0].warningCount());
assert.equal(millimetres,0,'A walker displaced a grounded body');
if(seed===7&&n===1000&&near===23&&seconds>=20){
  assert.ok(entered>0&&cross>0&&peakWalking>0);
  assert.ok(accepted>0);
}
}finally{ctrl.dispose();h.dispose()}
