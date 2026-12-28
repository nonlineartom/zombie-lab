// End-to-end chase. Uses the actual live pilot, physical actors, gait
// specialists and contacts, without a viewing camera or pose recordings.
import {resources} from '../training/evaluate.mjs';
import {readFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {Promotion} from '../src/promotion.ts';
import {readStrain} from '../src/wildCrowd.ts';
import {swarmSize} from '../src/swarmNet.ts';
import {swarmWeights} from '../src/swarmWeights.ts';
import assert from 'node:assert/strict';
const [arm='swarm',seedText='7',duration='8',n='1000']=process.argv.slice(2);
const count=+n,seconds=+duration,seed=+seedText,swarm=arm!=='direct';
assert.ok(Number.isInteger(seconds)&&seconds>=4&&seconds<300);
const lookup=k=>new URL('../public/'+k,import.meta.url);
const load=async k=>JSON.parse(await readFile(lookup(k+'.json')));
const [mj,assets]=await resources();
const bank=await readFile(lookup('promotion.bin'));
const bundle=[await load('student'),...await load('specialists')];
const strain=readStrain(arm);
const opts={treads:true,travel:true,near:23,swarm,autoDefense:true,strain,waves:!!strain||arm==='packs'||arm==='compact',expanded:arm==='packs'||!!strain&&count>=3000};
const world=new Horde(mj,assets,seed,undefined,true,count,true,bundle,true,false,opts);
const pool=new Promotion(world,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
const f=pool.flow,run=[];
assert.equal(!!f.swarm,swarm);
assert.equal(swarmWeights.length,swarmSize);
assert.ok(swarmWeights.some(x=>x!==0));
if(arm.startsWith('flock-')){
  assert.match(arm,/^flock-[a-z0-9-]+$/);
  const {weights}=JSON.parse(await readFile(new URL('../../evidence/swarm/'+arm+'.json',import.meta.url)));
  assert.equal(weights.length,swarmSize);f.swarm.net.weights.set(weights);
}
if(arm==='neutral')f.swarm.net.weights.fill(0);
const reset=()=>{world.reset(seed);pool.reset(seed)};
try{
  reset();
  assert.equal(world.cast.length,23);
  let lastX=world.player.x,lastY=world.player.y,travel=0,furthest=0,stepMax=0,drift=0;
  const rootX=f.x.slice(),rootY=f.y.slice(),restX=f.x.slice(),restY=f.y.slice(),steady=new Uint8Array(f.count);
  const entered=new Set(),expected=[],steps=Math.round(seconds*50);
  const snapshots=[0,1,2,3,4,5,10,25,50,100,200,300];
  for(let t=0;t<=steps;t++){
    if(t){world.tick();pool.step()}
    const {x,y}=world.player;
    travel+=Math.hypot(x-lastX,y-lastY);lastX=x;lastY=y;
    furthest=Math.max(furthest,Math.hypot(x,y));stepMax=Math.max(stepMax,f.steps.active);
    if(t%5===0||t===2){
      const snap=pool.frame(),s=snap.signals;
      if(swarm){
        assert.ok(s.length===count-23&&s.every(a=>a>=0&&a<=3));
        if(t===2)assert.ok(s.includes(2)&&s.includes(0)&&!s.includes(1));
      }else assert.equal(s,undefined);
      if(opts.waves){
        assert.equal(snap.traces.length,f.count);
        assert.ok(snap.shoves.links>=0);
        if(!t)assert.equal(snap.shoves.links+snap.shoves.peak,0);
        const route=snap.shoves.route;
        if(route){
          assert.ok(route.slots.length>=3&&new Set(route.slots).size===route.slots.length);
          assert.ok(route.t<=world.time&&route.slots.every(i=>i>=0&&i<f.count));
        }
        for(let j=0;j<f.count;j++){
          const id=f.wild?.fever?.dominant[j]??f.wild?.type[j]??0;
          const expectedTag=f.wild?.colours?f.wild.colours[id]:id;
          assert.equal(snap.traces[j]&3,expectedTag);
          assert.equal(!!(snap.traces[j]&4),f.contacts.compression[j]>.004||f.contacts.impact[j]>.32);
        }
      }
      if(snapshots.includes(t))expected.push({t,s,packed:snap.packed,traces:snap.traces,shoves:snap.shoves});
      let load=0,fresh=0,past=0,searching=0;
      for(let i=0;i<f.count;i++){
        if(f.knockdown[i]<0){
          if((x-f.x[i])**2+(y-f.y[i])**2<2.25**2)entered.add(i);
          if(s){fresh+=+(s[i]===2);past+=+(s[i]===1);searching+=+(s[i]===0)}
        }
        if(f.floorHeight[i]>0&&!f.recovering[i]&&f.mobility[i]===0){
          if(steady[i])drift=Math.max(drift,Math.hypot(restX[i]-f.x[i],restY[i]-f.y[i]));
          restX[i]=f.x[i];restY[i]=f.y[i];steady[i]=1;
        }else steady[i]=0;
        if(f.stepOver[i]>=0||f.stepNear[i]>=0)load++;
      }
      if(t%50===0||t===2||t===25){
        const {hp,hands,mouths}=world.fight.stats();
        run.push({t:t/50,x,y,hp,hands,mouths,fresh,past,searching,load,falls:pool.falls.total,down:pool.falls.down});
      }
    }
  }
  assert.ok(world.pack.sims.every(s=>!s.warningCount())&&world.pack.data.qpos.every(Number.isFinite));
  assert.equal(drift,0);
  const report={arm,seed,count,seconds,travel,furthest,entered:entered.size,stepMax,drift,falls:pool.falls.total,fight:world.fight.stats(),run};
  if(!process.env.SWARM_SKIP_REPEAT){
    reset();assert.deepEqual(f.x,rootX);assert.deepEqual(f.y,rootY);
    for(let t=0;t<=Math.min(steps,300);t++){
      if(t){world.tick();pool.step()}
      if(expected.length&&expected[0].t===t){
        const row=expected.shift(),packet=pool.frame();
        assert.deepEqual(packet.signals,row.s,'Signal history changed');
        assert.deepEqual(packet.shoves,row.shoves,'Reset left a contact chain behind');
        assert.deepEqual(packet.traces,row.traces,'Observed behaviour changed');
        assert.deepEqual(packet.packed,row.packed,'Motion changed at tick '+t);
      }
    }
    assert.equal(expected.length,0);
  }
  console.log(JSON.stringify(report,(k,v)=>typeof v==='number'?Number(v.toFixed(5)):v));
}finally{pool.dispose();world.dispose()}
