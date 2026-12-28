// Independent layout and arrival measures. No actions, timers or goals are
// injected into the walkers. One trajectory is replayed across all layouts.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {district} from '../src/district.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import assert from 'node:assert/strict';

const count=6000,nearCount=23,n=count-nearCount,seeds=[7,19,81],hz=30,seconds=55,first=15;
const avg=a=>a.reduce((u,v)=>u+v,0)/Math.max(1,a.length);
const pct=(n,d)=>100*n/Math.max(1,d);
const variance=a=>{const m=avg(a);return avg(a.map(x=>(x-m)**2))};
const q=(a,p)=>a.length?a[Math.floor((a.length-1)*p)]:null;
const fano=a=>variance(a)/(avg(a)||1);
const sq=(x,y)=>x*x+y*y;
const json=v=>JSON.stringify(v,(_,x)=>typeof x==='number'?+x.toFixed(5):x);
const dir=new URL('../../evidence/swarm/',import.meta.url);
const stamp=(...data)=>data.reduce((h,v)=>h.update(v),createHash('sha256')).digest('hex').slice(0,20);
const margin=(x,y,b)=>Math.max(Math.abs(x-b.x)-b.w/2,Math.abs(y-b.y)-b.d/2);
const pad=Math.ceil(74/4)+2,cols=pad*2;
const key=(x,y)=>Math.floor(x/4)+pad+cols*(Math.floor(y/4)+pad);
const neighbours=[0,1,-1,cols,-cols,cols+1,-cols-1,cols-1,1-cols];
const flow=(seed,organic,half=50)=>new CrowdFlow(n,seed,district,true,true,true,organic,half);

// Measure both the common open interior and the usable area of each lot.
export function measureLayout(f){
  const {x,y,radius:r,count}=f;
  const half=f.half??50,m=Math.ceil(half/5);
  assert.ok(half===50||half===74);
  const map=new Int32Array(cols*cols).fill(-1),next=new Int32Array(count);
  const nearest=new Float32Array(count).fill(4),cells=new Int32Array(4*m*m),bands=new Int32Array(Math.ceil(half*Math.SQRT2/10));
  let edge=Infinity,wall=Infinity,gap=Infinity,start=Infinity,innerGap=Infinity;
  for(let i=0;i<count;i++){
    const a=x[i],b=y[i],d=Math.hypot(a,b);
    assert.ok(Number.isFinite(d)&&r[i]>0);
    start=Math.min(start,d);
    // Bound against any extra near centre (6.59 m) plus its 40 cm disk.
    innerGap=Math.min(innerGap,d-r[i]-6.99);
    edge=Math.min(edge,half-Math.max(Math.abs(a),Math.abs(b))-r[i]);
    for(const w of district)wall=Math.min(wall,margin(a,b,w)-r[i]);
    const h=key(a,b);
    for(const offset of neighbours)for(let j=map[h+offset];j>=0;j=next[j]){
      const d=Math.sqrt(sq(a-x[j],b-y[j]));
      if(d<nearest[i])nearest[i]=d;
      if(d<nearest[j])nearest[j]=d;
      gap=Math.min(gap,d-r[i]-r[j]);
    }
    next[i]=map[h];map[h]=i;
    cells[Math.floor(a/5+m)+2*m*Math.floor(b/5+m)]++;
    bands[Math.floor(d/10)]++;
  }
  let loneInterior=0,inside=0;
  const radii=[];
  for(let i=0;i<count;i++){
    const d=Math.hypot(x[i],y[i]);
    if(d>=11&&d<=44&&!district.some(b=>margin(x[i],y[i],b)<.7)){
      inside++;
      if(nearest[i]>=1.8)loneInterior++;
    }
    // Analytic reference for distances only, without changing a walker.
    radii.push({t:(d-10)/.6,bearing:Math.atan2(y[i],x[i])});
  }
  const projected=timings(radii);
  const occupancy=[],rings=[[],[],[],[]],whole=[];
  for(let j=0;j<cells.length;j++){
    const a=(j%(2*m)-m+.5)*5,b=(Math.floor(j/(2*m))-m+.5)*5,d=Math.sqrt(sq(a,b));
    if(d<11.1||district.some(k=>margin(a,b,k)<3.15))continue;
    if(Math.max(Math.abs(a),Math.abs(b))<=half-3.15)whole.push(cells[j]);
    if(d>44.4)continue;
    occupancy.push(cells[j]);rings[Math.floor((d-11.1)/9)].push(cells[j]);
  }
  occupancy.sort((a,b)=>a-b);
  let sites=0,voids=0,big=0,allSites=0,allVoid=0,allBig=0;
  const span=half-4;
  for(let a=-span;a<=span;a++)for(let b=-span;b<=span;b++){
    const d=sq(a,b);
    if(d<11**2||district.some(k=>margin(a,b,k)<3.65))continue;
    let min=16;
    for(const offset of neighbours)for(let j=map[key(a,b)+offset];j>=0;j=next[j])
      min=Math.min(min,sq(a-x[j],b-y[j]));
    allSites++;if(min>=4)allVoid++;if(min>=9)allBig++;
    if(d<=45**2){sites++;if(min>=4)voids++;if(min>=9)big++}
  }
  const isolated=nearest.reduce((n,d)=>n+(d>=1.8),0);
  nearest.sort();
  return {count,bands:[...bands],edge,wall,gap,start,innerGap,inside,loneInterior,radialBins:projected.bins,cells:occupancy.length,
    mean:avg(occupancy),dispersion:fano(occupancy),withinBand:avg(rings.map(fano)),
    p10:q(occupancy,.1),p90:q(occupancy,.9),max:occupancy.at(-1),
    empty:occupancy.filter(x=>x===0).length,sparse:occupancy.filter(x=>x<=3).length,
    sites,clear2Pct:pct(voids,sites),clear3Pct:pct(big,sites),
    whole:{cells:whole.length,mean:avg(whole),dispersion:fano(whole),emptyPct:pct(whole.filter(x=>!x).length,whole.length),
      sites:allSites,clear2Pct:pct(allVoid,allSites),clear3Pct:pct(allBig,allSites)},
    isolated,isolatedPct:pct(isolated,count),nearestP50:q(nearest,.5),nearestP95:q(nearest,.95)};
}

// A single held-out pilot controls the reference path. Keep the 23 physical
// bodies but do not attach either far layout to the pilot's spatial sensor.
// The recorded near centres are replayed as collision disks in both arms.
const width=2+2*nearCount;
const pilotFile=new URL('waves-pilot.f32',dir);
const pilotSeed=3913;
async function recordPilot(){
  const {resources}=await import('../training/evaluate.mjs');
  const {Horde}=await import('../src/hordeWorld.ts');
  const load=async k=>JSON.parse(await readFile(new URL('../public/'+k+'.json',import.meta.url)));
  const pack=[await load('student'),...await load('specialists')];
  const [mj,assets]=await resources();
  const h=new Horde(mj,assets,pilotSeed,undefined,true,count,true,pack,true,false,
    {near:nearCount,travel:true,autoDefense:true,swarm:true,treads:true});
  const out=new Float32Array((seconds*hz+1)*width);
  try{
    h.reset(pilotSeed);assert.equal(h.actors.length,nearCount);
    for(let frame=0;frame<=seconds*hz;frame++){
      while(h.time+1e-7<frame/hz)h.tick();
      const at=frame*width;
      out[at]=h.player.x;out[at+1]=h.player.y;
      for(let i=0;i<h.actors.length;i++){
        out[at+2+2*i]=h.actors[i].x;out[at+3+2*i]=h.actors[i].y;
      }
    }
    assert.ok(out.every(Number.isFinite)&&h.pack.sims.every(s=>!s.warningCount()));
    await writeFile(pilotFile,new Uint8Array(out.buffer));
    console.log('Pilot trace',pilotSeed,h.actors.map(a=>a.id),preview(out));
  }finally{h.dispose()}
}
function preview(track){
  let distance=0,max=0,step=0;
  const every5=[];
  for(let k=0;k<=seconds*hz;k++){
    const p=width*k,x=track[p],y=track[p+1];
    if(k){
      const d=Math.hypot(x-track[p-width],y-track[p-width+1]);
      distance+=d;step=Math.max(d,step);
    }
    max=Math.max(max,Math.hypot(x,y));
    if(k%(hz*5)===0)every5.push([k/hz,+x.toFixed(1),+y.toFixed(1)]);
  }
  return {distance,max,step,every5};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href&&process.argv[2]==='pilot')await recordPilot();

function timings(entries,width=2){
  const a=Array((seconds-first)/width).fill(0);
  const angle=new Uint16Array(a.length*12);
  for(const {t,bearing} of entries)if(t>=first&&t<seconds){
    const b=Math.floor((t-first)/width);
    a[b]++;angle[b*12+Math.min(11,Math.floor((Math.PI+bearing)*6/Math.PI))]++;
  }
  const total=a.reduce((u,v)=>u+v,0),top=Math.max(...a),mean=avg(a);
  const diff=a.slice(1).map((x,i)=>x-a[i]);
  const ordered=a.slice().sort((a,b)=>a-b);
  return {total,mean,top,low:q(ordered,.1),high:q(ordered,.9),fano:fano(a),cv:Math.sqrt(variance(a))/(mean||1),
    allan:avg(diff.map(d=>d*d))/(2*mean||1),peakToMean:top/(mean||1),largestSector:Math.max(...angle),
    sameSectorPct:pct(angle.reduce((v,x)=>v+x*(x-1),0),a.reduce((v,x)=>v+x*(x-1),0)),
    packedPct:pct(angle.reduce((v,x)=>v+(x>=5?x:0),0),total),bins:a};
}
// Strictly simultaneous trios. Test every pair, so a long chain with two
// close neighbours per walker cannot qualify by transitively joining up.
function cohorts(entries,x0,y0,mid){
  const lane=new Set(),pack=new Set(),links=entries.map(()=>new Set());
  const stayed=(a,b)=>sq(x0[a.i]-x0[b.i],y0[a.i]-y0[b.i])<=9&&sq(mid.x[a.i]-mid.x[b.i],mid.y[a.i]-mid.y[b.i])<=9;
  let pairs=0,held=0;
  for(let i=0;i<entries.length;i++){
    const a=entries[i];if(a.own<2)continue;
    let start=i;
    while(start>0&&a.t-entries[start-1].t<=2+1e-8)start--;
    for(let j=start;j<i;j++){
      const b=entries[j];
      if(b.own<2||Math.cos(a.bearing-b.bearing)<Math.sqrt(.75))continue;
      links[i].add(j);pairs++;
      const together=stayed(a,b);if(together)held++;
      for(const k of links[j])if(links[i].has(k)){
        lane.add(i).add(j).add(k);
        if(together&&stayed(a,entries[k])&&stayed(b,entries[k]))pack.add(i).add(j).add(k);
      }
    }
  }
  return {pairs,held,heldPct:pct(held,pairs),lane:lane.size,pack:pack.size,packPct:pct(pack.size,entries.length)};
}
function gate(f,r,stationary,x0,y0,mid){
  const used=Uint8Array.from(f.x,(x,i)=>+(sq(x,f.y[i])<=r*r));
  const excluded=used.reduce((a,b)=>a+b,0),entries=[];
  return {
    tick(k,px,py,own){
      if(stationary)px=py=0;
      for(let i=0;i<f.count;i++){
        if(used[i]||f.knockdown[i]>=0)continue;
        const x=f.x[i]-px,y=f.y[i]-py;
        if(sq(x,y)>r*r)continue;
        used[i]=1;entries.push({i,t:k/hz,bearing:Math.atan2(y,x),own:own[i]});
      }
    },
    stats(){
      const {bins,...short}=timings(entries,1);
      const {bins:b,...moving}=timings(entries.filter(x=>x.own>=2));
      const kept=entries.filter(e=>e.t>=first&&e.t<seconds);
      let pairs=0,near=0,simultaneous=0,together=0;
      for(let j=0;j<kept.length;j++){
        const a=kept[j];
        for(let k=0;k<j;k++){
          const b=kept[k];
          const local=sq(x0[a.i]-x0[b.i],y0[a.i]-y0[b.i])<=9;
          pairs++;if(local)near++;
          if(a.t-b.t<=2){simultaneous++;if(local)together++}
        }
      }
      let maxGap=0,previous=first;
      for(const entry of kept){maxGap=Math.max(maxGap,entry.t-previous);previous=entry.t}
      maxGap=Math.max(maxGap,seconds-previous);
      return {excluded,maxGap,cohort:cohorts(kept,x0,y0,mid),empty1s:bins.filter(n=>!n).length,low1s:bins.filter(n=>n<=2).length,localPairPct:pct(near,pairs),simultaneousLocalPct:pct(together,simultaneous),
        neighbourSyncPct:pct(together,near),overallSyncPct:pct(simultaneous,pairs),early:entries.filter(v=>v.t<first).length,
        ...timings(entries),countToEnd:entries.length,oneSecond:{cv:short.cv,allan:short.allan,peakToMean:short.peakToMean},
        active:{n:moving.total,cv:moving.cv,allan:moving.allan,peakToMean:moving.peakToMean}};
    }
  };
}
function speedSummary(a){
  a.sort((x,y)=>x-y);
  return {n:a.length,mean:avg(a),sd:Math.sqrt(variance(a)),p10:q(a,.10),p50:q(a,.5),p90:q(a,.9),p99:q(a,.99),max:a.at(-1)??null,
    fast:pct(a.filter(x=>x>=1.2).length,a.length)};
}
function freeMask(f,bins,next,clear){
  clear.fill(1);bins.fill(-1);
  for(let i=0;i<n;i++){
    const x=f.x[i],y=f.y[i],h=key(x,y);
    for(const off of neighbours)for(let j=bins[h+off];j>=0;j=next[j]){
      if(sq(x-f.x[j],y-f.y[j])<1.8**2)clear[i]=clear[j]=0;
    }
    next[i]=bins[h];bins[h]=i;
  }
}
function opening(f){
  const isolated=new Uint8Array(n),busy=new Uint8Array(n),eligible=new Uint8Array(n);
  const bins=new Int32Array(cols*cols).fill(-1),next=new Int32Array(n);
  const ox=f.x.slice(),oy=f.y.slice(),lastX=ox.slice(),lastY=oy.slice();
  const speed=[],out=[],groups=[],approach=[],sprint=[],moving=[];
  const free=[],freeIn=[],streak=new Uint8Array(n),runner=new Uint8Array(n),freeRunner=new Uint8Array(n);
  const alone=new Uint8Array(n),prior=new Uint8Array(n);
  let outliers=0,outrun=0;
  for(let i=0;i<n;i++){
    const x=ox[i],y=oy[i],key0=key(x,y);
    const d2=sq(x,y);
    eligible[i]=+(d2>=11**2&&d2<=44**2&&!district.some(b=>margin(x,y,b)<.7));
    for(const sign of neighbours)for(let j=bins[key0+sign];j>=0;j=next[j]){
      if(sq(x-ox[j],y-oy[j])<1.8**2){busy[i]++;busy[j]++}
    }
    next[i]=bins[key0];bins[key0]=i;
  }
  for(let i=0;i<n;i++)if(eligible[i]&&!busy[i]){outliers++;isolated[i]=1}
  return {
    tick(k,px,py){
      if(k%hz||k>15*hz)return;
      freeMask(f,bins,next,alone);
      for(let i=0;i<n;i++){
        if(!eligible[i])continue;
        const x=f.x[i],y=f.y[i],v=Math.sqrt(sq(x-lastX[i],y-lastY[i]));
        const gain=Math.sqrt(sq(lastX[i]-px,lastY[i]-py))-Math.sqrt(sq(x-px,y-py));
        lastX[i]=x;lastY[i]=y;
        if(f.knockdown[i]>=0){streak[i]=0;continue}
        if(k>2*hz){
          speed.push(v);
          if(isolated[i])out.push(v);
          if(busy[i]>=6)groups.push(v);
          approach.push(gain);
          if(alone[i]&&prior[i]){
            free.push(v);freeIn.push(gain);
            if(gain>=1.2)freeRunner[i]=1;
          }
          streak[i]=gain>=1.2?streak[i]+1:0;
          if(streak[i]>=2)runner[i]=1;
        }
        if(k===5*hz){
          const v5=Math.sqrt(sq(x-ox[i],y-oy[i]))/5;moving.push(v5);
          if(isolated[i]){sprint.push(v5);if(v5>=1)outrun++}
        }
      }
      prior.set(alone);
    },
    stats:()=>({interior:eligible.reduce((a,b)=>a+b,0),outliers,outrun,one:speedSummary(speed),alone:speedSummary(out),dense:speedSummary(groups),
      five:speedSummary(moving),isolatedFive:speedSummary(sprint),approach:speedSummary(approach),
      clear:speedSummary(free),clearIn:speedSummary(freeIn),clearRunners:freeRunner.reduce((a,b)=>a+b,0),
      runners:runner.reduce((a,b)=>a+b,0)})
  };
}
let assets;
let packed;
// Opt in only. Override the second network after reset, before the first
// sensory update. Keep one immutable checkpoint for a whole command.
async function packDiagnostic(f){
  const model=process.env.PACK_MODEL;
  if(!model)return;
  assert.ok(model==='zero'||model==='pack-a','Expected PACK_MODEL=zero or PACK_MODEL=pack-a');
  assert.ok(f.waves?.net,'The optional pack network needs a waves layout');
  const {weights}=f.waves.net;
  assert.equal(weights.length,189);
  let iter;
  if(model==='zero')f.waves.net.weights.set(new Float32Array(weights.length));
  else{
    packed??=JSON.parse(await readFile(new URL('pack-a.json',dir),'utf8'));
    assert.ok(Array.isArray(packed.weights)&&packed.weights.length===189&&packed.weights.every(Number.isFinite));
    iter=packed.iter;
    f.waves.net.weights.set(packed.weights);
  }
  assert.ok(weights.every(Number.isFinite)&&weights.some(x=>x!==0)===(model!=='zero'));
  return {model,iter,parameters:weights.length,checkpoint:stamp(weights),steering:stamp(f.swarm.net.weights),
    start:stamp(f.x,f.y,f.rig,f.radius,f.yaw,f.phase,f.waves.drive,f.waves.runner,f.waves.pace)};
}

function pressureProbe(f){
  const x=f.x.slice(),y=f.y.slice();
  let seen=0,slow=0,pressed=0,advance=0,near=0,seconds=0;
  return {
    tick(k,px,py){
      if(k%hz)return;
      if(k>first*hz){
        seconds++;
        for(let i=0;i<n;i++){
          if(f.knockdown[i]>=0)continue;
          const a=f.x[i],b=f.y[i],d=sq(a-px,b-py);
          if(d<=16){near++;continue}
          if(d>32**2)continue;
          seen++;
          if(sq(a-x[i],b-y[i])<.1**2)slow++;
          if(f.contacts.compression[i]>.06)pressed++;
          advance+=Math.sqrt(sq(x[i]-px,y[i]-py))-Math.sqrt(d);
        }
      }
      x.set(f.x);y.set(f.y);
    },
    get:()=>({seen,slowPct:pct(slow,seen),compressedPct:pct(pressed,seen),advance:advance/(seen||1),within4:near/seconds})
  };
}
async function readReplay(){
  if(!assets)assets=(async()=>{
    const buf=await readFile(pilotFile);
    const trace=new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4);
    const {crowdGeometry}=await import('../scripts/crowd-geometry.mjs');
    const stride=(await crowdGeometry()).map(r=>r.loop.distance);
    assert.equal(trace.length,width*(seconds*hz+1));assert.ok(trace.every(Number.isFinite));
    return {trace,stride};
  })();
  return assets;
}
// Angular control. Keep each initial distance, motion traits and rig. Sweep
// the same occupied map once, rejecting a rotation if it would violate the
// original boundary, wall or body clearance. Never move anyone after t=0.
function scatterAngles(f,seed){
  const {x,y,radius,count,half}=f;
  let state=(seed^0xb801e331)>>>0;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const cells=Array.from({length:cols*cols},()=>new Set());
  const order=Array.from({length:count},(_,i)=>i);
  for(let i=0;i<count;i++)cells[key(x[i],y[i])].add(i);
  for(let i=count-1;i>0;i--){
    const j=Math.floor(rand()*(i+1));[order[i],order[j]]=[order[j],order[i]];
  }
  let unchanged=0,maxError=0;
  for(const i of order){
    const r=radius[i],d=Math.hypot(x[i],y[i]),cell=key(x[i],y[i]);
    cells[cell].delete(i);
    let ok=false;
    place:for(let j=0;j<256;j++){
      const t=rand()*2*Math.PI,a=Math.fround(d*Math.cos(t)),b=Math.fround(d*Math.sin(t));
      if(Math.max(Math.abs(a),Math.abs(b))>half-1||district.some(w=>margin(a,b,w)<r+.10))continue;
      const h=key(a,b);
      for(const off of neighbours)for(const k of cells[h+off])if(sq(a-x[k],b-y[k])<(r+radius[k]+.046)**2)continue place;
      x[i]=a;y[i]=b;ok=true;break;
    }
    cells[key(x[i],y[i])].add(i);
    if(!ok)unchanged++;
    maxError=Math.max(maxError,Math.abs(d-Math.hypot(x[i],y[i])));
  }
  assert.ok(maxError<1e-5&&unchanged<=count*.01);
  return {unchanged,maxError};
}
export async function measureWaves(seed,organic=false,layoutOnly=false,half=50){
  assert.ok([false,true,'placed','scatter'].includes(organic));
  const placed=organic==='placed';
  const scatter=organic==='scatter';
  const f=flow(seed,organic===true||scatter,half),arm=placed?'placed':scatter?'scatter':organic?'organic':'ring';
  const rotation=scatter?scatterAngles(f,seed):undefined;
  assert.equal(f.half,half);
  if(placed){
    // Matched geometry-only intervention *before* the first decision.
    // Nothing else changes in the original controller, RNG or contacts.
    const positions=flow(seed,true,half);
    assert.deepEqual(f.rig,positions.rig);
    assert.deepEqual(f.radius,positions.radius);
    assert.equal(f.swarm.net.weights.length,positions.swarm.net.weights.length);
    assert.deepEqual(f.swarm.net.weights,positions.swarm.net.weights);
    f.x.set(positions.x);f.y.set(positions.y);
  }
  const layout=measureLayout(f);
  assert.ok(Math.min(layout.gap,layout.wall,layout.edge)>=-.0001);
  if(organic){
    const old=flow(seed,false,half);
    assert.ok(f.x.some((x,i)=>x!==old.x[i]),'Organic layout is not available');
    assert.deepEqual(f.rig,old.rig,'Different cast ordering');
  }
  const pack=await packDiagnostic(f);
  const result={seed,arm,organic:!!organic,half,rotation,pack,layout};
  if(layoutOnly)return result;
  const {trace,stride}=await readReplay();f.stride.set(stride);
  if(pack)pack.replay=stamp(trace,f.stride);
  const probe=pack&&pressureProbe(f);
  const near=Array.from({length:nearCount},(_,i)=>({x:0,y:0,radius:i===10||i===4?.65:.40}));
  const falls=new Knockdowns(f);
  const ox=f.x.slice(),oy=f.y.slice();
  const mid={},speed=opening(f),gates={fixed10:gate(f,10,true,ox,oy,mid)};
  for(const r of [4,5,6,7,10,12])gates['m'+r]=gate(f,r,false,ox,oy,mid);
  const own=new Float32Array(n),x=f.x.slice(),y=f.y.slice();
  let startGap=Infinity;
  for(let j=0;j<nearCount;j++)for(let i=0;i<n;i++){
    startGap=Math.min(startGap,Math.sqrt(sq(x[i]-trace[2+2*j],y[i]-trace[3+2*j]))-f.radius[i]-near[j].radius);
  }
  if(startGap< -1e-5&&process.env.WAVES_REPORT_ONLY){
    console.error('Reset failed',seed,startGap);process.exitCode=1;
  }else assert.ok(startGap>=-1e-5,'Near overlap at reset');
  for(let k=1;k<=seconds*hz;k++){
    const at=k*width,px=trace[at],py=trace[at+1];
    for(let i=0;i<nearCount;i++){
      near[i].x=trace[at+2+i*2];near[i].y=trace[at+3+i*2];
    }
    f.step(1/hz,px,py,near);
    if(k===10*hz){mid.x=f.x.slice();mid.y=f.y.slice()}
    // Freeze pilot for this tick when measuring each walker's own progress.
    for(let i=0;i<n;i++){
      own[i]+=Math.sqrt(sq(x[i]-px,y[i]-py))-Math.sqrt(sq(f.x[i]-px,f.y[i]-py));
    }
    x.set(f.x);y.set(f.y);
    speed.tick(k,px,py);
    probe?.tick(k,px,py);
    for(const g of Object.values(gates))g.tick(k,px,py,own);
  }
  assert.ok(x.every(Number.isFinite)&&y.every(Number.isFinite));
  if(pack)assert.equal(stamp(f.waves.net.weights),pack.checkpoint);
  return {...result,startGap,falls:falls.total,crowd:probe?.get(),speed:speed.stats(),
    gates:Object.fromEntries(Object.entries(gates).map(([key,g])=>[key,g.stats()]))};
}
const mode=process.argv[2]??'both';
if(import.meta.url===pathToFileURL(process.argv[1]||'').href&&mode!=='pilot'){
  assert.ok(['ring','organic','placed','scatter','both','all'].includes(mode));
  const only=process.argv.includes('--layout');
  const half=Number(process.argv.find(a=>a.startsWith('--half='))?.split('=')[1]??50);
  const cases=process.argv.find(a=>a.startsWith('--seeds='))?.split('=')[1].split(',').map(Number)??seeds;
  assert.ok(new Set(cases).size===cases.length&&cases.every(s=>Number.isSafeInteger(s)&&s>=0));
  const groups={ring:[false],organic:[true],placed:['placed'],scatter:['scatter'],both:[false,true],all:[false,'placed',true]};
  for(const seed of cases)for(const organic of groups[mode]){
    console.log(json(await measureWaves(seed,organic,only,half)));
  }
}

// Compare time bins after allowing for each run's total and a common pilot
// profile. Descriptive diagnostics only. Counts from the same chase are
// dependent, so neither a Pearson p-value nor a Poisson CI is appropriate.
export function measureBursts(rows){
  assert.ok(rows.length>1&&rows.every(row=>row.length===rows[0].length));
  const n=rows.length,w=rows[0].length;
  assert.ok(w>1&&rows.every(row=>row.every(x=>Number.isFinite(x)&&x>=0)&&avg(row)>0));
  const norm=rows.map(row=>{const m=avg(row);return row.map(x=>x/m)});
  let between=0,within=0,drift=0,chi=0,occupied=0;
  const total=rows.reduce((u,row)=>u+avg(row),0),prev=new Array(n).fill(0);
  for(let i=0;i<w;i++){
    const share=rows.reduce((v,row)=>v+row[i],0)/total;
    if(share>0)occupied++;
    const p=avg(norm.map(row=>row[i]));
    between+=(p-1)**2;
    for(let j=0;j<n;j++){
      const dist=norm[j][i]-p,expected=avg(rows[j])*share;
      if(expected>0)chi+=(rows[j][i]-expected)**2/expected;
      if(i>0)drift+=(dist-prev[j])**2;
      within+=dist*dist;prev[j]=dist;
    }
  }
  return {rawCV:avg(norm.map(a=>Math.sqrt(variance(a)))),commonCV:Math.sqrt(between/w),
    residualCV:Math.sqrt(within/(w*(n-1))),change:Math.sqrt(drift/(2*(w-1)*(n-1))),
    dispersion:occupied<=1?null:chi/((n-1)*(occupied-1))};
}

export function summarizeWaves(rows){
  assert.ok(rows.length>=2&&new Set(rows.map(r=>r.seed)).size===rows.length&&rows.every(r=>r.organic===rows[0].organic&&r.arm===rows[0].arm&&r.half===rows[0].half));
  assert.ok(rows.every(r=>r.pack?.checkpoint===rows[0].pack?.checkpoint&&r.pack?.replay===rows[0].pack?.replay));
  const field=(get,keys)=>Object.fromEntries(keys.map(k=>[k,avg(rows.map(r=>get(r)[k]))]));
  const summary={arm:rows[0].arm,organic:rows[0].organic,half:rows[0].half,seeds:rows.map(r=>r.seed),layout:field(r=>r.layout,
    ['dispersion','withinBand','empty','sparse','clear2Pct','clear3Pct','inside','loneInterior','isolated','mean','p10','p90']),
    commonSpeedReference:measureBursts(rows.map(r=>r.layout.radialBins))};
  if(rows[0].pack)summary.model=rows[0].pack.model;
  if(rows[0].layout.whole)summary.whole=field(r=>r.layout.whole,['mean','dispersion','emptyPct','clear2Pct','clear3Pct']);
  if(!rows[0].gates)return summary;
  if(rows[0].crowd)summary.crowd={...field(r=>r.crowd,['slowPct','compressedPct','advance','within4']),falls:avg(rows.map(r=>r.falls))};
  summary.runners=field(r=>r.speed,['outliers','outrun','runners','clearRunners']);
  for(const key of ['one','approach','clear','clearIn']){
    const valid=rows.filter(r=>r.speed[key].n>0);
    summary[key]=valid.length?{seeds:valid.length,...Object.fromEntries(['n','mean','sd','p90','p99','fast'].map(k=>[k,avg(valid.map(r=>r.speed[key][k]))]))}:null;
  }
  for(const key of Object.keys(rows[0].gates)){
    summary[key]={...field(r=>r.gates[key],['total','maxGap','empty1s','low1s','peakToMean','sameSectorPct','neighbourSyncPct','simultaneousLocalPct','overallSyncPct']),
      ...measureBursts(rows.map(r=>r.gates[key].bins))};
    if(rows[0].gates[key].cohort)summary[key].cohort=field(r=>r.gates[key].cohort,['pack','packPct','lane','heldPct']);
  }
  return summary;
}

// Pair by seed and randomly thin each larger set to the smaller number of
// arrivals in that pair. The resulting residual variance has a closed form.
// This diagnostic holds the time profile fixed and adds only sampling noise.
export function equalCounts(a,b,key='m4'){
  const pairs=a.map(r=>[r,b.find(s=>s.seed===r.seed)]);
  assert.ok(a.length===b.length&&pairs.every(([,r])=>!!r));
  const targets=pairs.map(p=>Math.min(...p.map(r=>r.gates[key].total)));
  assert.ok(targets.every(x=>x>1));
  const rms=[0,1].map(i=>{
    const rows=pairs.map(p=>p[i].gates[key].bins);
    const noise=avg(rows.map((bins,j)=>{
      const t=pairs[j][i].gates[key].total,k=targets[j];
      assert.equal(bins.reduce((u,v)=>u+v,0),t);
      // Var(N_bin) under sampling without replacement, in normalized units.
      return avg(bins.map(n=>bins.length**2*(t-k)/(k*(t-1))*(n/t)*(1-n/t)));
    }));
    return Math.sqrt(measureBursts(rows).residualCV**2+noise);
  });
  return {targets,rms};
}

// The control and candidate must differ only in their 189 pack parameters.
// Raise on a changed pilot, cast, start, model or mismatched set of seeds.
export function comparePacks(control,candidate){
  const before=summarizeWaves(control),after=summarizeWaves(candidate);
  assert.equal(before.model,'zero');assert.equal(after.model,'pack-a');
  assert.equal(control.length,candidate.length);
  const pairs=control.map(a=>[a,candidate.find(b=>a.seed===b.seed)]);
  for(const [a,b] of pairs){
    assert.ok(b);
    for(const k of ['half','arm','layout','startGap'])assert.deepEqual(a[k],b[k],k);
    for(const k of ['parameters','replay','steering','start'])assert.equal(a.pack[k],b.pack[k],k);
    assert.notEqual(a.pack.checkpoint,b.pack.checkpoint);
  }
  const delta=get=>{
    const d=pairs.map(([a,b])=>get(b)-get(a));
    return {mean:avg(d),increased:d.filter(x=>x>0).length,decreased:d.filter(x=>x<0).length};
  };
  const differences={runners:delta(r=>r.speed.runners),falls:delta(r=>r.falls)};
  for(const key of ['m4','m6','m10','fixed10']){
    differences[key]={total:delta(r=>r.gates[key].total),gap:delta(r=>r.gates[key].maxGap),
      pack:delta(r=>r.gates[key].cohort.pack),packPct:delta(r=>r.gates[key].cohort.packPct),
      equalized:equalCounts(control,candidate,key).rms};
  }
  return {before,after,differences};
}
assert.equal(measureBursts([[2,1,2],[4,2,4]]).residualCV,0);
assert.ok(measureBursts([[1,3,1],[3,1,1]]).residualCV>.5);
{
  const entries=[0,1,2].map(i=>({i,own:2,t:15+i,bearing:i?3.1:-3.1}));
  const x=[0,1,2],y=[0,0,0];
  assert.equal(cohorts(entries,x,y,{x,y}).pack,3);
  assert.equal(cohorts(entries,x,y,{x:[0,2,4],y}).pack,0);
  entries[2].own=1.99;
  assert.equal(cohorts(entries,x,y,{x,y}).pack,0);
  const fixture=n=>[1,2].map(seed=>({seed,gates:{m4:{total:n*2,bins:[n,n]}}}));
  assert.deepEqual(equalCounts(fixture(2),fixture(1)).rms,[Math.sqrt(1/3),0]);
}
