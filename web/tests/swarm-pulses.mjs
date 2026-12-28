// Stationary 148 m district, 6,000 reduced walkers. Uses the worker's
// steering, contacts, gait and falls. No camera, promotions or near actors.
// From web/   node --no-wasm-tier-up tests/swarm-pulses.mjs --model=pack-b
// Repeat with --model=pack-a, --model=zero, or --model=builtin (default).
// Rows go to stdout, summary to stderr. --summary=one.jsonl,two.jsonl
// compares saved results by seed without starting another simulation.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';

const n=6000,hz=30,end=55*hz,start=5*hz,late=30*hz;
const stride=[.83696288,.99777937,.74208093,.63295627,.27699944,2.20764518,.8381874,.5817163,3.195117,.66900456,.5005042];
const source=new URL('../src/',import.meta.url),evidence=new URL('../../evidence/swarm/',import.meta.url);
const stamp=(...buffers)=>buffers.reduce((h,s)=>h.update(s),createHash('sha256')).digest('hex').slice(0,20);
const json=x=>JSON.stringify(x,(_,v)=>typeof v==='number'?+v.toFixed(5):v);
const sum=a=>a.reduce((s,x)=>s+x,0);
const mean=a=>a.length?sum(a)/a.length:null;
const sq=(x,y)=>x*x+y*y;
const count=mask=>mask.reduce((s,x)=>s+Number(!!x),0);

// Strict trios at arrival. Every pair must start within 3 m and enter in
// the same two seconds and 30 degree arc, even across the bearing wrap.
function groups(entries){
  const together=(a,b)=>sq(a.x-b.x,a.y-b.y)<=9&&Math.cos(a.phi-b.phi)>=Math.sqrt(.75);
  const pack=new Set(),fast=new Set();
  for(let i=0;i<entries.length;i++){
    const u=entries[i];
    for(let j=i+1;j<entries.length&&entries[j].k-u.k<2*hz;j++){
      const v=entries[j];if(!together(u,v))continue;
      for(let l=j+1;l<entries.length&&entries[l].k-u.k<2*hz;l++){
        const w=entries[l];if(!together(u,w)||!together(v,w))continue;
        pack.add(i).add(j).add(l);
        if(u.ran||v.ran||w.ran)fast.add(i).add(j).add(l);
      }
    }
  }
  return {trio:pack.size,trioPct:100*pack.size/Math.max(1,entries.length),withRunner:fast.size};
}

// Observer only. Exclude terminal silence and any gap before five arrivals.
// Require a renewed pulse of >=5 in two seconds within the next eight.
export function gateStats(entries){
  const whole=entries.filter(e=>e.k<end),a=whole.filter(e=>e.k>=start);
  const bins=Array((end-start)/(2*hz)).fill(0);
  let peak=0,peakAt=null,latePeak=0,longest=0,gap=0,resume=null,pulse=0;
  let prior=0,quiet=false,rebound=false;
  for(let i=0;i<whole.length;i++){
    const k=whole[i].k;
    if(k>=start){
      bins[Math.floor((k-start)/(2*hz))]++;
      let j=i+1;
      while(j<whole.length&&whole[j].k-k<2*hz)j++;
      if(j-i>peak){peak=j-i;peakAt=k/hz}
      if(k>=late)latePeak=Math.max(latePeak,j-i);
    }
    if(i>0)longest=Math.max(longest,k-whole[i-1].k);
    if(i<5)continue;
    const pause=k-whole[i-1].k;
    if(pause<1.5*hz||pause<=gap)continue;
    let best=0;
    for(let j=i;j<whole.length&&whole[j].k-k<6*hz;j++){
      let l=j+1;
      while(l<whole.length&&whole[l].k-whole[j].k<2*hz)l++;
      best=Math.max(best,l-j);
    }
    if(best>=5){gap=pause;resume=k/hz;pulse=best}
  }
  for(const c of bins){
    if(prior>=5&&c<=1)quiet=true;
    if(quiet&&c>=5)rebound=true;
    prior+=c;
  }
  assert.equal(sum(bins),a.length);
  return {first:whole.length?whole[0].k/hz:null,early:whole.length-a.length,n:a.length,
    late:a.filter(e=>e.k>=late).length,peak,peakAt,latePeak,longest:longest/hz,
    renewed:gap>0,gap:gap?gap/hz:null,resume,pulse:gap?pulse:null,rebound,
    ...groups(a),bins};
}

// Every second, look for genuine running strides moving toward the player.
// Runner groups require simultaneous, mutually close, co-directed sprinters.
function runners(f){
  const ever=new Uint8Array(n),alone=ever.slice(),peers=ever.slice(),trio=ever.slice(),sustained=ever.slice();
  const last=new Int32Array(n).fill(-3*hz);
  const {x,y,vx,vy,speed,knockdown}=f;
  let peak=0;
  const close=(i,j)=>{
    if(sq(x[i]-x[j],y[i]-y[j])>16)return false;
    // Gait speed is capped. Use the direction vectors' own norms here.
    const dot=vx[i]*vx[j]+vy[i]*vy[j];
    return dot>0&&2*dot*dot>=sq(vx[i],vy[i])*sq(vx[j],vy[j]);
  };
  function sample(k){
    const active=[];
    for(let i=0;i<n;i++){
      if(knockdown[i]>=0||f.waves.run[i]<=.5||speed[i]<1.35)continue;
      const d=sq(x[i],y[i]);
      if(d<=16||d>=35**2||-(x[i]*vx[i]+y[i]*vy[i])<Math.sqrt(d))continue;
      if(last[i]===k-hz)sustained[i]=1;
      last[i]=k;ever[i]=1;active.push(i);
      if(!alone[i]){
        let free=true;
        for(let j=0;j<n;j++)if(j!==i&&sq(x[i]-x[j],y[i]-y[j])<1.8**2){free=false;break}
        if(free)alone[i]=1;
      }
    }
    peak=Math.max(peak,active.length);
    for(let a=0;a<active.length;a++){
      const i=active[a];
      for(let b=a+1;b<active.length;b++){
        const j=active[b];if(!close(i,j))continue;
        peers[i]=peers[j]=1;
        for(let c=b+1;c<active.length;c++){
          const l=active[c];if(close(i,l)&&close(j,l))trio[i]=trio[j]=trio[l]=1;
        }
      }
    }
  }
  return {last,sample,stats:()=>({unique:count(ever),alone:count(alone),withPeer:count(peers),trio:count(trio),sustained:count(sustained),peak})};
}

export async function loadTrial({src=source,model='builtin'}={}){
  const root=src instanceof URL?src:pathToFileURL(resolve(src)+'/');
  const file=name=>new URL(name+'.ts',root);
  const {CrowdFlow}=await import(file('crowdFlow'));
  const {Knockdowns}=await import(file('knockdowns'));
  const {district}=await import(file('district'));
  const controller=stamp(readFileSync(file('swarmWaves')));
  const world=stamp(...['swarm','swarmFlock','swarmHearing','swarmRoutes','crowdFlow','crowdContacts','crowdRelief',
    'knockdowns','district','travel'].map(k=>readFileSync(file(k))),Float32Array.from(stride));
  assert.ok(['builtin','zero'].includes(model)||/^pack-[a-z0-9-]+$/.test(model));
  const record=model.startsWith('pack-')?JSON.parse(readFileSync(new URL(model+'.json',evidence),'utf8')):null;
  if(record)assert.ok(record.weights?.length===189&&record.weights.every(Number.isFinite));
  const weights=record?Float32Array.from(record.weights):model==='zero'?new Float32Array(189):null;
  return seed=>{
    const f=new CrowdFlow(n,seed,district,true,true,true,true,74);
    f.stride.set(stride);
    const falls=new Knockdowns(f),net=f.waves.net.weights;
    assert.equal(net.length,189);
    if(weights)net.set(weights);
    assert.ok(net.every(Number.isFinite));
    if(record)assert.ok(net.some(Boolean),'The trained model has no active parameters');
    const expected=stamp(net),initial=stamp(f.x,f.y,f.rig,f.phase,f.yaw,f.radius,f.waves.drive,f.waves.runner);
    const x0=f.x.slice(),y0=f.y.slice(),rad=[4,6,10,14],entries=rad.map(()=>[]);
    const level=new Uint8Array(n),running=runners(f),occupancy=[];
    for(let i=0;i<n;i++){
      const d=sq(x0[i],y0[i]);
      level[i]=rad.reduce((q,r)=>q+Number(d>r*r),0);
    }
    for(let k=1;k<=end;k++){
      f.step(1/hz,0,0);
      if(k%hz===0)running.sample(k);
      let inside=0;
      for(let i=0;i<n;i++){
        const d=sq(f.x[i],f.y[i]);
        if(d<=16)inside++;
        let l=level[i];if(l===0||d>196||f.knockdown[i]>=0)continue;
        while(l>0&&d<=rad[l-1]**2){
          --l;
          entries[l].push({k,x:x0[i],y:y0[i],phi:Math.atan2(f.y[i],f.x[i]),ran:k-running.last[i]<=2*hz});
        }
        level[i]=l;
      }
      if(k%(5*hz)===0)occupancy.push(inside);
    }
    assert.ok(f.x.every(Number.isFinite)&&f.y.every(Number.isFinite));
    assert.equal(stamp(net),expected);
    return {protocol:1,seed,model,generation:record?.iter,net:expected,steering:stamp(f.swarm.net.weights),controller,world,initial,
      occupancy,falls:falls.total,running:running.stats(),...Object.fromEntries(rad.map((r,k)=>['m'+r,gateStats(entries[k])]))};
  };
}

// A table can include a different response module or different weights.
// It must have the same seeds, world, reset state and steering network.
export function summarizePulses(rows){
  const arms=new Map();
  for(const row of rows){
    assert.equal(row.protocol,1,'Regenerate stale observations with this version of the test');
    const key=[row.controller,row.model,row.net].join('/');
    if(!arms.has(key))arms.set(key,new Map());
    const matches=arms.get(key);
    assert.ok(!matches.has(row.seed),'Duplicate condition and seed');
    matches.set(row.seed,row);
  }
  assert.ok(arms.size>0);
  const first=arms.values().next().value;
  const seeds=[...first.keys()].sort((a,b)=>a-b);
  return [...arms.values()].map(matches=>{
    assert.deepEqual([...matches.keys()].sort((a,b)=>a-b),seeds,'Different seed sets');
    const r=seeds.map(seed=>{
      const row=matches.get(seed),old=first.get(seed);
      assert.equal(row.world,old.world,'World changed between runs');
      assert.equal(row.steering,old.steering,'Base steering changed between runs');
      assert.equal(row.initial,old.initial,'Different initial state for seed '+seed);
      return row;
    });
    const fields=(getter,keys)=>Object.fromEntries(keys.map(k=>[k,mean(r.map(v=>getter(v)[k]).filter(Number.isFinite))]));
    const {controller,model,generation,net,world}=r[0];
    const summary={controller,model,generation,net,world,seeds,falls:mean(r.map(x=>x.falls)),
      inside20:mean(r.map(x=>x.occupancy[3])),inside55:mean(r.map(x=>x.occupancy.at(-1))),
      running:fields(x=>x.running,['unique','alone','withPeer','trio','sustained','peak'])};
    for(const k of ['m4','m6','m10','m14']){
      summary[k]={renewed:r.filter(x=>x[k].renewed).length,rebound:r.filter(x=>x[k].rebound).length,
        ...fields(x=>x[k],['first','early','n','late','peak','peakAt','latePeak','longest','gap','resume','pulse','trio','trioPct','withRunner'])};
    }
    return summary;
  });
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const {values:o}=parseArgs({options:{
    source:{type:'string'},model:{type:'string',default:'builtin'},seeds:{type:'string',default:'7,19,81,121,171,221'},
    summary:{type:'string'},check:{type:'boolean',default:false},help:{type:'boolean',short:'h'}
  }});
  if(o.help){
    console.log([
      'node --no-wasm-tier-up tests/swarm-pulses.mjs [options]',
      '  --model=builtin                   Use zero or a checkpoint such as pack-a or pack-b. Accepts comma lists.',
      '  --seeds=7,19,81,121,171,221       Run paired trials with these seeds.',
      '  --source=DIR                      Load an isolated copy of the worker source directory.',
      '  --summary=FILE,FILE               Check fingerprints and summarize saved JSON lines.',
      '  --check                           Run synthetic observer checks only.',
      'Raw rows go to stdout and aggregate summaries to stderr during simulation.'
    ].join('\n'));
  }else if(o.check){
    const entry=k=>({k,x:0,y:0,phi:0,ran:false});
    const opening=[180,181,182,183,184].map(entry);
    assert.equal(gateStats(opening).renewed,false); // terminal silence
    assert.equal(gateStats(opening.concat([300,301,302,303].map(entry))).renewed,false);
    const burst=opening.concat([300,301,302,303,304].map(entry));
    assert.equal(gateStats(burst).pulse,5);
    assert.equal(gateStats(burst).trio,10);
    assert.equal(gateStats([entry(300),entry(301),entry(302)]).renewed,false);
    const chain=[entry(180),entry(181),entry(182)];chain[1].x=2;chain[2].x=4;
    assert.equal(gateStats(chain).trio,0);
    const f={x:[10,10,10,-15],y:[-1,0,1,0],vx:[-1.9,-1.9,-1.9,1.8],vy:[0,0,0,0],
      speed:[1.35,1.35,1.35,1.35],waves:{run:[1,1,1,1]},knockdown:new Int8Array(n).fill(-1,0,4)};
    const run=runners(f);run.sample(hz);run.sample(2*hz);
    assert.deepEqual(run.stats(),{unique:4,alone:1,withPeer:3,trio:3,sustained:4,peak:4});
    f.vy[2]=2.2;
    const skew=runners(f);skew.sample(hz);
    assert.equal(skew.stats().trio,0,'Capped speed should not hide a change in direction');
    console.log('Gate and running-group checks passed.');
  }else if(o.summary){
    const rows=o.summary.split(',').flatMap(p=>readFileSync(p,'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse));
    for(const summary of summarizePulses(rows))console.log(json(summary));
  }else{
    assert.ok(/^\d+(,\d+)*$/.test(o.seeds));
    const seeds=o.seeds.split(',').map(Number),models=o.model.split(',');
    assert.ok(seeds.every(Number.isSafeInteger)&&new Set(seeds).size===seeds.length);
    assert.equal(new Set(models).size,models.length);
    const rows=[];
    for(const model of models){
      const run=await loadTrial({src:o.source,model});
      for(const seed of seeds){
        const row=run(seed);rows.push(row);console.log(json(row));
      }
    }
    for(const summary of summarizePulses(rows))console.error(json(summary));
  }
}
