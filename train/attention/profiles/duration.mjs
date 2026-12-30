// Follow each matched crowd for 40 s. A fresh start is a unit of replication.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {crowd,rng,N} from './trial.mjs';
import {attachAttention} from '../../../web/src/crowdAttention.ts';
import {weights,seeds} from './weights.mjs';

const scenes=['stationary','crossing','screened'];
const arms=['silent','burst','repeat','trail','handoff','spaced','stretched'];
const times=[2,6.4,8.8,10.4,14.4,16.8,20,24,30,40];
const order=new Map(times.map((s,j)=>[Math.round(s*20),j]));
function run(seed,model,scene,arm){
  const rand=rng(seed*139487+400),side=seed%2?1:-1;
  const blocks=scene==='screened'?[{x:10,y:-side*7.4,w:.8,d:11.6}]:[];
  const f=crowd(N,seed,blocks),a=attachAttention(f,model,seed);
  const sight=f.swarm.flock;
  const ex=1+2*rand(),ey=side*(6.1+1.7*rand()),length=8+2*rand();
  const noise=()=>rand()+rand()+rand()-1.5;
  for(let i=0;i<N;i++){
    f.adopt(i,(i%8-3.5)*1.36+.10*noise(),(Math.floor(i/8)-2.5)*1.36+.10*noise(),
      0,0,(rand()-.5)*.6,rand());
  }
  const ty=t=>scene==='stationary'?0:-side*Math.max(0,Math.min(9.6,(t*.05-4)*1.6));
  const marks=[];
  let pulses=0,received=0;
  for(let tick=0;tick<=800;tick++){
    if(order.has(tick)){
      const dist=Array.from(f.x,(x,i)=>Math.hypot(x-13,f.y[i]-ty(tick)));
      assert(dist.every(Number.isFinite));
      const seen=sight.seen.reduce((s,z)=>s+z,0),active=a.focus.reduce((s,z)=>s+(z!==0),0);
      const memory=sight.confidence.reduce((s,z)=>s+(z>0),0);
      if(tick>=336)assert.equal(active,0);
      marks.push({dist,seen,active,memory});
    }
    if(tick===800)break;
    const k=(tick-40)/8,slow=arm==='spaced'||arm==='stretched';
    if(arm!=='silent'&&k>=0&&k<=30&&Number.isInteger(k)&&
      (arm!=='burst'||k<=10)&&(!slow||k%3===0)){
      const pos=arm==='repeat'?Math.min(k,10):arm==='stretched'?k/3:k;
      const x=ex+length*(1-pos/10);
      const key=arm==='handoff'?1+Math.max(0,Math.floor((k-1)/10)):1;
      received+=a.emit({x,y:ey,key,level:.98,radius:36});
      pulses++;
    }
    f.step(.05,13,ty(tick+1));
  }
  assert.equal(pulses,arm==='silent'?0:['burst','spaced','stretched'].includes(arm)?11:31);
  return {marks,received,pulses};
}

const columns=['seen','active','memory','meanRange','extraMetres','twoBehind','fiveBehind','withinFive','withinDelta'];
function summarise(control,arm){
  assert.deepEqual(control.marks[0],arm.marks[0]);
  return arm.marks.map(({dist,seen,active,memory},t)=>{
    const ref=control.marks[t].dist,gap=dist.map((d,i)=>d-ref[i]);
    const sum=v=>v.reduce((a,b)=>a+b,0);
    const close=v=>v.filter(d=>d<=5).length;
    return [seen,active,memory,+sum(dist).toFixed(5),+sum(gap).toFixed(5),
      gap.filter(z=>z>=2).length,gap.filter(z=>z>=5).length,close(dist),close(dist)-close(ref)];
  });
}
const [folder,fit,first='73001',count='96']=process.argv.slice(2);
assert(folder&&seeds.includes(+fit));
const model=weights(+fit),results={columns,times,arms,scenes,fit:+fit,runs:[]};
for(let i=0;i<+count;i++){
  const seed=+first+i,rows={seed};
  for(const scene of scenes){
    const base=run(seed,model,scene,'silent');
    rows[scene]={};
    let common;
    for(const arm of arms){
      const trial=arm==='silent'?base:run(seed,model,scene,arm);
      if(arm==='burst')common=trial.marks[1];
      if(['repeat','trail','handoff'].includes(arm))assert.deepEqual(common,trial.marks[1]);
      rows[scene][arm]={received:trial.received,rows:summarise(base,trial)};
    }
  }
  results.runs.push(rows);
  if(i%12===0)console.log(fit,seed,'finished');
}
mkdirSync(folder,{recursive:true});
writeFileSync(join(folder,fit+'.json'),JSON.stringify(results)+'\n');
