// node --no-wasm-tier-up tests/swarm-decisions.mjs
// Pass --stress to reproduce the separate pace-only collision failure.
// Reuse the exact 6,000 walker holdout. Each intervention lives in a fresh
// test worker, with its own model and complete feedback loop. No game edits.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Swarm} from '../src/swarm.ts';
import {SwarmNet} from '../src/swarmNet.ts';

const source=JSON.parse(readFileSync(new URL('../../evidence/swarm/flock-a.json',import.meta.url)));
assert.equal(source.id,'flock-a');assert.equal(source.weights.length,189);
const fields=['flank','leadRaw','lateral','social','pace'];
const vector=()=>fields.map(()=>0);
const show=(k,v)=>console.log(k,JSON.stringify(v,(_,x)=>typeof x==='number'?+x.toFixed(5):x));
const avg=(v,n)=>v.map(x=>x/Math.max(1,n));

if(!isMainThread){
  const {arm,constants}=workerData;
  const reset=Swarm.prototype.reset;
  const probe=new SwarmNet(source.weights),logs={},effects={};
  const summary=()=>({n:0,sum:vector(),sq:vector(),positive:vector(),saturated:vector()});
  function log(tag,y){
    const a=logs[tag]??=summary();
    a.n++;
    for(let j=0;j<5;j++){
      a.sum[j]+=y[j];a.sq[j]+=y[j]*y[j];
      if(y[j]>0)a.positive[j]++;
      if(Math.abs(y[j])>.95)a.saturated[j]++;
    }
  }
  // Do these responses vary with current inputs at fixed network history?
  // Perturb an independent copy only. No synthetic action reaches the crowd.
  function flip(tag,x,y,indices){
    const a=effects[tag]??={n:0,abs:vector()};
    probe.obs.set(x);
    for(const k of indices)probe.obs[k]*=-1;
    const alt=probe.run();a.n++;
    for(let j=0;j<5;j++){
      const d=y[j]-alt[j];
      a.abs[j]+=Math.abs(d);
    }
  }
  Swarm.prototype.reset=function(seed,flow){
    reset.call(this,seed,flow);
    const net=this.net;
    net.weights.set(source.weights);
    if(flow.count!==5989)return;
    const choose=this.choose.bind(this),act=net.run.bind(net);
    if(arm==='model'){
      this.choose=(i,s,v)=>{
        choose(i,s,v);
        const x=net.obs,y=net.action;
        const direct=x[3]>0,known=x[2]>-1;
        log('all',y);log(seed,y);log(direct?'seen':known?'memory':'search',y);
        log(this.routes.visible?'clear':'blocked',y);
        const sign=this.flock.bias[i]+.32*this.instinct[i]<0?-1:1;
        log(sign>0?'positiveBias':'negativeBias',y);
        if(direct&&Math.abs(x[5])>.2)log(x[5]>0?'towardPreference':'acrossPreference',y);
        if(logs.all.n%23===0){
          if(direct&&Math.abs(x[5])>.2)flip('targetSide',x,y,[5]);
          if(direct&&Math.abs(x[4])>.2)flip('targetRadial',x,y,[4]);
          flip('neighbourSide',x,y,[9,11]);flip('speedTrait',x,y,[13]);
          flip('priorAction',x,y,[15,16,17]);
        }
      };
    }else{
      const mu=Float32Array.from(constants[seed]);
      assert.equal(mu.length,5);
      // Hold raw outputs fixed before sidedness, smoothing, room, forecast,
      // traffic routing and confidence gates, which remain active in all arms.
      net.run=()=>{
        if(arm==='mean')return mu;
        const y=act();
        for(let j=0;j<5;j++)if(arm==='fixedPace'?j===4:arm==='paceOnly'?j<4:j!==2)y[j]=mu[j];
        return y;
      };
    }
  };
  // The scorer emits full measurements before its final contact checks.
  // Preserve rejected interventions as failed experiments, and let the
  // remaining arms run. An error in the original model always stops the test.
  let failed;
  try{await import('./swarm-behaviour.mjs')}
  catch(e){
    if(arm==='model'||e.code!=='ERR_ASSERTION'||
      !['More than 1 mm rigid proxy penetration','A settled body drifted over 1 mm'].includes(e.message))throw e;
    failed=e.message;
  }
  parentPort.postMessage({logs,effects,failed});
}else{
  const seeds=[2051,3204,4417],constants={};
  const run=arm=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{argv:['swarm','6000','30',seeds.join(',')],stdout:true,
      env:{...process.env,SWARM_MODEL:'flock-a',SWARM_CAPSULES:'1'},workerData:{arm,constants}});
    let info,output='';
    w.stdout.on('data',v=>output+=v);
    w.on('message',v=>info=v);w.on('error',fail);
    w.on('exit',code=>{
      try{
        assert.equal(code,0);
        const rows=output.trim().split('\n').map(s=>JSON.parse(s));
        assert.deepEqual(rows.map(r=>r.seed),seeds);
        if(info.failed){
          show(arm+' REJECTED',{reason:info.failed,physics:rows.map(r=>[r.seed,r.physics])});
          process.exitCode=1;
        }
        const metrics=rows.map(({movement:m,flock:f,pressure:p,paths:h,physics:b,capsules:c})=>
          [m.straightPct,f.groupedPct,m.progressMps,h.detourPct,p.leadMps,p.coveragePct,p.entrants,p.aheadEntrants,b.falls,b.cross,c.core]);
        show(arm,metrics);show(arm+' mean',metrics[0].map((_,i)=>metrics.reduce((v,r)=>v+r[i],0)/rows.length));
        ok(info);
      }catch(e){fail(e)}
    });
  });
  show('source',[source.id,source.iter]);show('actions',fields);
  show('metrics',['straightPct','groupedPct','radialMps','detourPct','futureSideMps','coveragePct','entries','aheadEntries','falls','crossings','core']);
  const {logs,effects}=await run('model'),all=logs.all;
  for(const seed of seeds){
    const left=logs[seed];
    constants[seed]=avg(all.sum.map((x,j)=>x-left.sum[j]),all.n-left.n);
  }
  for(const [name,a] of Object.entries(logs)){
    const mu=avg(a.sum,a.n);
    show(name,{n:a.n,mean:mu,sd:avg(a.sq,a.n).map((x,j)=>Math.sqrt(Math.max(0,x-mu[j]**2))),
      positive:avg(a.positive,a.n),saturated:avg(a.saturated,a.n)});
  }
  for(const [name,a] of Object.entries(effects))show(name,{n:a.n,abs:avg(a.abs,a.n)});
  // Keep the exact constants available to reproduce the synthetic controls.
  console.log('rawConstants',JSON.stringify(constants));
  const arms=process.argv.includes('--stress')?['paceOnly']:['mean','fixedPace','lateralOnly'];
  for(const arm of arms)await run(arm);
}
