// Finds stretches of genuine running from live simulation. Actors see no camera.
import {resources} from '../training/evaluate.mjs';
import {readFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {Promotion} from '../src/promotion.ts';
import assert from 'node:assert/strict';

const [seedText='7',duration='32',n='6000',policy]=process.argv.slice(2);
const count=+n,seconds=+duration,seed=+seedText;
const lookup=k=>new URL('../public/'+k,import.meta.url);
const load=async k=>JSON.parse(await readFile(lookup(k+'.json')));
const [mj,assets]=await resources();
const bank=await readFile(lookup('promotion.bin'));
const bundle=[await load('student'),...await load('specialists')];
const opts={treads:true,travel:true,near:23,swarm:true,waves:true,expanded:true,autoDefense:true};
const world=new Horde(mj,assets,seed,undefined,true,count,true,bundle,true,false,opts);
const pool=new Promotion(world,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
try{
  world.reset(seed);pool.reset(seed);
  const f=pool.flow,{x,y,waves}=f;
  if(policy==='zero')waves.net.weights.fill(0);
  else if(policy){
    assert.match(policy,/^pack-[a-z0-9-]+$/);
    waves.net.weights.set(JSON.parse(await readFile(new URL('../../evidence/swarm/'+policy+'.json',import.meta.url))).weights);
  }
  const oldX=x.slice(),oldY=y.slice(),live=[],all=[],gates=[new Set(),new Set()],record=[];
  for(let t=1;t<=seconds*50;t++){
    world.tick();pool.step();
    if(t%10)continue;
    const p=world.player;
    let running=0;
    for(let i=0;i<x.length;i++){
      const dx=x[i]-oldX[i],dy=y[i]-oldY[i],v=5*Math.hypot(dx,dy);
      if(f.knockdown[i]<0){
        const d2=(x[i]-p.x)**2+(y[i]-p.y)**2;
        if(d2<25)gates[0].add(i);
        if(d2<100)gates[1].add(i);
      }
      if(f.knockdown[i]<0&&waves.run[i]>.61&&v>1.28&&v<2.5){
        const dist=Math.hypot(x[i]-p.x,y[i]-p.y);
        const r=live[i]??={id:i,rig:f.rig[i],seed,start:t/50-.2,origin:[oldX[i],oldY[i]],dist,steps:0,free:0,travel:0};
        if(!r.steps)all.push(r);
        running++;r.steps++;r.travel+=.2*v;
        let gap=9;
        for(let j=0;j<x.length;j++)if(i!==j)gap=Math.min(gap,(x[i]-x[j])**2+(y[i]-y[j])**2);
        r.free+=Math.sqrt(gap)*.2;r.end=t/50;r.dest=[x[i],y[i]];r.range=dist;
        r.straight=Math.hypot(x[i]-r.origin[0],y[i]-r.origin[1])/r.travel;
        r.speed=r.travel/(r.end-r.start);r.space=r.free/(r.end-r.start);
        r.score=r.free*r.straight*Math.min(1,(r.dist-r.range)/Math.max(1,r.travel)+.2);
      }else live[i]=null;
    }
    oldX.set(x);oldY.set(y);
    if(t%50===0)record.push({t:t/50,x:p.x,y:p.y,within5:gates[0].size,within10:gates[1].size,running});
  }
  const best=all.filter(r=>r.steps>=6).sort((a,b)=>b.score-a.score);
  const summary={seed,count,seconds,policy,stretches:best.length,record,
    teen:best.filter(r=>r.rig===5).slice(0,12),hoodie:best.filter(r=>r.rig===1).slice(0,12)};
  console.log(JSON.stringify(summary,(_,x)=>typeof x==='number'?+x.toFixed(4):x));
}finally{pool.dispose();world.dispose()}
