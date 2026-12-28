// Optimise corrections only where a raised flanking surface enters the
// measured neighbourhood. Every policy in a generation sees the same starts.
// Selection against a second, fixed panel reduces the benefit of a lucky slip.
import {mkdir} from 'node:fs/promises';
import {pool,rand,read,root,save} from './palms-pool.mjs';
import {size,senses,axes} from './palms-flank.mjs';
import {terrain} from './palms-terrain.mjs';
import {inclineStart} from '../src/incline.ts';

const [name,config='{}']=process.argv.slice(2),opts=JSON.parse(config);
const {
  seed=431777,source='teen-switch',workers=4,gens=72,reps=8,pop=16,
  panel=32,check=9,sigma=.127,noise=.24,elite=.16,carry=.47,archiveRate=.14,
  seconds=7.7,profiles=['switch'],reference='soles',knobs='all',
  x=-.46,dx=.16,side=1,edge=.065,dedge=.085,span=.44,dspan=.12,high=.653,dhigh=.10,
  origin=-1.65,back=.23,y=.0,dy=.205,yaw=-.064,angle=.082,speed=1.09,ds=.10,
  playerX=1.15,playerY=.012,dpy=.13,base='source',fixed=false,quiet=false,quick=true,spread=0,objective='finish',warm,publicLaunch=false,stop=gens,range=1,refine=0,pressure=false,threshold=.025,alter=0,courses,withPressure
}=opts;
if(!fixed&&(reps%workers||panel%workers))throw Error('Use a multiple of the worker count');
const dir=name+'/';
await mkdir(new URL(dir,root),{recursive:true});
const ref=await read(source),rng=rand(seed);
const {weights,response,push,elevated}=ref;
const inherited=base==='raw'?{weights:[]}:base==='first'?{weights}:{weights,response,push,elevated};
const layer=pressure?'push':'flank';
if(pressure){inherited.flank=ref.flank;inherited.route=ref.route}
if(withPressure){
  if(pressure||ref.route)throw Error('A fixed pressure response requires a single trainable approach layer');
  inherited.push=(await read(withPressure)).push;
  if(inherited.push?.length!==321)throw Error('Expected a learned pressure response');
}
const one=a=>a[Math.floor(rng()*a.length)],jitter=()=>rng()-.5;
const bell=()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng());
const sat=x=>Math.max(0,Math.min(1,x)),sum=a=>a.reduce((n,x)=>n+x,0),avg=a=>sum(a)/a.length;
const initial=(warm?warm==='zero'?null:await read(warm):ref)?.[layer]?.slice()??
  (pressure?[...new Array(320).fill(0),threshold]:new Array(size).fill(0));
let center=initial.slice();
const make=()=>{
   if(fixed){
      const q={...ref,...inherited,seconds};
      if(publicLaunch){
        const seed=Math.floor(rng()*2147483647),start=inclineStart(ref,seed);
        const trial={...q,x:ref.x+range*(start.x-ref.x),y:ref.y+range*(start.y-ref.y),yaw:ref.yaw+range*(start.yaw-ref.yaw),seed};
        if(courses){
          const grade=one(courses),old=terrain(ref),bank=terrain({grade,scale:ref.scale});
          trial.grade=grade;trial.x+=bank.origin-old.origin;
          trial.rocks=ref.rocks.map(([x,side,y,w,d,h])=>[x,side,y,w,d,h+(bank.h-old.h)/ref.scale]);
        }
        if(alter&&rng()<alter){
          trial.scale*=1+.08*jitter();trial.speed+=.11*jitter();trial.playerY+=.16*jitter();
          trial.rocks=trial.rocks.map(([x,side,y,w,d,h])=>[x+.05*jitter(),side,y+.056*jitter(),w,d,h+.064*jitter()]);
        }
        return trial;
      }
      if(spread){
         q.x+=spread*back*jitter();q.y+=spread*dy*jitter();
         q.yaw+=spread*angle*jitter();q.speed+=spread*ds*jitter();
         q.playerY+=spread*dpy*jitter();q.seed=Math.floor(rng()*1e9);
      }
      return q;
   }
   const grade=one(profiles),bank=terrain({grade}),px=x+dx*jitter(),length=span+dspan*jitter();
   const z=bank.probe(px,0)+high+dhigh*jitter();
   const rocks=[[px,side,edge+dedge*jitter(),length,.64,z]];
   return {id:5,grade,scale:1,reference,rocks,x:bank.origin+origin+back*jitter(),y:y+dy*jitter(),yaw:yaw+angle*jitter(),
     speed:speed+ds*jitter(),playerX,playerY:playerY+dpy*jitter(),seed:Math.floor(1e9*rng()),seconds,...inherited};
};
const finish=t=>t.deck>.27&&t.upright;
const fresh=t=>!t.stunTime&&t.bodyTime<.05&&!t.fall;
const brace=t=>t.motorPlant>=.05&&t.motorImpulse>8;
const clear=t=>finish(t)&&brace(t)&&fresh(t);
const meter=t=>{
  const held=sat(t.motorPlant/.125),weight=sat(t.motorImpulse/15),live=sat(t.motor/.245);
  const grip=held*.42+weight*.34+live*.24;
  const step=1.8*sat(t.motorStride/.115)+1.1*sat(t.motorRise/.082)+.48*sat((t.pressDX+.025)/.16);
  const stable=sat(t.deck/.49)+.52*Number(t.upright)+.57*Number(fresh(t));
  const success=finish(t)?1:0,good=clear(t)?1:0;
  const fraction=sat(t.progress/-t.origin);
  const cost=.065*Math.max(0,t.peak-22)+.48*sat(t.slip/.33)+.65*sat(t.low/.31);
  if(objective==='sustain'){
    const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
    const pass=Number(t.upright&&t.deck>=.4),safe=Number(fresh(t)),help=Number(p.plant>=.05&&p.impulse>=8);
    const gain=7*sat(p.stride/.063)+4*sat(p.recovery/.07)+4.5*sat(p.lift/.045);
    const sustained=3*sat(p.plant/.30)+1.5*sat((p.travel-.06)/.13)+2.6*sat(p.impulse/60);
    const qualification=6.5*Number(p.stride>.02)+3*Number(p.stride>.04&&p.lift>.01);
    return 1.7*fraction+stable+8*pass+2*Number(!!t.hit&&pass)+2.5*safe+
      pass*(3.4*safe+help*(1.8+gain+sustained+qualification))+.12*gain-.12*cost-2.4*sat(t.stunTime);
  }
  if(objective==='pressUp'){
    const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
    const pass=Number(t.upright&&t.deck>=.4),safe=Number(fresh(t)),help=Number(p.plant>=.05&&p.impulse>=8);
    const rise=.6*sat(p.stride/.04)+.4*sat(p.recovery/.05);
    const moving=9.5*rise+4.2*sat((p.lift+.008)/.045)+2*sat((p.travel-.03)/.09);
    const held=2.5*sat(p.plant/.22)+1.5*sat(p.impulse/48);
    return 1.25*fraction+stable+5.5*pass+1.2*Number(!!t.hit&&pass)+1.35*safe+
      pass*(2.8*safe+help*(3.7+held+moving+3*Number(p.stride>.02)))+
      .13*sat(p.plant/.12)*(moving+held)-.12*cost-1.2*sat(t.stunTime);
  }
  if(objective==='lift'){
    const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride,recovery:t.motorReturn,travel:t.motorTravel,lift:t.motorLift};
    const pass=Number(t.upright&&t.deck>=.4),safe=Number(fresh(t));
    const motion=3*sat(p.stride/.06)+4*sat(p.recovery/.07)+2.1*sat((p.lift+.015)/.053)+1.5*sat((p.travel-.035)/.085);
    const upright=3.5*sat(p.plant/.18)*sat(p.impulse/16)+1.7*sat(p.impulse/37)+1.5*Number(p.plant>=.05&&p.impulse>8);
    return fraction+stable+8.5*pass+1.6*Number(!!t.hit&&pass)+1.6*safe+
      pass*(3.4*safe+(motion+upright))+ .08*motion-.18*cost-1.5*sat(t.stunTime);
  }
  if(objective==='safe'){
    const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride,recovery:t.motorReturn};
    const pass=Number(t.upright&&t.deck>=.4),safe=Number(fresh(t)),touch=Number(t.hit?.force>0);
    return 2.5*fraction+stable+8*pass+2.5*pass*touch+4.6*pass*safe+1.8*safe+
      1.5*sat((t.minHead-.4)/.39)+1.2*sat(t.deck/.68)+1.15*sat((6.9-(t.firstDeck??7.2))/1.65)+
      pass*(1.8*sat(p.plant/.13)*sat(p.impulse/13)+.75*sat(p.recovery/.064))-
      1.6*sat(t.stunTime)-1.8*sat(t.bodyTime/.3)-.38*cost;
  }
  if(objective==='powered'){
    const p=t.beforeDeck??{plant:t.motorPlant,impulse:t.motorImpulse,stride:t.motorStride};
    const powered=p.plant>=.05&&p.impulse>=8;
    const use=sat(p.plant/.09)*sat(p.impulse/13),rise=sat(p.stride/.075);
    const pass=Number(t.upright&&t.deck>=.4),safe=Number(fresh(t));
    return fraction+.75*stable+7*pass+1.6*Number(!!t.hit&&pass)+1.8*safe+
      pass*(5.8*Number(powered)+3*use+3*safe*Number(powered)+4.8*rise)+1.1*use+
      .5*rise-.16*cost-1.5*sat(t.stunTime);
  }
  if(objective==='robust'){
    const push=sat(t.motorImpulse/14)*sat(t.motorPlant/.08);
    const finished=Number(t.upright&&t.deck>=.4),hit=Number(!!t.hit&&finished);
    return 2.2*fraction+1.3*stable+6*finished+1.7*hit+2.1*Number(fresh(t)&&finished)+
      (finished+.14)*(5.6*push+2.8*Number(brace(t))+2.4*step+1.5*sat(t.motor/.28)+1.5*sat(t.motorImpulse/35))-
      1.5*sat(t.bodyTime/.26)-1.6*sat(t.stunTime)-.28*cost;
  }
  if(objective==='drive'){
    const motion=3.6*sat(t.motorStride/.17)+1.8*sat(t.motorRise/.12)+1.7*sat((t.pressDX+.04)/.31)+1.1*sat((t.pressDZ+.02)/.12);
    const support=2.3*sat(t.motorPlant/.34)+1.6*sat(t.motor/.8)+1.4*sat(t.motorImpulse/87);
    return 1.8*fraction+1.65*stable+1.5*sat(t.deck/1.4)+2.2*success+(.85*success+.3)*(motion+support)+
      3*good*(2+step)+1.15*Number(!!t.hit?.part?.endsWith('_hand')&&success)+1.4*grip-
      cost-1.4*sat(t.bodyTime/.32)-1.1*sat(t.stunTime);
  }
  return 2.1*fraction+1.52*stable+1.9*success+.95*Number(t.hit?.force>0&&success)+
   3.6*grip+1.6*step+success*(6.5*grip+1.25*step)+good*(3.7+2*step)-
   cost-1.4*sat(t.bodyTime/.32)-1.1*sat(t.stunTime);
};
const counts=r=>({n:r.length,deck:r.filter(finish).length,active:r.filter(brace).length,
  clean:r.filter(clear).length,moving:r.filter(t=>clear(t)&&t.motorStride>.028).length,
  mean:avg(r.map(meter)),peak:Math.max(0,...r.filter(clear).map(t=>t.motorStride))});
const worker=pool(workers),archive=new Map(),screen=Array.from({length:panel},make);
await save(dir+'init',{opts,seed,initial,screen:screen.map(({weights,response,push,flank,route,...s})=>s)});
let peak=-99,score=-99,validation=center,found=0;
async function batch(candidates,scenes){
 const rows=candidates.map(()=>[]);
 // Each worker holds one approach state. Group all mutations of that state
 // before asking the worker to simulate a fresh launch or a new slope.
 const width=scenes.length===1?1:workers;
 for(let j=0;j<scenes.length;j+=width){
   const group=scenes.slice(j,j+workers);
   const samples=await worker.run(candidates.flatMap(flank=>group.map(scene=>({...scene,[layer]:flank,branch:pressure?'pressure':'flank',quick}))));
   for(let k=0;k<candidates.length;k++)rows[k].push(...samples.slice(k*group.length,(k+1)*group.length));
 }
 return rows.map((runs,i)=>{
    const values=runs.map(meter),w=candidates[i];
    const rank=.91*avg(values)+.09*Math.min(...values)-.82*avg(w.map(v=>v*v));
    return {w,runs,rank};
 });
}
function mutate(parent,sigma){
 const mode=rng(),width=sigma*(.42+1.12*rng()),group=Math.floor((pressure?10:axes)*rng()),sparse=.16+.78*rng();
 return parent.map((_,j)=>{
    if(pressure&&j===320)return bell()*width*.24;
    const columns=pressure?32:senses,a=Math.floor(j/columns),k=j%columns;
    if(knobs==='grip'&&![0,7,8,9,10,11,13,18,19,21,22,23].includes(k)||knobs==='few'&&![0,3,4,6,7,11,17,21].includes(k)||knobs==='arm'&&a>=4||knobs==='core'&&a<4||knobs==='bias'&&k>0)return 0;
    if(mode<.3&&a!==group||mode>=.3&&mode<.50&&k>0||mode>=.5&&mode<.66&&a>=4)return 0;
    if(k&&rng()>sparse)return 0;
    return width*bell()*(k===0?2.25:k===11?1.7:1);
 });
}
async function remember(item,scenes,g){
 for(const [i,t] of item.runs.entries()){
    const scene=scenes[i],val=meter(t);
    if(clear(t)){
      const key=(objective==='sustain'?[Math.floor(75*t.motorStride),Math.floor(10*t.motorPlant),Math.floor(48*t.motorRise),scene.grade]:
       [Math.floor(12*t.motorStride),Math.floor(8*t.motorPlant),Math.floor(8*t.motorRise),scene.grade]).join('/');
      const old=archive.get(key);
      if(!old||old.rank<item.rank)archive.set(key,{rank:item.rank,w:item.w});
      found++;
    }
    if(val>peak){
       peak=val;
       await save(dir+'film',{...scene,[layer]:item.w,run:t,g,score:val});
    }
 }
}
try{
 for(let g=1;g<=stop;g++){
   const scenes=Array.from({length:reps},make),step=sigma*(noise+(1-noise)*(1-g/gens)**.85);
   const candidates=[center,validation];
   while(candidates.length<pop){
     const parent=archive.size&&rng()<archiveRate?one([...archive.values()]).w:center;
     const delta=mutate(parent,step);
     for(const sign of [1,-1])if(candidates.length<pop)candidates.push(parent.map((v,j)=>pressure&&j===320?Math.max(.002,Math.min(.22,v+sign*delta[j])):v+sign*delta[j]));
   }
   const rows=await batch(candidates,scenes),base=rows[0].rank;
   rows.sort((a,b)=>b.rank-a.rank);
   for(const item of rows)await remember(item,scenes,g);
   let leaders=rows;
   if(refine){
      const checks=Array.from({length:refine},make);
      const shortlist=rows.slice(0,Math.max(4,Math.ceil(rows.length*.24)));
      if(!shortlist.some(t=>t.w===center))shortlist.push(rows.find(t=>t.w===center));
      if(!shortlist.some(t=>t.w===validation))shortlist.push(rows.find(t=>t.w===validation));
      leaders=await batch(shortlist.map(t=>t.w),checks);
      for(const [j,t] of leaders.entries())t.rank=(refine*t.rank+reps*shortlist[j].rank)/(reps+refine);
      leaders.sort((a,b)=>b.rank-a.rank);
   }
   const n=Math.max(1,Math.ceil(pop*elite)),top=leaders.slice(0,n);
   center=center.map((v,j)=>carry*v+(1-carry)*sum(top.map((row,k)=>(n-k)*row.w[j]))*2/(n*(n+1)));
   await save(dir+'center',{...inherited,[layer]:center,g});
   if(g===1||g%check===0||g===gens){
      const choices=[center,leaders[0].w,validation];
      const test=await batch(choices,screen);
      test.sort((a,b)=>b.rank-a.rank);
      const best=test[0],stats=counts(best.runs);
      if(best.rank>score){
        score=best.rank;validation=best.w;
        await save(dir+'best',{...inherited,[layer]:best.w,validation:stats,g,rank:score});
      }
      console.log('validation',g,JSON.stringify(stats));
   }
   if(!quiet||g%5===0)console.log(JSON.stringify({g,base,best:rows[0].rank,val:score,archive:archive.size,found,peak,...counts(rows.flatMap(r=>r.runs))},(k,v)=>typeof v==='number'?+v.toFixed(4):v));
 }
}finally{await worker.close()}
