// From web/, node --no-wasm-tier-up tests/swarm-hot.mjs [--world 90 7]
// First isolate a mid-pass wake across rows 31 and 32 in both directions.
// --world compares the actual swarm against full row rebuilds at each tick.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {district} from '../src/district.ts';
import {CrowdFlow} from '../src/crowdFlow.ts';
import {Knockdowns} from '../src/knockdowns.ts';
import {compareState} from './contact-state.mjs';

function chain(reverse){
  const flows=[0,1].map(()=>new CrowdFlow(3001,8,[],true,true));
  const index=reverse?34:29,target=reverse?29:34;
  for(const f of flows){
    const c=f.constraints;
    f.radius.fill(.3178);
    for(let i=0;i<f.count;i++){
      f.x[i]=(i%61-30)*.6402;f.y[i]=Math.floor(i/61);
      if(i&&i<=549)c.pair.add(i,i-1);
    }
    c.refX.set(f.x);c.refY.set(f.y);c.invMass.fill(1);
    c.owner=Float64Array.of(f.x[index]+(reverse?.4:-.4),0,.28,0,0);
    c.fixed.add(index,0);
  }
  const [a,b]=flows,aa=a.constraints,bb=b.constraints,list=bb.zone.awake;
  const initial=a.x[target];list.begin(bb.pair);
  for(let k=0;k<15;k++){
    const backwards=k%2===0?!reverse:reverse;
    const full=aa.sweep(a,backwards,.0004);
    const fast=bb.sweep(b,backwards,.0004,false,list,k>0);
    assert.equal(full,fast);
    for(const key of ['x','y','vx','vy'])assert.deepEqual(a[key],b[key]);
    assert.equal(aa.maxShift,bb.maxShift);
    if(!k)assert.equal(a.x[target],initial);
    if(k===1)assert.notEqual(a.x[target],initial);
  }
  assert.ok(list.words[0]&&list.words[1]&&!list.words[4]);
}
chain(true);chain(false);
console.log('Forward and reverse same-pass contact wakes match all full sweeps.');

// One pair starts in contact. A third body comes from outside the
// candidate margin and a remote pair creates a second active region.
// Compare the first and subsequent regional rebuilds with fresh searches.
function refocus(){
  const [a,b]=[0,1].map(()=>new CrowdFlow(3001,7,[],true,true));
  const check=compareState(a,b,new Knockdowns(a),new Knockdowns(b));
  const aa=a.constraints,bb=b.constraints,z=bb.zone;
  for(const f of [a,b]){
    f.radius.fill(.32);
    for(let i=0;i<f.count;i++){
      f.x[i]=-45+(i%56)*1.60;f.y[i]=-42+Math.floor(i/56)*1.60;
    }
    f.x[1]=-44.38;f.x[2]=-43.47;
    f.lastX.set(f.x);f.lastY.set(f.y);f.pairs(true);
    const c=f.constraints;
    c.begin(f,1/30,48,48,[]);c.build(f);assert.ok(c.focus(f));
  }
  z.startX.set(b.x);z.startY.set(b.y);
  for(let step=0;step<4;step++){
    for(const f of [a,b]){
      if(step===0)f.x[2]-=.30;
      if(step===1)f.x[1]-=.03;
      if(step===2)f.x[1801]=f.x[1800]+.61;
      if(step===3)f.x[1801]+=.05;
    }
    aa.build(a);assert.ok(aa.focus(a,true));
    assert.ok(bb.refocus(b,true,z,step>0));
    check(step);
  }
}
refocus();
console.log('Regional rebuilds match full searches across the reach bound.');

async function chase(seconds,seed){
  const {resources}=await import('../training/evaluate.mjs');
  const {Horde}=await import('../src/hordeWorld.ts');
  const {Promotion}=await import('../src/promotion.ts');
  const read=file=>readFile(new URL('../public/'+file,import.meta.url));
  const load=async key=>JSON.parse(await read(key+'.json'));
  const [mj,assets]=await resources(),bank=await read('promotion.bin');
  const bundle=[await load('student'),...await load('specialists')];
  const opts={treads:true,travel:true,near:23,swarm:true,autoDefense:true};
  const world=new Horde(mj,assets,seed,undefined,true,6000,true,bundle,true,false,opts);
  const pool=new Promotion(world,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
  try{
    world.reset(seed);pool.reset(seed);
    const f=pool.flow,g=new CrowdFlow(f.count,seed,district,true,true,true);
    const falls=new Knockdowns(g);g.stride.set(f.stride);
    // Disable both the regional rebuild and sparse contact iteration.
    g.constraints.zone=undefined;
    const check=compareState(g,f,falls,pool.falls);
    const step=f.step.bind(f),adopt=f.adopt.bind(f);
    const times=[[],[]];
    let ticks=0;
    f.adopt=(...args)=>{g.adopt(...args);adopt(...args)};
    f.step=(...args)=>{
      for(let k=0;k<2;k++){
        const which=(ticks+k)&1,t=performance.now();
        if(which)step(...args);else g.step(...args);
        if(ticks>=seconds*15)times[which].push(performance.now()-t);
      }
      check(++ticks);
    };
    for(let i=1;i<=seconds*50;i++){
      world.tick();pool.step();if(i%5===0)pool.frame();
    }
    assert.equal(ticks,seconds*30);
    if(seconds>=45)assert.ok(f.constraints.zone.awake.words.length);
    const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
    console.log({seed,ticks,falls:falls.total,exact:true,secondHalfMs:{full:mean(times[0]),focused:mean(times[1])}});
  }finally{pool.dispose();world.dispose()}
}
if(process.argv[2]==='--world')await chase(Number(process.argv[3]??90),Number(process.argv[4]??7));
