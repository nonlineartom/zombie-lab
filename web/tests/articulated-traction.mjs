// Physical slip at a MuJoCo contact, measured in the same world as the
// 500-person close view. Run from web with node --no-wasm-tier-up
// tests/articulated-traction.mjs [seconds] [mode] [seed] [--write] [--snapshot]
// [--matched] [--paired-time]. The last two flags apply to baseline only.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {withCrawlerTraction} from '../src/crawlerTraction.ts';

const [length='65',mode='baseline',key='8']=process.argv.slice(2);
const seconds=Number(length),seed=Number(key);
const snapshot=process.argv.includes('--snapshot');
if(snapshot){
  // Keep every comparison on the archived worker without overwriting the
  // running lab, which may have already moved on to other experiments.
  const dir=new URL('../src/',import.meta.url).href;
  const archive=fileURLToPath(new URL('../../evidence/traction/before.tgz',import.meta.url));
  registerHooks({load(url,ctx,next){
    if(!url.startsWith(dir)||!url.endsWith('.ts'))return next(url,ctx);
    const source=execFileSync('tar',['-xOf',archive,'src/'+url.slice(dir.length)],{maxBuffer:8*1024*1024});
    return {format:'module-typescript',source,shortCircuit:true};
  }});
}
const {Horde}=await import('../src/hordeWorld.ts');
const {resources}=await import('../training/evaluate.mjs');
const {Promotion}=await import('../src/promotion.ts');
const read=file=>readFile(new URL('../public/'+file,import.meta.url));
const json=async key=>JSON.parse(await read(key+'.json'));
const [mj,assets]=await resources(),students=[await json('student'),...await json('specialists')];
const bank=await read('promotion.bin');
const flags={travel:true,near:23,swarm:true,waves:true,expanded:false,scheduledTouch:true,autoDefense:true,treads:true};
// Explicit pairs isolate a surface change. Raising the priority of all
// shoes also changes their contacts with hands, treads and the crawler.
function floorWorld(){
  const lab=Object.create(mj);
  Object.defineProperty(lab,'MjModel',{value:{from_xml_string(xml){
    const names=Array.from(xml.matchAll(/<geom\b[^>]*\bname="([lr]_foot_(?:in|out)_p\d+)"/g),m=>m[1]);
    assert.equal(names.length,88);
    const pairs=names.map(name=>
      '<pair geom1="floor" geom2="'+name+'" condim="3" friction="1 1 .02 .01 .01" solref=".01 1" solimp=".96 .99 .002 .5 2"/>');
    return mj.MjModel.from_xml_string(xml.replace('</contact>',pairs.join('')+'</contact>'));
  }}});
  return lab;
}
// Test the new helper against the archived worker. The only member that
// changes is the unique crawler so rebuilding the family leaves it intact.
function tractionAssets(coefficient){
  const family=assets.cast.filter(c=>c.policy.id==='family_preview');
  const list=[...assets.cast,...Array.from({length:12},(_,i)=>family[i%family.length])];
  const updated=withCrawlerTraction(list,coefficient);
  assert.deepEqual(updated.flatMap((z,i)=>z!==list[i]?[i]:[]),[4]);
  return {...assets,cast:updated.slice(0,11)};
}
const single=assets.cast.slice(0,11),noCrawler=single.filter((_,i)=>i!==4);
assert.deepEqual(withCrawlerTraction(noCrawler),noCrawler);
assert.deepEqual(withCrawlerTraction(single,0),single);
assert.equal(withCrawlerTraction(single)[4].xml.match(/<pair /g)?.length,120);
assert.equal(withCrawlerTraction(single.slice().reverse())[6].xml.match(/<pair /g)?.length,120);
const mu=({crawler:1,crawler80:.8,crawler35:.35})[mode];
const h=new Horde(mode==='floor'?floorWorld():mj,mu?tractionAssets(mu):assets,seed,undefined,true,500,true,students,true,false,flags);
const pool=new Promotion(h,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
const {model:m,data:d,sims}=h.pack;
const dt=m.opt.timestep,steps=Math.round(seconds/h.spec.control_dt),num=sims.length,feet=2*num;
assert.equal(num,23);assert.equal(dt,.005);
const floor=mj.mj_name2id(m,5,'floor'),owner=new Int32Array(m.nbody).fill(-1);
const leg=new Int32Array(m.nbody).fill(-1),bw=Float64Array.from(sims,s=>9.81*s.totalMass);
for(let b=0;b<m.nbody;b++){
  const match=h.joints[b]?.match(/_p(\d+)$/);
  if(!match)continue;
  const i=owner[b]=Number(match[1]);
  if(/^[lr]_foot_/.test(h.joints[b]))leg[b]=2*i+(h.joints[b][0]==='r'?1:0);
}
assert.equal(leg.filter(i=>i>=0).length,44);
// Changes are confined to this test world. No production XML is rewritten.
const geomOwners=m.geom_bodyid;
const shoeGeoms=Array.from({length:m.ngeom},(_,i)=>i).filter(i=>leg[geomOwners[i]]>=0);
if(mode==='grip')for(const g of shoeGeoms)m.geom_friction[3*g]=1.35;
else if(mode==='sole'||mode==='mild')for(const g of shoeGeoms){
  m.geom_priority[g]=1;
  m.geom_solimp[5*g]=mode==='sole'?.98:.96;
  m.geom_solimp[5*g+1]=mode==='sole'?.995:.99;
}
else if(mode==='noslip')m.opt.noslip_iterations=2;
else if(mode==='elliptic'){m.opt.cone=1;m.opt.impratio=4}
else assert(mode==='baseline'||mode==='floor'||mu);
if(mu){
  assert.equal(m.npair,264);
  for(let k=0;k<m.npair;k++){
    const names=[m.pair_geom1[k],m.pair_geom2[k]].map(g=>mj.mj_id2name(m,5,g));
    assert(names.some(name=>/^(chest|abdomen|pelvis)_p4$/.test(name)));
    assert(names.some(name=>/^[lr]_foot_(in|out)_p\d+$/.test(name)));
    assert.deepEqual([...m.pair_friction.slice(5*k,5*k+5)],[mu,mu,.02,.01,.01]);
  }
}
h.binding();h.reset(seed,false);pool.reset(seed);
// Without &handoff the app deliberately omits camera packets. Promotion
// still advances the proxy flow, tread supports and travel observations.
pool.camera(undefined);
const six=new mj.DoubleBuffer(6),upTo=new Int32Array(num).fill(-1);
const impulse=new Float64Array(num),pressed=new Uint8Array(num);
const surface=['floor','body','tread','terrain'];
const footLoads=Array.from({length:feet*surface.length},(_,k)=>({
  foot:k%feet,kind:surface[Math.floor(k/feet)],held:0,press:0,force:0,dist:0,sx:0,sy:0,sz:0
}));
const rows=new Map(),rigs=new Map(),stances=new Map(),examples={};
const interval=()=>({n:0,t:0,imp:0,slip:0,pre:0,world:0,sat:0,hard:0,fast:0,rub:0,peak:0,mu:0,hist:new Float64Array(3001)});
const add=(map,k,dest,weight)=>{
  if(!map.has(k))map.set(k,interval());
  const rec=map.get(k);
  rec.n++;rec.t+=dt;rec.imp+=weight;
  rec.slip+=dest.speed;rec.pre+=dest.before;rec.world+=dest.world;rec.sat+=dest.sat;
  rec.hard+=dest.limit;rec.rub+=dest.rub;rec.mu+=dest.mu;
  const speed=dest.speed/weight;
  rec.peak=Math.max(rec.peak,speed);
  rec.hist[Math.min(3000,Math.round(1000*speed))]+=weight;
  if(speed>.15)rec.fast+=weight;
};
const percentile=(hist,q)=>{
  const goal=q*hist.reduce((a,b)=>a+b,0);
  let sum=0;
  for(let i=0;i<hist.length;i++){sum+=hist[i];if(sum>=goal)return i}
  return hist.length-1;
};
const summary=map=>Object.fromEntries([...map].map(([k,r])=>[k,{
  samples:r.n,footSeconds:r.t,meanBW:r.imp/r.n,meanMmS:r.slip*1000/r.imp,medianMmS:percentile(r.hist,.5),
  p90MmS:percentile(r.hist,.9),p95MmS:percentile(r.hist,.95),p99MmS:percentile(r.hist,.99),
  over150pct:100*r.fast/r.imp,preMmS:1000*r.pre/r.imp,groundMmS:1000*r.world/r.imp,
  mu:r.mu/r.imp,frictionUse:r.sat/r.imp,atLimitPct:100*r.hard/r.imp,rubWkg:9.81*r.rub/r.n
}]));
function endStance(f){
  if(f.held*dt>=.05){
    const pressure=f.press>=f.held*.25?'pressed':'free';
    for(const id of [f.kind,f.kind+'-'+pressure]){
      if(!stances.has(id))stances.set(id,[]);
      stances.get(id).push({ms:1000*dt*f.held,path:1000*f.dist,net:1000*Math.hypot(f.sx,f.sy,f.sz)});
    }
  }
  f.held=f.press=f.sx=f.sy=f.sz=f.dist=0;
}
function summarizeStances(){
  return Object.fromEntries([...stances].map(([name,v])=>{
    const q=(key,p)=>v.map(x=>x[key]).sort((a,b)=>a-b)[Math.floor((v.length-1)*p)];
    return [name,{n:v.length,medMs:q('ms',.5),medPathMm:q('path',.5),medNetMm:q('net',.5),
      p90PathMm:q('path',.90),p90NetMm:q('net',.90),p95NetMm:q('net',.95),over50mm:v.filter(x=>x.net>.05*1000).length}];
  }));
}
// Remember the same material point in each body's local frame. The next
// mj_step exposes its displacement after this impulse. This avoids counting
// rolling along a curved sole, a moving support or a pre-impact velocity as
// sliding. World and static mocap supports have zero velocity while loaded.
const previous=[],current=[];
let active=0,previousCount=0,rejected=0,substep=0;
function localPoint(P,R,c,b,k,x,y,z){
  const g=3*b,j=9*b;
  x-=P[g];y-=P[g+1];z-=P[g+2];
  c[k]=R[j]*x+R[j+3]*y+R[j+6]*z;
  c[k+1]=R[j+1]*x+R[j+4]*y+R[j+7]*z;
  c[k+2]=R[j+2]*x+R[j+5]*y+R[j+8]*z;
}
function worldPoint(P,R,c,b,k,out){
  const g=3*b,j=9*b,x=c[k],y=c[k+1],z=c[k+2];
  out[0]=P[g]+R[j]*x+R[j+1]*y+R[j+2]*z;
  out[1]=P[g+1]+R[j+3]*x+R[j+4]*y+R[j+5]*z;
  out[2]=P[g+2]+R[j+6]*x+R[j+7]*y+R[j+8]*z;
}
function pointVelocity(V,C,b,p,out){
  const g=6*b,r=3*m.body_rootid[b],x=p[0]-C[r],y=p[1]-C[r+1],z=p[2]-C[r+2];
  out[0]=V[g+3]+V[g+1]*z-V[g+2]*y;
  out[1]=V[g+4]+V[g+2]*x-V[g]*z;
  out[2]=V[g+5]+V[g]*y-V[g+1]*x;
}
const pa=new Float64Array(3),pb=new Float64Array(3);
// Optional counterfactual test. Copy the SAME integrated state immediately
// before each live solve. Re-solve only the frames with a shoe on crawler
// cloth. Only the friction of the 88 × 3 explicit pairs changes. Compare at
// the original material points with the original vertical load weights.
function pairedAudit(){
  assert.equal(mode,'baseline');
  const test=new Horde(mj,tractionAssets(.8),seed,undefined,true,500,true,students,true,false,flags);
  test.reset(seed);
  const {model:B,data:D}=test.pack;
  assert.equal(B.npair,264);
  for(const key of ['geom_friction','geom_priority','geom_condim','geom_solimp','geom_solref',
    'geom_contype','geom_conaffinity','geom_size','geom_pos','geom_quat'])assert.deepEqual(B[key],m[key]);
  const mask=mj.mjtState.mjSTATE_INTEGRATION.value,size=mj.mj_stateSize(m,mask);
  assert.equal(mj.mj_stateSize(B,mask),size);
  const states=new mj.DoubleBuffer(size),mu=[.35,.6,.8,1],sum=mu.map(()=>0),won=mu.map(()=>0);
  let maximumError=0,n=0,weight=0,original=0,actual=0;
  const A=process.argv.includes('--paired-time')?new mj.MjData(m):null;
  const pairs=[];
  const solveOnce=(model,data)=>{
    mj.mj_setState(model,data,states.GetView(),mask);
    data.ctrl.set(d.ctrl);
    const begin=cpu();
    mj.mj_step(model,data);
    const used=cpu(begin);
    return (used.user+used.system)/1000;
  };
  function setFriction(value){
    const friction=B.pair_friction;
    for(let k=0;k<B.npair;k++)friction[5*k]=friction[5*k+1]=value;
  }
  function timings(){
    if(!pairs.length)return;
    const stats=values=>{
      const sorted=values.sort((a,b)=>a-b),n=values.length;
      return {mean:values.reduce((a,b)=>a+b,0)/n,median:sorted[n>>1],p95:sorted[Math.floor(.95*n)]};
    };
    return {n:pairs.length,stockMs:stats(pairs.map(x=>x[0])),candidateMs:stats(pairs.map(x=>x[1])),
      differenceMs:stats(pairs.map(([x,y])=>y-x))};
  }
  return {
    before(){mj.mj_getState(m,d,states,mask)},
    after(){
      let any=false;
      for(let i=0;i<previousCount;i++)if(previous[i].onCrawler){any=true;break}
      const benchmark=A&&substep%9===0;
      if(!any&&!benchmark)return;
      B.opt.disableflags=m.opt.disableflags;
      for(const field of ['actuator_forcerange','actuator_gainprm','actuator_biasprm'])B[field].set(m[field]);
      if(benchmark){
        // Alternate order, comparing the same solver state and controls.
        // The copied states never feed back into the active simulation.
        setFriction(.8);
        const times=substep%2?[solveOnce(m,A),solveOnce(B,D)]:[solveOnce(B,D),solveOnce(m,A)].reverse();
        assert.deepEqual(A.qpos,d.qpos);
        if(substep>270)pairs.push(times);
      }
      if(!any)return;
      for(const [j,value] of mu.entries()){
        mj.mj_setState(B,D,states.GetView(),mask);
        // The drive law writes the two player controls in pack.step.
        D.ctrl.set(d.ctrl);
        setFriction(value);
        mj.mj_step(B,D);
        if(!j){
          const q=d.qpos,qb=D.qpos;
          for(let k=0;k<m.nq;k++)maximumError=Math.max(maximumError,Math.abs(q[k]-qb[k]));
        }
        mj.mj_kinematics(B,D);
        const P=D.xpos,R=D.xmat;
        for(let k=0;k<previousCount;k++){
          const c=previous[k];
          if(!c.onCrawler)continue;
          worldPoint(P,R,c.local,c.shoe,0,pa);worldPoint(P,R,c.local,c.base,3,pb);
          const x=pa[0]-pb[0],y=pa[1]-pb[1],z=pa[2]-pb[2],v=x*c.nx+y*c.ny+z*c.nz;
          (c.slips??=[])[j]=Math.hypot(x-v*c.nx,y-v*c.ny,z-v*c.nz)/dt;
        }
      }
    },
    record(f){
      const w=f.crawler;n++;weight+=w;original+=f.speed;actual+=f.force;
      for(const j of mu.keys()){
        sum[j]+=f.ab[j];
        if(f.ab[j]<f.ab[0])won[j]+=w;
      }
    },
    finish(){
      A?.delete();test.dispose();states.delete();
      if(!n)return {movingSamples:0,timings:timings()};
      assert(Math.abs(sum[0]/weight-original/actual)<1e-6);
      return {movingSamples:n,timings:timings(),maxQposDifferenceSameFriction:maximumError.toExponential(8),stockMmS:1000*original/actual,
        results:mu.map((value,j)=>({mu:value,mmS:1000*sum[j]/weight,lowerSlipPct:100*won[j]/weight}))};
    }
  };
}
const matched=process.argv.includes('--matched')||process.argv.includes('--paired-time')?pairedAudit():null;
function collect(P,R){
  active=0;
  for(let k=0;k<previousCount;k++){
    const c=previous[k],f=footLoads[c.group],w=c.weight;
    worldPoint(P,R,c.local,c.shoe,0,pa);worldPoint(P,R,c.local,c.base,3,pb);
    const x=(pa[0]-pb[0])/dt,y=(pa[1]-pb[1])/dt,z=(pa[2]-pb[2])/dt;
    const a=x*c.nx+y*c.ny+z*c.nz;
    const vx=x-c.nx*a,vy=y-c.ny*a,vz=z-c.nz*a;
    if(f.kind==='tread'&&Math.hypot(vx,vy,vz)>20){rejected++;continue}
    if(!f.force){
      current[active++]=f;
      f.ab?.fill(0);
      f.speed=f.world=f.before=f.limit=f.sat=f.rub=f.vx=f.vy=f.vz=f.mu=f.crawler=0;
    }
    f.force+=w;f.vx+=w*vx;f.vy+=w*vy;f.vz+=w*vz;
    if(c.onCrawler){
      f.crawler+=w;
      if(matched){
        f.ab??=new Float64Array(c.slips.length);
        for(let i=0;i<c.slips.length;i++)f.ab[i]+=w*c.slips[i];
      }
    }
    f.speed+=w*Math.hypot(vx,vy,vz);f.world+=w*Math.hypot(pa[0]-c.x,pa[1]-c.y)/dt;
    f.before+=w*c.pre;f.limit+=w*(c.sat>.98);f.sat+=w*c.sat;f.rub+=c.rub;f.mu+=w*c.mu;
  }
  for(let k=0;k<active;k++){
    const f=current[k],i=f.foot>>1,w=f.force;
    const a=h.actors[i],moving=a.up&&Math.hypot(a.vx,a.vy)>.25;
    const kind=f.kind,pressure=pressed[i]!==0;
    if(w>=.15){
      add(rows,kind+'-all',f,w);
      if(moving){
        add(rows,kind+'-moving',f,w);
        if(kind==='body')add(rows,f.crawler>=.5*w?'body-crawler':'body-other',f,w);
        if(f.crawler>=.5*w)matched?.record(f);
        add(rows,kind+(pressure?'-pressed':'-free'),f,w);
        add(rows,kind+(w<.4?'-15to40':w<.9?'-40to90':'-90plus'),f,w);
        add(rigs,kind+'-'+a.id,f,w);
      }else add(rows,kind+(a.up?'-slow':'-down'),f,w);
    }else if(moving)add(rows,kind+'-light',f,w);
    if(moving&&w>=.15){
      f.last=substep;
      f.held++;f.press+=+pressure;
      f.dist+=dt*f.speed/w;f.sx+=dt*f.vx/w;f.sy+=dt*f.vy/w;f.sz+=dt*f.vz/w;
    }
    f.force=0;
  }
  for(const f of footLoads)if(f.held&&f.last!==substep)endStance(f);
}
function sample(){
  const P=d.xpos,R=d.xmat,V=d.cvel,C=d.subtree_com,body=m.geom_bodyid;
  substep++;collect(P,R);previousCount=0;impulse.fill(0);
  const list=d.contact;
  for(let j=0;j<d.ncon;j++){
    const c=list.get(j),a=body[c.geom1],b=body[c.geom2],i=owner[a],k=owner[b];
    const frame=c.frame,normal=frame[2],shoe=normal>0?b:a,base=normal>0?a:b,who=leg[shoe];
    const pair=i>=0&&k>=0&&i!==k;
    const support=who>=0&&Math.abs(normal)>.42&&owner[shoe]!==owner[base]&&base!==sims[0].playerBody;
    if(!support&&!pair){c.delete();continue}
    mj.mj_contactForce(m,d,j,six);
    const f=six.GetView(),fn=f[0];
    if(pair){
      const fx=frame[0]*fn+frame[3]*f[1]+frame[6]*f[2],fy=frame[1]*fn+frame[4]*f[1]+frame[7]*f[2];
      const load=Math.hypot(fx,fy);
      impulse[i]+=load/bw[i];impulse[k]+=load/bw[k];
    }
    if(support&&fn>.01){
      const foot=who>>1;
      const force=Math.sign(normal)*(normal*fn+frame[5]*f[1]+frame[8]*f[2]);
      if(force>0){
        const type=c.geom1===floor||c.geom2===floor?0:owner[base]>=0?1:m.body_mocapid[base]>=0?2:3;
        const p=c.pos,mu=c.friction,n=previousCount++,rec=previous[n]??={local:new Float64Array(6)};
        rec.group=type*feet+who;rec.shoe=shoe;rec.base=base;rec.weight=force/bw[foot];
        rec.onCrawler=owner[base]===4&&['pelvis_p4','abdomen_p4','chest_p4'].includes(h.joints[base]);
        rec.nx=frame[0];rec.ny=frame[1];rec.nz=normal;rec.x=p[0];rec.y=p[1];
        localPoint(P,R,rec.local,shoe,0,...p);localPoint(P,R,rec.local,base,3,...p);
        pointVelocity(V,C,b,p,pa);pointVelocity(V,C,a,p,pb);
        const x=pa[0]-pb[0],y=pa[1]-pb[1],z=pa[2]-pb[2];
        const v1=x*frame[3]+y*frame[4]+z*frame[5],v2=x*frame[6]+y*frame[7]+z*frame[8];
        rec.pre=Math.hypot(v1,v2);
        rec.mu=mu[0];rec.rub=Math.abs(f[1]*v1+f[2]*v2)/bw[foot];
        const x1=f[1]/mu[0],x2=f[2]/mu[1];
        rec.sat=(m.opt.cone===0?Math.abs(x1)+Math.abs(x2):Math.hypot(x1,x2))/fn;
        examples[surface[type]]??={dim:c.dim,mu:[...mu],solimp:[...c.solimp],solref:[...c.solref]};
      }
    }
    c.delete();
  }
  list.delete();
  for(let i=0;i<num;i++){
    if(impulse[i]>=.10)upTo[i]=substep+Math.round(.08/dt)-1;
    pressed[i]=upTo[i]>=substep?1:0;
  }
}
const step=h.pack.step.bind(h.pack);
let solve=0,fallen=0,standing=0,travel=0,playerTravel=0,solveCpu=0;
const cpu=process.threadCpuUsage??process.cpuUsage;
h.pack.step=(...args)=>{
  matched?.before();
  const time=cpu(),begin=performance.now();step(...args);solve+=performance.now()-begin;
  const usage=cpu(time);solveCpu+=usage.user+usage.system;
  sample();
  matched?.after();
};
const start=performance.now();
for(let k=0;k<steps;k++){
  const {x,y}=h.player;
  h.tick();pool.step();
  playerTravel+=Math.hypot(x-h.player.x,y-h.player.y);
  for(const a of h.actors)if(!a.crawler){
    if(a.up)standing++;else fallen++;
    travel+=Math.hypot(a.vx,a.vy)*h.spec.control_dt;
  }
}
for(const f of footLoads)if(f.held)endStance(f);
assert.equal(substep,steps*h.spec.substeps);assert.equal(pool.count,0);
assert(rows.has('floor-moving'));
const result={
  snapshot,mode,seconds,seed,steps,substep,count:h.crowd,near:num,handoff:false,
  opt:{dt,cone:m.opt.cone,impratio:m.opt.impratio,noslip:m.opt.noslip_iterations,solver:m.opt.solver,pairs:m.npair},
  solveMsTick:solve/steps,solverCpuMsTick:solveCpu/(steps*1000),elapsedS:(performance.now()-start)/1000,playerTravel,
  contacts:h.contacts,reached:h.reached.size,standingPct:100*standing/(standing+fallen),travel,
  swaps:pool.count,proxyFalls:pool.falls.total,treads:pool.supports?.accepted,rejected,examples,
  matched:matched?.finish(),
  loads:summary(rows),stances:summarizeStances(),rigs:summary(rigs)
};
six.delete();pool.dispose();h.dispose();
const encode=x=>JSON.stringify(x,(_,v)=>typeof v==='number'?+v.toFixed(5):v,2);
if(process.argv.includes('--write')){
  const file=new URL('../../evidence/traction/physical-'+(snapshot?'original-':'')+mode+'-'+seed+'-'+seconds+'.json',import.meta.url);
  await writeFile(file,encode(result)+'\n');
}
console.log(encode({...result,rigs:undefined}));
