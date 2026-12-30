// Learn the consequences of taking different strides when a pack
// converges. Randomise the stride independently of the observed scene,
// player and other actors, then keep the complete physical aftermath.
// JOBS=6 node training/traffic-sample.mjs results/traffic1 1200 51503321
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {workerData,isMainThread,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
import loadMujoco from '@mujoco/mujoco';
import {Horde,loadCast} from '../src/hordeWorld.ts';
import {liveHunt} from '../src/huntPolicy.ts';
import {HX,HY,obstacles} from '../src/arena.ts';
import {TrafficSense,duration,routes,trafficInputs,extent,adjust} from '../src/trafficSense.ts';
import {random} from './interaction-rollout.mjs';
import {controls,patterns} from './yard-input.mjs';
import {batch} from './pack-search.mjs';

const period=duration*10,extra=20,windows=20;
const labels=['action','fall','low','advance','side','reach','late','touch'];
const width=trafficInputs+labels.length;
const asset=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
if(workerData?.type==='traffic-sample'){
  const [mj,assets,student,rush,dash]=await Promise.all([loadMujoco(),loadCast(f=>asset('lab/'+f),true),
    ...['student','hunt-rush','hunt-dash'].map(k=>asset(k+'.json').then(JSON.parse))]);
  const config={...liveHunt({mix:'mixed',shuffle:0,quiet:false},rush,dash,'cast'),traffic:undefined};
  const h=new Horde(mj,assets,1,undefined,true,0,true,student,true,true,
    {hunt:config,autoDefense:true,clearScatter:true,scheduledTouch:true});
  const {hunt:m,actors,traits,player:p}=h,{sims}=h.pack;
  const view=new TrafficSense(obstacles,HX,HY),guard=h.defense;
  const sense=m.sense.bind(m),pace=m.pace.bind(m);
  const n=actors.length,actions=new Uint8Array(n),gain=new Float32Array(n);
  let rng,active;
  m.pace=(i,standard,limit)=>gain[i]*pace(i,standard,limit);
  m.sense=(...args)=>{
    sense(...args);
    const fresh=h.ticks%period===0;
    if(fresh)active=[];
    for(let i=0;i<n;i++){
      const a=actors[i],s=sims[i],t=traits[i],amount=extent(i,a,s,p,m);
      if(fresh){
        // Every option gets equal probability, even in a difficult stance.
        const j=Math.floor(rng()*routes.length);
        actions[i]=amount>0?j:0;
        if(amount>0){
          const speed=pace(i,t.values.speed,t.ranges.speed[1]);
          const x=view.read(i,actors,sims,t,p,m,speed);
          active.push({i,x:x.slice(),action:j,bx:a.x,by:a.y,u:view.u,v:view.v,low:0,reach:0,late:0,touch:0});
        }
      }
      gain[i]=adjust(m,i,actions[i],amount);
    }
  };
  async function collect({j,seed}){
    const path=join(workerData.options.out,'chase-'+String(j).padStart(5,'0')+'.f32');
    if(process.env.RESUME){
      try{
        const bytes=await readFile(path);
        assert.equal(bytes.length%(4*width),0);
        return bytes.length/(4*width);
      }catch(e){if(e.code!=='ENOENT')throw e}
    }
    rng=random(seed^0x5768a61);
    const defended=!!(j%2),pattern=j%5===0?patterns[Math.floor(j/5)%patterns.length]:null;
    const input=pattern?controls(pattern,seed,h.spec.player):null;
    config.shuffle=Math.floor(j/3)%5;config.mix=j%3?'mixed':'wild';
    h.defense=defended?guard:undefined;
    h.reset(seed,!input&&j%4>=2);
    assert.ok(!h.overlapAtRest());
    const values=[],steps=windows*period;
    let finishing=[];
    for(let k=0;k<steps+extra;k++){
      h.tick(input?input(k,defended):null);
      const tick=k%period;
      if(k<steps)for(const r of active){
        const a=actors[r.i];
        r.low+=+(!a.up||sims[r.i].out>0);
        r.touch|=+a.touching;
        r.reach|=+(Math.hypot(a.x-p.x,a.y-p.y)<2.25);
        if(tick===period-1){
          const x=a.x-r.bx,y=a.y-r.by;
          r.advance=x*r.u+y*r.v;r.side=y*r.u-x*r.v;
        }
      }
      if(tick<extra)for(const r of finishing){
        r.late|=+(!actors[r.i].up||sims[r.i].out>0);
        if(tick===extra-1)values.push(...r.x,r.action,+(r.low>0),r.low/period,
          r.advance,r.side,r.reach,r.late,r.touch);
      }
      if(tick===period-1)finishing=active;
    }
    assert.equal(sims[0].warningCount(),0);
    assert.ok(values.every(Number.isFinite)&&values.length%width===0&&values.length>0);
    await writeFile(path+'.tmp',Buffer.from(Float32Array.from(values).buffer));
    await rename(path+'.tmp',path);
    return values.length/width;
  }
  parentPort.on('message',async tasks=>{
    if(!tasks){h.dispose();parentPort.close();return}
    const result=[];
    for(const t of tasks)result.push(await collect(t));
    parentPort.postMessage(result);
  });
}
if(isMainThread&&import.meta.main){
  const [out='results/traffic1',size='1200',start='51503321']=process.argv.slice(2);
  const n=+size,jobs=+(process.env.JOBS||4);
  const config={n,start:+start,period,extra,windows,inputs:trafficInputs,labels,width,routes};
  await mkdir(out,{recursive:true});
  const setup=join(out,'setup.json');
  if(process.env.RESUME)assert.deepEqual(JSON.parse(await readFile(setup)),config);
  else await writeFile(setup,JSON.stringify(config)+'\n',{flag:'wx'});
  const lab=batch(import.meta.url,'traffic-sample',jobs,{out});
  let records=0;
  try{
    for(let i=0;i<n;i+=3*jobs){
      const group=Array.from({length:Math.min(3*jobs,n-i)},(_,k)=>({j:i+k,seed:+start+89*(i+k)}));
      const samples=await lab.run(group);
      records+=samples.reduce((a,b)=>a+b,0);
      console.log('Chases',i+group.length,'/',n,'decisions',records);
    }
  }finally{await lab.close()}
  await writeFile(join(out,'manifest.json'),JSON.stringify({...config,records})+'\n');
}
