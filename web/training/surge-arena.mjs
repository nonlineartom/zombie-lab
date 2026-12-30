// The full cast on its live arena. Samples use observed displacements.
// A trial returns one row. Frames and neighbouring pairs are not independent.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workerData,parentPort} from 'node:worker_threads';
import {liveHunt} from '../src/huntPolicy.ts';
import {pulseWeights} from '../src/pulseWeights.ts';
import {surgeSize} from '../src/surgeGate.ts';
import {SurgeTrace} from '../src/surgeTrace.ts';
import {obstacles,HX,HY} from '../src/arena.ts';
import {RushWindow} from '../src/rushWindow.ts';
import {windowChoice} from '../src/windowNet.ts';
import {laboratory} from './hunt-yard.mjs';
import {patterns} from './yard-input.mjs';
import {batch} from './pack-search.mjs';

const n=26;
const unit=v=>Math.max(-1,Math.min(1,v));
export const transfer=Array.from({length:surgeSize},(_,i)=>i%(surgeSize/2)?0:80);
export const start=[
  1.6,.4,0,-.2,-.15,-.3,-1.1,-.6,-.4,.25,-.3,.15,0,0,0,0,0,0,
   .5,.4,0,0,-.15,-.3,-.3,-.2,0,.25,0,.15,0,0,0,0,0,0,
];
export function layout(i,first,seconds=16){
  return {seed:first+59*i,mode:['hunt','wild','wild','hunt'][i%4],
    scatter:!!(i%2),guard:!!((i+Math.floor(i/20))%5),seconds,
    pattern:i%5===3?patterns[(Math.floor(i/5)+2*Math.floor(i/20))%5]:null};
}
export async function surgeArena({recordDefense=false}={}){
  const asset=key=>readFile(new URL('../public/hunt-'+key+'.json',import.meta.url),'utf8').then(JSON.parse);
  const config=liveHunt({mix:'mixed',quiet:false,shuffle:0},await asset('rush'),await asset('dash'),'cast');
  const lab=await laboratory({...config,all:true,clearScatter:true,pulse:pulseWeights,surgeGate:start,rushPolicy:undefined,recordDefense});
  const motion=new SurgeTrace(n,obstacles);
  function run({weights=null,linked=true,window=null,policy,...t},observe,frame,decision){
    let world;
    if(policy){
      assert.ok(weights&&!window);
      if(policy.model)assert.deepEqual(policy.model.gates,weights);
      const choose=windowChoice(policy);
      window=new RushWindow(n,obstacles,HX,HY,decision?(i,id,x)=>{
        const action=choose(i,id,x);
        decision(world.ticks*20,i,id,x,action);
        return action;
      }:choose);
    }
    let frames=0,opportunities=0,elevated=0,edges=0,fast=0,pairs=0,chance=0,control=0;
    let pressure=0,total=0,cov=0,cross=0,solo=0,running=0,cycles=0,far=0,distant=0;
    let positive=0,negative=0,requested=0,first=null;
    const recent=new Uint8Array(n);
    function sample(h){
      const a=h.actors;
      motion.sample(a,h.pack.sims,h.player);
      const {eligible,rising,near,advance,change}=motion;
      observe?.(h,motion);
      // Skip the start when every walker was stationary.
      if(h.ticks<150)return;
      frames++;
      let count=0,ends=0,awake=0,all=0,x=0,y=0,xy=0,fired=0;
      for(let i=0;i<n;i++){
        if(!eligible[i]){recent[i]=0;continue}
        const g=h.hunt.surge.scale[i];
        positive+=Math.max(0,g);negative+=Math.max(0,-g);requested+=+(Math.abs(g)>.02);
        awake++;all+=rising[i];total+=advance[i];
        if(change[i]<-.22)recent[i]=13;
        if(recent[i]){
          if(rising[i]){cycles++;recent[i]=0}else recent[i]--;
        }
        const j=near[i];
        if(j<0)continue;
        count++;fired+=rising[i];ends+=rising[j];pairs+=rising[i]*rising[j];
        const u=unit(change[i]*2.5),v=unit(change[j]*2.5);
        x+=u;y+=v;xy+=u*v;
        if(rising[i]){
          for(let k=0;k<n;k++){
            if(!eligible[k]||(a[i].x-a[k].x)**2+(a[i].y-a[k].y)**2<16)continue;
            far++;distant+=rising[k];
          }
        }
      }
      if(count){
        // Expected simultaneous rises for the same two ordered lists
        // of endpoints, uniformly permuting the second list this frame.
        chance+=fired*ends/count;
        cov+=xy-x*y/count;
        control+=ends;edges+=count;fast+=fired;
      }
      if(awake){
        const rise=all/awake;
        cross+=rise*rise;solo+=rise;running++;
        opportunities+=awake;elevated+=all;
      }
      pressure+=all;
    }
    const {row:r,initial,startXY}=lab.run({...t,rhythm:!!weights,trace:true,
      beforeTick:h=>{
        assert.equal(h.actors.length,n);
        const m=h.hunt;
        assert.ok(m.surge&&!m.surge.enabled&&!m.surge.scale.some(Boolean));
        m.surge.window=window??undefined;window?.reset();
        if(weights){
          assert.ok(m.pulse&&weights.length===surgeSize&&weights.every(Number.isFinite));
          m.surge.weights.set(weights);m.pulse.coupling=+linked;
        }else assert.ok(!m.pulse);
        world=h;motion.reset();
        sample(h);
      },
      afterTick:(h,k)=>{frame?.(h,k);if(k%10===9)sample(h)}});
    assert.ok(opportunities&&edges&&running&&frames===5*t.seconds-14);
    const q=Math.max(fast,1);
    let hp=0,follow=0;
    const hits=new Map();
    for(const e of r.events){
      if(!e.damage||hp>=100)continue;
      for(const [i,at] of hits)if(i!==e.i&&e.t-at<.8-1e-8){follow=1;break}
      first??=e.i;hits.set(e.i,e.t);hp=Math.min(100,hp+e.damage);
    }
    const stats={opportunities,elevated,edges,fast,pairs,chance,control,far,distant,
      rush:elevated/opportunities,rate:fast/edges,together:pairs/edges,
      paired:pairs/q,expected:chance/q,nearGain:(pairs-chance)/q,farRate:distant/Math.max(1,far),
      excess:(pairs-chance)/edges,cov:cov/edges,
      spread:Math.sqrt(Math.max(0,cross/running-(solo/running)**2)),cycles:cycles/n,
      advance:total/opportunities,positive:positive/opportunities,negative:negative/opportunities,
      active:requested/opportunities,meanRising:pressure/frames,
      hp,hit:r.hit,attackers:hits.size,follow,falls:r.falls,close:r.nearby,pincer:r.pincer,
      delay:r.firstHit??t.seconds,first:first??-1};
    assert.ok(Object.values(stats).every(Number.isFinite));
    return {stats,r,initial,startXY};
  }
  return {close:lab.close,run};
}

const kind='surge-arena';
export function pool(n){return batch(import.meta.url,kind,n,{})}
if(workerData?.type===kind){
  const arena=await surgeArena();
  parentPort.on('message',tasks=>{
    if(!tasks){arena.close();parentPort.close();return}
    parentPort.postMessage(tasks.map(t=>arena.run(t).stats));
  });
}
