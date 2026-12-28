// Deterministic crowd balance stress. A stationary target does not push through
// the crowd. A moving target runs through the same spawn at sprinting speed.
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {district} from '../src/district.ts';
import assert from 'node:assert/strict';
export function run(n=1000,duration=30,seed=7,mode='still',fast=true){
 const flow=new CrowdFlow(n,seed,district,true,fast),falls=new Knockdowns(flow);
 const times=[],byRig=Array(11).fill(0),dirs={},seen=new Set(),stats=[];
 let max=0,at=0,extreme=0,over20=0,big=0,maxJump=0;
 const ages=new Float32Array(n),x=flow.x.slice(),y=flow.y.slice();
 for(let step=1;step<=duration*30;step++){
    const t=step/30;
    const px=mode==='still'?0:10*Math.sin(.41*t),py=mode==='still'?0:2*Math.sin(.76*t);
    const before=performance.now();
    flow.step(1/30,px,py,[]);
    times.push(performance.now()-before);
    let down=0;
    if(falls.down>max){max=falls.down;at=t}
    for(let i=0;i<n;i++){
      const {impact,compression}=flow.contacts,age=flow.knockdown[i];
      extreme=Math.max(extreme,impact[i]);big=Math.max(big,compression[i]);
      if(compression[i]>.02)over20++;
      if(age>=0){
        down++;
        if(age===0){
          assert.ok(impact[i]>0||compression[i]>0);
          const dir=flow.knockSide[i];
          byRig[flow.rig[i]]++;dirs[dir]=(dirs[dir]||0)+1;seen.add(i);
          if(process.env.RECORD)console.error(JSON.stringify([t,i,flow.rig[i],flow.x[i],flow.y[i],impact[i],compression[i],dir,Math.hypot(px-flow.x[i],py-flow.y[i])]));
        }else assert.ok(ages[i]>=0);
        assert.equal(flow.mobility[i],0);
      }
      maxJump=Math.max(maxJump,Math.hypot(flow.x[i]-x[i],flow.y[i]-y[i]));
      x[i]=flow.x[i];y[i]=flow.y[i];ages[i]=age;
    }
    assert.equal(falls.down,down);
    if(step%90===0)stats.push([+t.toFixed(1),falls.down,falls.total]);
 }
 const mean=times.reduce((a,b)=>a+b,0)/times.length;
 times.sort((a,b)=>a-b);
 return {n,mode,seed,max,at,total:falls.total,unique:seen.size,byRig,dirs,extreme,big,over20,stats,mean,p95:times[Math.floor(times.length*.95)],maxJump};
}
for(const n of process.argv[2]?.split(',').map(Number)??[1000]){
 const seconds=Number(process.argv[3]??26),seed=Number(process.argv[4]??7);
 for(const mode of ['still','sprint']){
   const result=run(n,seconds,seed,mode);
   console.log(JSON.stringify(result));
   if(n===1000&&seconds===22&&seed===7){
     if(mode==='still')assert.equal(result.total,0,'Unforced falls in the stationary control');
     else assert.ok(result.unique>=10&&result.max>=3,'Impact falls disappeared');
     assert.equal(result.byRig[4],0,'Already-prone crawlers cannot fall again');
     assert.ok(result.maxJump<.40,'A contact moved an actor more than 40 cm in one tick');
   }
 }
}
