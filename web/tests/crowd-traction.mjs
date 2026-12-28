// Real pilot, solver, promotion slots and motions. Check what the crowd
// worker sends to the display, independently of any visual locking.
// Usage: node --no-wasm-tier-up tests/crowd-traction.mjs 8 60 500 [packs|direct|uniform] [check]
import {readStrain} from '../src/wildCrowd.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resources} from '../training/evaluate.mjs';
import {Horde} from '../src/hordeWorld.ts';
import {Promotion} from '../src/promotion.ts';
import {sprintStrides} from '../src/sprintStrides.ts';
const [seedStr='8',duration='60',size='500',mode='packs',check]=process.argv.slice(2);
const strain=readStrain(mode);
const seed=+seedStr,seconds=+duration,count=+size,waves=!!strain||mode==='packs';
const read=k=>readFile(new URL('../public/'+k,import.meta.url));
const [mj,assets]=await resources(),bank=await read('promotion.bin');
const bundle=[JSON.parse(await read('student.json')),...JSON.parse(await read('specialists.json'))];
const options={near:23,strain,treads:true,autoDefense:true,travel:true,swarm:mode!=='direct',waves,expanded:waves&&count>=3000,scheduledTouch:true};
const world=new Horde(mj,assets,seed,undefined,true,count,true,bundle,true,false,options);
const pool=new Promotion(world,bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength),true);
const f=pool.flow,n=f.count,dt=1/30;
world.reset(seed);pool.reset(seed);
if(process.env.PACK_MODEL&&waves){
  const target=process.env.PACK_MODEL;
  if(target==='zero')f.waves.net.weights.fill(0);
  else{
    assert.match(target,/^pack-[a-z0-9]+$/);
    const pack=JSON.parse(await readFile(new URL('../../evidence/swarm/'+target+'.json',import.meta.url)));
    f.waves.net.weights.set(pack.weights);
  }
}
const {x,y,yaw,phase,rig,knockdown,contacts}=f;
const arr=()=>new Float64Array(n);
const oldX=x.slice(),oldY=y.slice(),oldL=f.floorHeight.slice(),oldK=knockdown.slice(),oldP=phase.slice();
const startX=x.slice(),startY=y.slice(),length=arr(),steps=arr(),back=arr(),side=arr(),exposure=arr(),free=arr(),hold=arr(),hit=arr();
let ticks=0,travel=0,px=world.player.x,py=world.player.y,drift=0,over=0,peak=0,closest=0;
const totals=()=>({ticks:0,windows:0,walk:0,travel:0,slow:0,shoved:0,backward:0,sideways:0,press:0,missed:0,frozen:0,over16:0,over25:0,coast:0,maxCoast:0});
const all=totals(),near=totals(),furthest=[],jumps=[],categories=[totals(),totals(),totals()];
function report(to,i,dist){
  to.ticks+=10;to.windows++;
  to.travel+=dist;to.walk+=steps[i];
  if(dist<.04)to.slow++;
  if(dist>.075&&back[i]>.6*dist)to.backward++;
  if(dist>.11&&side[i]>.7*dist)to.sideways++;
  if(hit[i])to.press++;
  if(dist>.09&&steps[i]<.35*dist)to.missed++;
  if(dist>.055&&steps[i]<.01)to.frozen++;
  if(dist>.18&&length[i]>steps[i]*1.45)to.shoved++;
  if(dist>.53)to.over16++;
  if(dist>.83)to.over25++;
  to.coast+=Math.max(0,dist-steps[i]);
  to.maxCoast=Math.max(to.maxCoast,dist-steps[i]);
}
function note(list,p){
  if(list.length>=8&&list.at(-1).score>=p.score)return;
  list.push(p);list.sort((a,b)=>b.score-a.score);if(list.length>8)list.pop();
}
try{
  let checked=0;
  for(let t=1;t<=seconds*50;t++){
    world.tick();pool.step();
    travel+=Math.hypot(world.player.x-px,world.player.y-py);px=world.player.x;py=world.player.y;
    if(pool.steps===ticks)continue;
    ticks++;
    for(let i=0;i<n;i++){
      const dx=x[i]-oldX[i],dy=y[i]-oldY[i],d2=dx*dx+dy*dy;
      if(oldL[i]>0&&f.floorHeight[i]>0)drift=Math.max(drift,d2);
      oldX[i]=x[i];oldY[i]=y[i];oldL[i]=f.floorHeight[i];
      const ok=rig[i]!==4&&knockdown[i]<0&&oldK[i]<0;
      oldK[i]=knockdown[i];
      const change=phase[i]-oldP[i];oldP[i]=phase[i];
      if(ok){
        const a=yaw[i],c=Math.cos(a),s=Math.sin(a),d=Math.sqrt(d2);
        const stride=f.stride[rig[i]],mix=f.waves?.run[i]||0;
        const m=(change<-.5?1+change:change)*(stride+mix*((sprintStrides[rig[i]]||stride)-stride));
        length[i]+=d;steps[i]+=m;
        back[i]+=Math.max(0,-dx*c-dy*s);side[i]+=Math.abs(dy*c-dx*s);
        if(contacts.compression[i]>0||contacts.impact[i]>0)hit[i]++;
        if((x[i]-px)**2+(y[i]-py)**2<36)exposure[i]++;
        if(f.density[i]>1.5)free[i]++;
        hold[i]++;
        if(d>.10)over++;
        if(d>.135)note(jumps,{i,k:rig[i],t:t/50,score:d,step:m,dist:Math.hypot(x[i]-px,y[i]-py)});
        peak=Math.max(peak,d);
      }
      if(ticks%10===0){
        if(hold[i]===10){
          const dist=Math.hypot(x[i]-startX[i],y[i]-startY[i]);
          report(all,i,dist);
          if(exposure[i]>=5)report(near,i,dist);
          if(free[i]>=5)report(categories[0],i,dist);
          else if(hit[i])report(categories[1],i,dist);
          else report(categories[2],i,dist);
          if(dist-steps[i]>.10)note(furthest,{score:dist-steps[i],i,k:rig[i],t:t/50,d:dist,steps:steps[i],hit:hit[i],near:exposure[i],crowd:free[i],side:side[i],back:back[i],x:x[i],y:y[i]});
          checked++;
        }
        length[i]=steps[i]=back[i]=side[i]=hold[i]=exposure[i]=free[i]=hit[i]=0;
        startX[i]=x[i];startY[i]=y[i];
      }
    }
    closest=Math.max(closest,f.steps.active);
  }
  assert.ok(world.pack.sims.every(s=>!s.warningCount())&&world.pack.data.qpos.every(Number.isFinite));
  console.log(JSON.stringify({seed,count,seconds,mode,ticks,travel,falls:pool.falls.total,drift:Math.sqrt(drift),crossings:closest,peak,over,all,near,crowded:categories[0],touch:categories[1],clear:categories[2],furthest,jumps},(_,v)=>typeof v==='number'?+v.toFixed(6):v));
  assert.equal(ticks,seconds*30);
  assert.equal(drift,0);assert.ok(checked>0);
  if(check==='check'){
    assert.equal(all.frozen,0,'an upright body moved over 5.5 cm on an almost stopped gait');
    assert.ok(all.missed/checked<.00015,'the footwork did not keep up with crowd movement');
  }
}finally{pool.dispose();world.dispose()}
