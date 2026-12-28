// Capture the actual movement and support requests during a normal auto-pilot run.
// This is the inspection camera's pool. Nothing is positioned for a crossing.
import {Horde} from '../src/hordeWorld.ts';
import {resources} from '../training/evaluate.mjs';
import {filmPool} from '../scripts/film-pool.mjs';
import {readFile} from 'node:fs/promises';
import {DisplayTrace} from './crowd-skin-display.mjs';

export async function crossingTraces(seed=7,seconds=25,displayHz=0,variants){
  const json=async name=>JSON.parse(await readFile(new URL('../public/'+name+'.json',import.meta.url)));
  const [mj,assets]=await resources(),student=[await json('student'),...await json('specialists')];
  const world=new Horde(mj,assets,seed,undefined,true,1000,true,student,true,false,{autoDefense:true,travel:true,near:23,treads:true});
  const bind=world.binding();
  world.reset(seed);
  const ctrl=await filmPool(world,true),{pool}=ctrl,f=pool.flow,out=console.log;
  const templates={...bind,names:bind.names.slice(0,bind.rigs[bind.templates]?.root),rigs:bind.rigs.slice(0,bind.templates),
    rest:{pos:[...bind.rest.pos],rot:[...bind.rest.rot]}};
  const actor=i=>({id:pool.proxyIds[i],rig:f.rig[i],x:f.x[i],y:f.y[i],yaw:f.yaw[i],phase:f.phase[i],
    age:f.knockdown[i],facing:f.knockYaw[i],side:f.knockSide[i],L:f.steps.stepLeft[i],R:f.steps.stepRight[i],H:f.steps.stepHip[i],
    LX:f.steps.stepLX[i],LY:f.steps.stepLY[i],RX:f.steps.stepRX[i],RY:f.steps.stepRY[i]});
  const frames=[],screen=displayHz?new DisplayTrace(f,displayHz):null;
  const shadows=Object.entries(variants??{}).map(([name,create])=>{
    // Keep every simulated transform and solver contact identical, even if
    // the proposed foot placement would influence a subsequent update.
    const clone=Object.create(pool);
    clone.flow=Object.assign(Object.create(f),{steps:create(f.count)});
    return {name,clone,display:new DisplayTrace(f,displayHz)};
  });
  let last=0;
  console.log=()=>{};
  try{
    for(let t=0;t<seconds*50;t++){
      ctrl.before();world.tick(null);ctrl.after();
      if(last===pool.steps)continue;
      last=pool.steps;
      if(screen){
        screen.observe(pool);
        for(const {clone,display} of shadows){
          clone.flow.steps.update(clone.flow,1/30);
          display.observe(clone);
        }
        continue;
      }
      for(let i=0;i<f.count;i++){
        const {stepLeft:L,stepRight:R,stepLX:lx,stepLY:ly,stepRX:rx,stepRY:ry}=f.steps;
        if(Math.hypot(lx[i],ly[i])>(L[i]?.16:0)||Math.hypot(rx[i],ry[i])>(R[i]?.16:0))
          throw Error('Foot correction out of bounds or outside its contact');
        if(f.knockdown[i]>=0||f.rig[i]===4)continue;
        const j=f.stepOver[i];
        if(j<0)continue;
        frames.push({t:world.time,walker:actor(i),body:actor(j)});
      }
    }
    if(screen){
      const capture=v=>({templates,frames:v.samples(),displayHz,seed,seconds});
      if(shadows.length)return Object.fromEntries([['base',capture(screen)],...shadows.map(v=>[v.name,capture(v.display)])]);
      return capture(screen);
    }
    return {templates,frames};
  }finally{ctrl.dispose();world.dispose();console.log=out}
}
