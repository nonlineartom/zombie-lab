// Fit a recursive map of steering requests to velocity and heading. All
// transitions call the runtime predictor with its own previous predictions.
// From web/ run node training/travel-fit.mjs; --test evaluates frozen rows.
import {readFile,writeFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {resources,makeTrial} from './evaluate.mjs';
import {travel} from '../src/travel.ts';
import {gait} from '../src/promotionWalk.ts';
const out=new URL('../../evidence/travel/',import.meta.url);
const source=new URL('../src/travel.ts',import.meta.url);
const info=JSON.parse(await readFile(new URL('sample.json',out)));
const buf=await readFile(new URL('sample.f32',out));
const data=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
const {rigs,horizon,dim,n,labels}=info;
assert.equal(data.length,rigs.length*n*horizon*dim);
const sub=3,h=info.dt/sub;
const a=1-Math.exp(-h*5.4),q=1-Math.exp(-h*6);
const wrap=angle=>angle>Math.PI ? angle-2*Math.PI : angle< -Math.PI ? angle+2*Math.PI : angle;
const f1=()=>new Float32Array(1);
const vx=f1(),vy=f1(),yaw=f1();
const stepL=6,prevX=new Float64Array(stepL),prevY=new Float64Array(stepL);
const from=(i,e)=>(i*n+e)*horizon*dim;

// A baked loop has its own pelvis orientation. Include the same circular
// mean for *both* models when scoring world-space facing. No new rollouts.
async function readGaits(){
  const w=await makeTrial(...await resources()),b=w.binding();
  const d=await readFile(new URL('../public/crowd-walk.bin',import.meta.url));
  const p=new Float32Array(d.buffer,d.byteOffset,d.length/4);
  const [version,count,length,dt]=p;
  assert.ok(version===1&&count===b.names.length&&p.length===4+7*count*length);
  const frames=Array.from({length},(_,i)=>{
    const j=4+7*count*i;
    return {t:i*dt,pos:p.subarray(j,j+3*count),rot:p.subarray(j+3*count,j+7*count)};
  });
  const offsets=b.rigs.map((r,i)=>{
    assert.equal(r.id,rigs[i].id);
    const l=gait(r,b.rigs[i+1]?.root??count,b,frames);
    let u=0,v=0;
    for(let k=l.start;k<l.end;k++){
      const j=r.root*4,rq=frames[k].rot,w=rq[j],x=rq[j+1],y=rq[j+2],z=rq[j+3];
      const a=Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z));
      u+=Math.cos(a);v+=Math.sin(a);
    }
    return {yaw:Math.atan2(v,u),dx:l.dx/l.distance,dy:l.dy/l.distance};
  });
  w.dispose();
  return offsets;
}
const loops=await readGaits(),baked=loops.map(r=>r.yaw);
function clear(){vx[0]=vy[0]=yaw[0]=0}
function reference(ux,uy,speed){
  vx[0]+=(ux*speed-vx[0])*a;vy[0]+=(uy*speed-vy[0])*a;
  if(vx[0]*vx[0]+vy[0]*vy[0]>.06*.06)
    yaw[0]=wrap(yaw[0]+wrap(Math.atan2(vy[0],vx[0])-yaw[0])*q);
}

function loss(r,row,split){
  let score=0,total=0;
  const {i,pace}=r;
  // A robust path term, recent displacement and heading. Only fit while
  // the physical rig is up. Held-out evaluation also reports all failures.
  for(let e=split[0];e<split[1];e++){
    let x=0,y=0;
    clear();
    for(let t=0,j=from(i,e);t<horizon;t++,j+=dim){
      if(!data[j+7])break;
      const u=data[j+1],v=data[j+2],speed=data[j];
      for(let k=0;k<sub;k++){
        travel(i,h,u,v,speed,yaw,vx,vy,0,false,row);
        x+=vx[0]*h;y+=vy[0]*h;
      }
      const dx=(x-data[j+4])/pace,dy=(y-data[j+5])/pace;
      const head=wrap(yaw[0]+baked[i]-data[j+6]);
      score+=Math.sqrt(.05+dx*dx+dy*dy)-.2236068+.7*(Math.sqrt(.01+head*head)-.1);
      const b=t%stepL;
      if(t>=stepL){
        const ex=dx-prevX[b],ey=dy-prevY[b];
        score+=1.45*(Math.sqrt(.01+ex*ex+ey*ey)-.1);
      }
      prevX[b]=dx;prevY[b]=dy;total++;
    }
  }
  assert.ok(total>0);
  return score/total;
}

// First fit the six-parameter nested model, then allow pace-dependent
// drift, turn drag, reduced speed in turns and lead. Both use the same data.
const lo=[0,0,.4,0,-.9,-.9,-.55,.06,0,.06,0,-.4];
const hi=[0,0,1.6,1.6,.9,.9,.55,1.6,.8,1.6,1.5,1.15];
const step=[0,0,.12,.25,.15,.2,.08,.14,.1,.12,.22,.28];
const simple=[2,3,4,6,7,9];
const rich=[2,3,4,5,6,7,8,9,10,11];
const round=x=>Number(x.toFixed(6));
function fit(r,ids,start){
  let row=start.slice();
  const evaluate=w=>loss(r,w,info.train);
  let best=evaluate(row);
  // Deterministic coordinate search with a combined line step. Keep each
  // iterate inside physical guardrails, particularly when effort is zero.
  const clip=(k,v)=>Math.min(hi[k],Math.max(lo[k],v));
  for(let it=0;it<23;it++){
    const scale=Math.pow(.79,it),begin=row.slice();
    for(const k of ids){
      const c=row[k],s=step[k]*scale;
      let next=c;
      for(const sign of [1,-1]){
        row[k]=clip(k,c+sign*s);
        if(row[k]===c)continue;
        const score=evaluate(row);
        if(score<best){best=score;next=row[k]}
      }
      row[k]=next;
    }
    const combo=row.slice();
    for(const k of ids)combo[k]=clip(k,row[k]+(row[k]-begin[k]));
    const score=evaluate(combo);
    if(score<best){best=score;row=combo}
  }
  row=row.map(round);
  return {row,train:round(evaluate(row)),validation:round(loss(r,row,info.validation))};
}
const test=process.argv.includes('--test');
if(!test){
  const models=[];
  for(const r of rigs){
    const small=fit(r,simple,[r.pace,r.top,1,.8,0,0,0,.35,0,.23,0,0]);
    const full=fit(r,rich,small.row);
    models.push({id:r.id,small,full});
    console.log(r.id,small.validation,full.validation,full.row.join(' '));
  }
  const mean=name=>models.reduce((acc,m)=>acc+m[name].validation,0)/models.length;
  const select=mean('full')<mean('small')?'full':'small';
  const validation={small:round(mean('small')),full:round(mean('full')),select};
  await writeFile(new URL('fit.json',out),JSON.stringify({loops,validation,models},null,2)+'\n');
  console.log('mean validation loss',mean('small'),mean('full'),'selected',select);
  const body=models.map(m=>'  ['+m[select].row.join(',')+'], // '+m.id);
  const prior=await readFile(source,'utf8');
  const edit=prior.replace(/(  \/\/ travel-fit begin\n)[\s\S]*?(  \/\/ travel-fit end)/,(_,a,b)=>a+body.join('\n')+'\n'+b);
  assert.ok(edit.includes(body.at(-1)));
  if(prior!==edit)await writeFile(source,edit);
}
// Re-import after emission so an initial fit is scored using the new rows.
const {travel:predict}=await import('../src/travel.ts?frozen');

function metrics(r,e,learned){
  const k0=from(r.i,e);
  const result={pathM:0,finalM:0,headingDeg:0,velocityMps:0,speedMps:0,actualM:0,predictedM:0,loopResidualMps:0};
  const loop=loops[r.i];
  const px=new Float64Array(horizon),py=new Float64Array(horizon);
  clear();
  let x=0,y=0,up=true;
  for(let t=0,j=k0;t<horizon;t++,j+=dim){
    const cmd=data[j],u=data[j+1],v=data[j+2];
    if(!data[j+7])up=false;
    for(let k=0;k<sub;k++){
      if(learned)predict(r.i,h,u,v,cmd,yaw,vx,vy,0);
      else reference(u,v,cmd);
      x+=vx[0]*h;y+=vy[0]*h;
      // The renderer subtracts each loop's translation before instancing.
      // Measure the mismatch to the root translation we put back at the
      // chosen stride rate. This is a proxy, not a foot contact measurement.
      const c=Math.cos(yaw[0]),s=Math.sin(yaw[0]),speed=Math.hypot(vx[0],vy[0]);
      const rate=speed>.06?speed:0;
      const dx=(loop.dx*c-loop.dy*s)*rate,dy=(loop.dy*c+loop.dx*s)*rate;
      result.loopResidualMps+=Math.hypot(vx[0]-dx,vy[0]-dy)/(horizon*sub);
    }
    px[t]=x;py[t]=y;
    result.finalM=Math.hypot(x-data[j+4],y-data[j+5]);
    result.pathM+=result.finalM/horizon;
    result.headingDeg+=Math.abs(wrap(yaw[0]+baked[r.i]-data[j+6]))*180/Math.PI/horizon;
    if(t>=stepL){
      const prev=j-stepL*dim,seconds=stepL*info.dt;
      const dx=(data[j+4]-data[prev+4])/seconds,dy=(data[j+5]-data[prev+5])/seconds;
      const qx=(x-px[t-stepL])/seconds,qy=(y-py[t-stepL])/seconds;
      result.velocityMps+=Math.hypot(dx-qx,dy-qy)/(horizon-stepL);
      result.speedMps+=Math.abs(Math.hypot(dx,dy)-Math.hypot(qx,qy))/(horizon-stepL);
    }
  }
  result.actualM=Math.hypot(data[k0+(horizon-1)*dim+4],data[k0+(horizon-1)*dim+5]);
  result.predictedM=Math.hypot(x,y);
  return {up,...result};
}
function summarize(records){
  const table={};
  const keys=Object.keys(records[0].reference).filter(k=>k!=='up');
  for(const type of ['reference','travel']){
    const row=table[type]={};
    for(const key of keys){
      const values=records.map(r=>r[type][key]).sort((a,b)=>a-b);
      row[key]=round(values.reduce((s,x)=>s+x,0)/records.length);
      if(key==='pathM'||key==='finalM'){
        row[key+'Median']=round(values[Math.floor(values.length*.5)]);
        row[key+'P95']=round(values[Math.floor(values.length*.95)]);
      }
    }
  }
  const wins=records.filter(x=>x.travel.pathM<x.reference.pathM).length;
  return {n:records.length,wins,...table};
}
const split=test?'test':'validation';
const [start,end]=info[split];
const records=[];
for(const r of rigs)for(let e=start;e<end;e++){
  const reference=metrics(r,e,false),travel=metrics(r,e,true);
  records.push({id:r.id,e,kind:labels[e%labels.length],up:reference.up,reference,travel});
}
const report={
  split,all:summarize(records),alwaysUp:summarize(records.filter(r=>r.up)),
  byRig:Object.fromEntries(rigs.map(r=>[r.id,summarize(records.filter(x=>x.id===r.id))])),
  byKind:Object.fromEntries(labels.map(kind=>[kind,summarize(records.filter(x=>x.kind===kind))])),
};
await writeFile(new URL(split+'.json',out),JSON.stringify(report,null,2)+'\n');
console.log(split,report.all);
for(const [name,{n,wins,reference:b,travel:t}] of Object.entries({...report.byRig,...report.byKind})){
  console.log(name,(wins+'/'+n),...['pathM','finalM','headingDeg','velocityMps','speedMps'].map(k=>b[k].toFixed(3)+'→'+t[k].toFixed(3)));
}
