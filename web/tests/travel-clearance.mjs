// Every 30 Hz update in autopilot traces and two deliberately pinched
// ring tests. Only the latter moves the target through static exclusion disks.
// From web/: node tests/travel-clearance.mjs [--holdout]
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {WithoutPressure} from './travel-ablation.mjs';
import {district} from '../src/district.ts';
const out=new URL('../../evidence/travel/',import.meta.url);
const holdout=process.argv.includes('--holdout'),name=holdout?'actors-holdout':'actors';
const {seeds,ticks,hz,dim,radii}=JSON.parse(await readFile(new URL(name+'.json',out)));
const buf=await readFile(new URL(name+'.f32',out));
const trace=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
const dt=1/hz,total=1000,n=total-radii.length;
const round=x=>Number(x.toFixed(5));
assert.equal(trace.length,seeds.length*ticks*dim);
const prev=JSON.parse(await readFile(new URL('clearance-before.json',out)));
const report={total,steps:ticks,hz,legacy:[],before:[],learned:[]};
function trial(seed,ring,mode){
  const near=radii.map((radius,i)=>({
    x:1.95*Math.cos(i*2*Math.PI/radii.length),y:1.95*Math.sin(i*2*Math.PI/radii.length),radius
  }));
  const Flow=mode==='before'?WithoutPressure:CrowdFlow;
  const f=new Flow(n,seed,district,mode!=='legacy');
  const {x,y,radius}=f;
  const first=seeds.indexOf(seed)*ticks*dim;
  const prevX=x.slice(),prevY=y.slice(),prevDX=new Float32Array(n),prevDY=new Float32Array(n);
  const arrived=new Uint8Array(n);
  const digest=createHash('sha256');
  let hits=0,hard=0,peak=0,peakStep=0,load=0,clip=0,peakClip=0,samples=0,wall=0;
  let jitter=0,backtrack=0,speed=0,nearSteps=0,large=0;
  const times=[];
  for(let k=0;k<ticks;k++){
    const t=k*dt,j=first+k*dim;
    const px=ring?5*Math.sin(t*.47):trace[j],py=ring?4.1*Math.sin(t*.28):trace[j+1];
    if(!ring)for(let m=0;m<near.length;m++){
      near[m].x=trace[j+2+2*m];near[m].y=trace[j+3+2*m];
    }
    const start=performance.now();
    f.step(dt,px,py,near);
    if(k>=60)times.push(performance.now()-start);
    for(const a of [x,y,f.yaw,f.phase,f.speed,f.vx,f.vy])digest.update(a);
    for(let i=0;i<n;i++){
      const a=x[i],b=y[i],r=radius[i],dx=a-prevX[i],dy=b-prevY[i];
      const d2=(a-px)**2+(b-py)**2,ds2=dx*dx+dy*dy;
      if(d2<9)arrived[i]=1;
      if(ds2>peakStep)peakStep=ds2;
      if(ds2>.1*.1)large++;
      let close=false;
      for(let m=0;m<near.length;m++){
        const body=near[m],u=a-body.x,v=b-body.y;
        const rr=r+body.radius,sep=u*u+v*v;
        if(sep<(rr+.2)**2){
          close=true;
          const depth=rr-Math.sqrt(sep);
          if(depth>.001)hits++;
          if(depth>.01)hard++;
          load+=Math.max(0,depth);
          peak=Math.max(peak,depth);
        }
      }
      if(close){
        nearSteps++;
        for(const block of district){
          const tx=block.w*.5+r-Math.abs(block.x-a),ty=block.d*.5+r-Math.abs(block.y-b);
          wall=Math.max(wall,Math.min(tx,ty));
        }
        const penetration=r+.22-Math.sqrt(d2);
        if(penetration>.001)clip++;
        peakClip=Math.max(peakClip,penetration);
      }
      if(close||d2<36){
        samples++;
        speed+=Math.sqrt(ds2);
        const pdx=prevDX[i],pdy=prevDY[i],p2=pdx*pdx+pdy*pdy;
        jitter+=(dx-pdx)**2+(dy-pdy)**2;
        if(ds2>.005**2&&p2>.005**2&&dx*pdx+dy*pdy<-.5*Math.sqrt(ds2*p2))backtrack++;
      }
      prevX[i]=a;prevY[i]=b;prevDX[i]=dx;prevDY[i]=dy;
    }
  }
  const hash=digest.digest('hex');
  times.sort((a,b)=>a-b);
  const summary={seed,ring,hash,arrivals:arrived.reduce((s,x)=>s+x,0),nearSteps,hits,hard,
    depthSum:round(load),maxNearCm:round(peak*100),maxWallCm:round(wall*100),maxPlayerCm:round(peakClip*100),
    samples,meanSpeed:round(hz*speed/samples),maxStepCm:round(Math.sqrt(peakStep)*100),large,
    deltaMm:round(Math.sqrt(jitter/samples)*1000),backtrackPer1000:round(1000*backtrack/samples),
    p50Ms:round(times[Math.floor(.5*times.length)]),p95Ms:round(times[Math.floor(.95*times.length)])};
  assert.ok(!clip&&wall<.0001&&samples&&nearSteps);
  return summary;
}
for(const mode of ['legacy','before','learned'])for(const ring of holdout?[false]:[false,true])for(const seed of seeds){
  const recorded=prev.legacy.some(row=>row.seed===seed&&row.ring===ring);
  if(ring&&!recorded)continue;
  const record=trial(seed,ring,mode);
  if(recorded&&mode!=='learned'){
    const reference=prev[mode==='legacy'?'legacy':'learned'].find(row=>row.seed===seed&&row.ring===ring);
    assert.equal(record.hash,reference.hash);
  }
  report[mode].push(record);
  console.log(mode,seed,ring?'ring':'live',record.arrivals,record.hits,record.hard,
    record.depthSum,record.maxNearCm,record.maxStepCm,record.large,record.deltaMm,record.backtrackPer1000,record.p50Ms);
}
const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
const {before,learned}=report;
const file=new URL(holdout?'clearance-holdout.json':'clearance.json',out);
await writeFile(file,JSON.stringify(report,null,2)+'\n');
assert.ok(sum(learned,'hard')<.25*sum(before,'hard'));
assert.ok(sum(learned,'arrivals')>.90*sum(before,'arrivals'));
assert.ok(sum(learned,'deltaMm')<sum(before,'deltaMm'));
