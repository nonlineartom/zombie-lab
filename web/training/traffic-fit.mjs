import {initialize,workerOptions} from './startup.mjs';
// Evolutionary training for the teenager's shoulder and balance feedback.
// Cases change every generation. A second, fixed panel selects checkpoints.
import {paired} from './surge-compare.mjs';
import {extraRigs} from '../src/packIntent.ts';
import {size,width,regulation,steering} from '../src/trafficReflex.ts';
import {laboratory,checkEnd,checkStart} from './siege.mjs';
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const data=new URL(process.env.TRAFFIC_FOLDER||'../../evidence/surge/',import.meta.url);
const unit=x=>Math.min(1,Math.max(0,x));
function rng(seed){let v=seed;return ()=>((v=Math.imul(1664525,v)+1013904223)>>>0)/4294967296}
const empty=()=>Array(size).fill(0);
const sets=[
  {assembly:[5,0,2],mode:'cell42'},
  {assembly:[5,3,0,1],mode:'tangle'},
  {assembly:[5,2,9,6],mode:'cell66'},
  {assembly:[5,9,3,6,2],mode:'draw'},
];
const field=[
  {assembly:[5,0,2,6,1,3],mode:'cell42'},
  {assembly:[5,3,0,1,2,0,6],mode:'tangle'},
  {assembly:[5,2,3,6,9,0,6],mode:'cell66'},
  {assembly:[5,9,3,6,2,1,0,3],mode:'draw'},
];
async function inCrowd(set,lab,pace,steer){
  const assembly=[0,1,2,3,4,5,6,7,8,9,10,...extraRigs];
  const modes=['cell66','tangle','stampede','draw','fever','cell42'];
  const h=await lab({assembly,mode:modes[set],reflex:empty(),surge:'run',field:true});
  const base=JSON.parse(await readFile(new URL(pace+'.json',data)));
  h.surge.net={...h.surge.net};
  for(const k of ['boost','reflex','target','gain','on','scale'])h.surge.net[k]=base[k];
  const reference=new Map();
  const work=(seed,weights,ticks)=>{
    h.reflex.weights=weights;
    const r=paired(h,seed,ticks*.02,true,reference);
    const v=r.on,stay=+!v.down,up=v.up/r.seconds;
    let swept=0,palm=0,head=0,force=0,recoil=0,follow=0;
    for(const a of r.impacts){
      if(!a.active.up||!a.walker.up||v.down&&v.downAt<a.t)continue;
      const outward=Math.sign(a.pushY);
      const deflection=outward*a.active.lateral;
      const extra=deflection-Math.abs(a.walker.lateral);
      const weight=unit(Math.abs(a.pushY)*.05);
      force+=weight;
      palm+=unit(a.arm/28)+unit(Math.abs(a.armY)*.055);
      head+=unit(a.skull/15);
      recoil+=weight*unit((-deflection-.04)*6);
      follow+=unit((a.active.forward-a.walker.forward)*2);
      swept+=unit((deflection-.06)*4.8)*(.45+.55*weight)+unit(extra*5)*(.25+.75*weight);
    }
    const speed=unit((v.peak-1.56)*1.12),travel=unit((v.moved-3.7)*.32);
    // Keep running and transfer momentum with the arms. Falling through a
    // pack and a fast run with no contacts should both score poorly.
    const reach=unit((v.moved-3)/3.7);
    const score=steer?
      13*stay+18*up+7.2*Number(v.finish)+9.7*speed+1.65*unit(v.air*7)+9*reach+1.8*r.advance
      +(.13+.45*stay+.34*up+.08*speed)*(2.95*v.passed+1.3*follow+7*swept+2.6*force+4.8*palm+1.7*v.scatter)
      -2.9*head-1.6*recoil-2*unit((Math.abs(v.endY)-.48)*1.5)
      :8.4*stay+9.4*up+9.2*speed+1.46*unit(v.air*6)+5.4*travel+1.7*r.advance+
      (.21+.38*stay+.28*up+.13*speed)*(1.73*v.passed+.91*follow+6.8*swept+2.6*force+3.6*palm+2*v.scatter)
      -1.7*head-1.1*recoil;
    return {score,peak:v.peak,air:v.air,swept,palm,head,passed:v.passed,scatter:v.scatter,distance:v.moved,up,stay};
  };
  return {work,dispose:()=>h.dispose()};
}
async function course(set,lab,traffic=false,press=false,pace,balance=false){
  const task=(press?field:sets)[set];
  const h=await lab({...task,reflex:empty(),surge:'run',dense:true,field:!!balance});
  if(pace){
    assert(/^[a-zA-Z0-9-]+$/.test(pace));
    const record=JSON.parse(await readFile(new URL(pace+'.json',data)));
    h.surge.net={...h.surge.net};
    for(const k of ['boost','reflex','target','gain','on','scale'])h.surge.net[k]=record[k];
  }
  const {sims,data:d}=h.pack,s=sims[0],reset=h.pack.reset.bind(h.pack);
  // Only the initial positions are varied. Start with enough room for
  // two or three genuine strides. There is no route past an assigned actor.
  if(!balance)h.pack.reset=(x,y,p,...args)=>{
    const r=rng(h.seed^287391);
    const a=traffic?-7.3+r()*1.41:-6.91+1.45*r(),b=(r()-.5)*.65;
    const sign=r()<.5?-1:1;
    const gap=traffic?.31+r()*.13:(set===0?.28:.40)+r()*.22;
    const turn=()=>.46*(r()-.5);
    p[1]={x:a,y:b+sign*gap,yaw:turn()};
    p[2]={x:a+.25+.65*r(),y:b-sign*gap,yaw:turn()};
    if(p.length>3)p[3]={x:a+1.45+.34*r(),y:b+sign*.22,yaw:turn()};
    if(p.length>4)p[4]={x:a+2.5+.2*r(),y:b-.28*sign,yaw:turn()};
    if(traffic){
      p[1].yaw*=.67;p[2].yaw*=.67;
      p[2].x=a+.68+.16*r();
      if(p[3])p[3].x=a+1.39+.18*r();
      if(p[4])p[4].x=a+2.2+.16*r();
    }
    if(press){
      // Two to three irregular files. No speed, posture or action is supplied.
      const left=.48+r()*.2,skew=.95*(r()-.5),tx=-6.37+r()*.75;
      for(let j=1;j<p.length;j++){
        const row=(j-1)>>1,side=j%2?sign:-sign;
        p[j]={x:tx+row*(1.11+.14*r())+.33*r(),y:skew+side*left+.20*(r()-.5),yaw:(r()-.5)*.18};
      }
    }
    reset(x,y,p,...args);
  };
  const work=(seed,weights,ticks)=>{
    h.reflex.weights=weights;h.reset(seed);checkStart(h);
    const x0=h.actors[0].x,sample=new Map(),starts=h.actors.map(a=>[a.x,a.y]);
    let low=0,up=0,high=0,power=0,after=0,passed=0,face=0,grip=0,steps=0;
    let first=null;
    for(let k=1;k<=ticks;k++){
      h.tick();const a=h.actors[0],posture=s.posture();
      if(posture.low)low++;if(posture.up)up++;
      if(k%4===0)power+=s.effort().power;
      if(posture.low&&low>17)break;
      high=Math.max(high,(d.qpos[s.rootQ+2]-s.standingPelvis)*+(a.up&&a.supported));
      if(k%2===0){
        for(const [i,b] of h.burst.hits){
          if(!b.up)continue;
          const c=h.actors[i];
          if(!sample.has(i)){
            if(first===null)first=a.x;
            face+=+(b.part==='head');
            grip+=+(/arm|hand/.test(b.part));
            sample.set(i,{side:0,x:c.x,y:c.y,t:b.t,follow:0,divert:0});
          }
          const l=sample.get(i);
          if(h.time-l.t<.74){
            l.side=Math.max(l.side,Math.abs(c.y-l.y));
            l.follow=Math.max(l.follow,c.x-l.x);
            l.divert=Math.max(l.divert,Math.abs(c.vy));
          }
        }
      }
      if(first!==null){
        steps++;if(posture.up)after++;
      }
    }
    checkEnd(h);
    const a=h.actors[0],distance=a.x-x0,hit=sample.size;
    let bend=0,side=0,forward=0,shove=0,arms=0,head=0,spread=0;
    for(const [i,row] of sample){
      const impact=h.burst.hits.get(i);
      shove+=unit(Math.abs(impact.pushY)/22);arms+=unit(impact.arm/24)+unit(Math.abs(impact.armY)/16);
      head+=unit(impact.skull/16);
      spread+=unit((row.side-.055)*4.6);
      side+=Math.min(.85,row.side);bend+=unit((row.divert-.12)*1.26);
      forward+=Math.min(.55,row.follow);
      if(a.x>h.actors[i].x+.18&&starts[i][0]>x0)passed++;
    }
    const upright=up/ticks,clear=after/Math.max(1,steps);
    const finish=Number(a.up),stayed=Number(low===0);
    const productive=.35+.33*finish+.32*clear;
    const gain=first===null?0:Math.min(2.85,Math.max(-.25,a.x-first));
    const state=h.burst.stats(),peak=state.peak;
    const stayedUp=finish*stayed;
    const score=balance?
      2.3*(distance-3.9)+7.8*upright+4.8*finish+3.1*stayed+3.8*stayedUp-4.6*+(low>1)
      +5.9*unit((peak-1.5)*1.55)+1.2*unit(state.air*5)
      +(.21+.29*finish+.23*stayed+.27*clear)*(2.1*gain+1.1*clear+3.2*passed+.58*hit+3.3*shove+2.38*arms+2.7*spread+2.53*side+.91*grip)
      -1.15*head-.44*face-.42*Math.abs(a.y)
      :pace?1.5*(distance-3.4)+7.4*upright+5.8*finish+3.8*stayed-4.9*+(low>2)
      +(.14+.34*finish+.25*stayed+.27*clear)*(2.11*gain+1.18*clear+1.79*passed+.58*hit+2.5*shove+2.38*arms+2.7*spread+2.53*side+.91*grip)
      -1.05*head-.24*face-.46*Math.abs(a.y):press?1.94*(distance-4)+5.8*upright+4.1*finish+3.4*stayed-4.25*+(low>2)
      +(.24+.42*finish+.34*clear)*(2.1*gain+.45*clear+2.25*passed+.98*hit+3.22*shove+2.85*arms+1.64*spread+2.33*side+.71*grip)
      -1.37*head-.28*face-.35*Math.abs(a.y):traffic?1.12*distance+5*upright+4.7*finish+1.5*stayed-3.2*+(low>2)
      +(.2+.45*finish+.35*clear)*(1.75*gain+1.1*clear+1.9*passed+.7*hit+1.46*shove+3.65*arms+2.48*spread+2.54*side)
      -1.01*head-.38*face-.48*Math.abs(a.y):1.15*distance+3.8*upright+2.2*finish+stayed-2.65*+(low>2)
      +productive*(7.2*side+1.74*bend+.68*forward+1.65*grip+1.1*hit+2.7*passed+1.45*gain+1.2*clear+7*high)
      -.62*face-.0075*power/Math.max(1,Math.floor(ticks/4))-.5*Math.abs(a.y);
    return {score,peak,side,grip,passed,face,hit,shove,arms,head,spread,distance,finish,stayed,clear};
  };
  return {work,dispose:()=>h.dispose()};
}
const mean=a=>a.reduce((u,v)=>u+v,0)/a.length;
function summary(rows){
  return Object.fromEntries(Object.keys(rows[0]).map(k=>[k,+mean(rows.map(r=>r[k])).toFixed(4)]));
}
if(workerData?.traffic){
  const lab=await initialize(laboratory),courses=new Map();
  parentPort.on('message',async task=>{
    if(!task){for(const c of courses.values())c.dispose();parentPort.close();return}
    const {id,set,seed,weights,ticks}=task;
    if(!courses.has(set))courses.set(set,workerData.large?await inCrowd(set,lab,workerData.pace,workerData.steer):await course(set,lab,workerData.dense,workerData.press,workerData.pace,workerData.balance));
    parentPort.postMessage({id,result:courses.get(set).work(seed,weights,ticks)});
  });
  parentPort.postMessage(null);
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,input]=process.argv.slice(2),args=JSON.parse(input??'{}');
  assert(/^[a-zA-Z0-9-]+$/.test(name));
  const {threads=7,iters=48,parents=4,pop=19,reps=4,ticks=230,sigma=.37,seed=874119,check=6,source}=args;
  const started=Date.now();let episodes=0;
  const rand=rng(seed),gaussian=()=>Math.sqrt(-2*Math.log(1-rand()))*Math.sin(2*Math.PI*rand());
  let center=source?JSON.parse(await readFile(new URL(source+'.json',data))).weights:empty();
  if(args.balance&&center.length===size)center.push(...Array(regulation).fill(0));
  if(args.steer&&center.length===size+regulation)center.push(...Array(steering).fill(0));
  assert.equal(center.length,size+(args.balance?regulation:0)+(args.steer?steering:0));
  let bank=[],score=-Infinity;
  const queued=[],idle=[],workers=[];
  const send=()=>{while(idle.length&&queued.length){const w=idle.pop(),{task,ok}=queued.shift();w.receive=ok;w.postMessage(task)}};
  const map=tasks=>Promise.all(tasks.map((task,id)=>new Promise(ok=>{queued.push({task:{...task,id},ok});send()})));
  const done=[];
  for(let i=0;i<threads;i++){
    const w=new Worker(new URL(import.meta.url),workerOptions({traffic:true,dense:args.dense,press:args.press,pace:args.pace,balance:args.balance,large:args.large,steer:args.steer}));
    w.on('message',r=>{if(r){episodes++;w.receive(r.result)}idle.push(w);send()});
    w.on('error',e=>{throw e});
    done.push(new Promise(ok=>w.on('exit',ok)));workers.push(w);
  }
  const setsN=args.large?6:4;
  const panel=Array.from({length:args.large?18:16},(_,i)=>({seed:98000+i*191,set:i%setsN,ticks:args.dense?ticks:244}));
  const assess=async(weights)=>summary(await map(panel.map(q=>({...q,weights}))));
  console.log(JSON.stringify({name,args,start:await assess(center)}));
  for(let gen=1;gen<=iters;gen++){
    const trials=Array.from({length:reps},(_,i)=>({seed:Math.floor(4200000*rand())+1200000,set:(gen+i)%setsN,ticks}));
    const genomes=[center];
    while(genomes.length<pop){
      const parent=bank.length&&rand()<.43?bank[Math.floor(rand()*bank.length)]:center;
      const child=parent.slice(),mut=Math.floor(rand()*5),p=.17+.7*rand(),scale=sigma*(.13+.98*rand())*Math.max(.28,1-.7*gen/iters);
      for(let k=0;k<child.length;k++){
        if(args.steer){
          if(k>=size+regulation){
            const row=(k-size-regulation)/width|0;
            if((mut!==2||row===3)&&(mut!==1||row!==3)&&rand()<p)child[k]+=gaussian()*scale*(row===3?.51:1);
            continue;
          }
          if(mut!==4||args.freeze)continue;
        }
        if(args.balance&&k>=size){
          if(rand()<p)child[k]+=gaussian()*scale;
          continue;
        }
        if(args.balance&&(mut!==4||args.freeze))continue;
        const row=Math.floor(k/width);
        if(mut===0&&row>=4&&row<11||mut===1&&row<4)continue;
        if(rand()<p)child[k]+=gaussian()*scale*(args.balance?.4:1)*(row<4||row===11?1:.53);
      }
      genomes.push(child);
    }
    const results=await map(genomes.flatMap(weights=>trials.map(q=>({...q,weights}))));
    const ranked=genomes.map((weights,i)=>({weights,...summary(results.slice(i*reps,(i+1)*reps))})).sort((a,b)=>b.score-a.score);
    const elite=ranked.slice(0,parents);
    center=center.map((x,i)=>.44*x+.56*mean(elite.map(r=>r.weights[i])));
    bank=elite.map(e=>e.weights);
    let panelBest=null;
    if(gen%check===0||gen===1||gen===iters){
      for(const weights of [center,...bank.slice(0,2)]){
        const report=await assess(weights);
        if(!panelBest||report.score>panelBest.score)panelBest=report;
        if(report.score<=score)continue;
        score=report.score;
        await writeFile(new URL(name+'.json',data),JSON.stringify({name,args,gen,episodes,report,weights})+'\n');
      }
    }
    const {weights,...best}=ranked[0];
    console.log(JSON.stringify({gen,episodes,elapsed:(Date.now()-started)*.001,base:summary(results.slice(0,reps)).score,best,panelBest,score}));
  }
  for(const w of workers)w.postMessage(null);
  await Promise.all(done);
}
