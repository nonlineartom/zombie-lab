// Rank search with repeated common starts, mirrored mutations, and a novelty
// archive keyed only by accomplished states under real simultaneous loading.
import {mkdir,appendFile} from 'node:fs/promises';
import {pool,rand,save,read,root} from './palms-pool.mjs';
import {terrain} from './palms-terrain.mjs';
import {inputs,outputs,policySize} from './palms-policy.mjs';
const [name,opts='{}']=process.argv.slice(2);
const {
 id=5,grades=['slope'],scales=[1],workers=3,reps=4,pop=15,gens=64,seconds=5.8,seed=13391,
 sigma=.16,elite=.16,carry=.45,source,sourceIndex=0,fixed=false,weightsOnly=false,
 back=1.43,dx=.80,y=0,dy=.50,yaw=0,angle=.30,speed=1.13,ds=.44,playerX=1.2,playerY=0,dpy=.36,
 objective='hybrid',anchor,reaction=false,recover=false,elevated=false,noise=.25,frozen=[],sparse=.45,early=false,quick=true,threshold=.042,stash=.13,
 reference,rocks,branch=false,jitter=0,shapeJitter=0,showWin=.055}=JSON.parse(opts);
const random=rand(seed),half=()=>random()-.5,one=arr=>arr[Math.floor(random()*arr.length)];
const bell=()=>Math.sqrt(-2*Math.log(1-random()))*Math.sin(2*Math.PI*random());
const avg=arr=>arr.reduce((a,b)=>a+b,0)/arr.length;
const sat=x=>Math.max(0,Math.min(1,x));
const choose=async p=>{const t=await read(p);return Array.isArray(t)?t[sourceIndex]:t};
const prior=source?await choose(source):null,ref=anchor?await choose(anchor):prior;
let center=(recover?prior?.push:reaction?prior?.response:prior?.weights)?.slice()??new Array(policySize).fill(0);
if(center.length===policySize)center.push(threshold);
const state0=center.slice();
const controller=w=>recover?{weights:ref.weights,response:ref.response,push:w,elevated}:reaction?{weights:ref.weights,response:w}:{weights:w};
const folder=name+'/',archive=new Map();
function scene(j){
 if(ref&&(fixed||anchor&&!j)&&!weightsOnly){
   const {weights,run,...o}=ref;
   if(jitter&&j){
      o.x+=jitter*half();o.y+=jitter*half();o.yaw+=jitter*half()*.5;
      o.speed+=jitter*half()*.5;o.playerY+=jitter*half()*.5;o.seed=Math.floor(1e9*random());
      if(shapeJitter&&j%2){
        o.scale=(o.scale??1)+shapeJitter*half();
        o.rocks=o.rocks?.map(([x,s,y,w,d,z])=>[x+shapeJitter*half(),s,y+shapeJitter*half(),w,d,z+shapeJitter*half()]);
      }
   }
   return {...o,seconds,quick};
 }
 const grade=one(grades),scale=one(scales),bank=terrain({grade,scale});
 return {id,reference,grade,scale,rocks,x:bank.origin-back+dx*half(),y:y+dy*half(),yaw:yaw+angle*half(),speed:speed+ds*half(),
   seed:Math.floor(1e9*random()),playerX,playerY:playerY+dpy*half(),seconds,quick};
}
const key=t=>[Math.floor(5*t.highestFoot),Math.floor(4*t.progress),t.held.map(n=>+(n>.05)).join(''),Math.floor(4*t.carry),+(t.deck>.22)].join('/');
function score(t){
 const feet=sat(t.highestFoot/t.height),path=sat(t.progress/-t.origin),walk=sat(t.walk/-t.origin);
 const height=sat(t.highRoot/t.height),balance=sat(t.standing/t.time);
 const grip=sat(t.loaded/.23),sustain=sat(Math.max(...t.held)/.18),weight=sat(t.stable/.045);
 const useful=sat(t.carry/.55),lift=sat(t.vertical/.32),forward=sat(t.displace/.51);
 const quality=.65*grip+.53*sustain+.72*weight+.72*sat(t.move/.12)+.83*sat(t.palmWork/.027);
 const near=.35*sat((.68-t.minHandGap)/.65)+.27*sat(t.near/.29);
 const grade=3.8*feet+2.0*path+1.65*height+1.3*walk;
 const assist=(quality+.63*near)*(.20+.8*sat(path*1.3))+(2.2*useful+.95*lift+.92*forward)*sat(t.loaded/.11);
 const stable=1.1*Number(t.upright)+.75*balance-.96*sat(t.low/.37)-.48*sat(t.bodyTime/.42);
 const strain=.04*Math.max(0,t.peak-23)+.57*sat(t.slip/.35)+.65*sat(t.footSlip/.57);
 const summit=4*sat(t.deck/.38)+2*Number(t.hit?.force>1&&t.deck>.18)+4*sat(t.goodDeck/.35)*sat(t.loaded/.10);
 const discovery=t.loaded>.055&&t.carry>.06?.85/Math.sqrt(1+(archive.get(key(t))?.count??0)):0;
 const A=objective==='rise'?.38:objective==='grasp'?1.8:objective==='dexterous'?1.5:1;
 const G=objective==='grasp'?.69:objective==='rise'?1.4:1;
 const brace=1.1*sat(t.loadedX/.12)+1.3*sat(t.loadedZ/.06)+.65*sat(t.loadedLift/.08)+.35*sat(t.palmImpulse/12);
 const travel=.6*sat(t.displace/.9)+1.6*sat(t.vertical/.52)+.7*sat(t.carry/.82);
 const clean=t.goodDeck>.3&&t.loaded>.11&&t.carry>.29&&t.upright?5:0;
 if(objective==='motor'){
    const stance=t.deck>.3&&t.upright,clean=!t.stunTime&&!t.fall&&t.bodyTime<.03;
    const force=sat(t.motorImpulse/17)*sat(t.motorPlant/.095);
    const move=6*sat(t.motorStride/.16)+3.8*sat(t.motorRise/.128)+2.7*sat(t.motorPlant/.29)+2*sat(t.motorImpulse/65);
    const gain=2*sat((t.pressDX+.035)/.22)+2*sat((t.pressDZ+.015)/.135)+1.25*sat((t.minHead-.44)/.28);
    return (.38+.32*stance+.3*(stance&&clean))*(move+gain)+4.5*force+1.8*sat(t.motor/.44)+
       (stance?5.5+3*force+2.5*clean+1.2*Number(t.hit?.force>0):0)+1.8*clean+1.3*sat(t.deck/.44)+
       .33*grade+.55*stable+.18*travel-.5*strain-.31*Math.max(0,t.peak-24);
 }
 if(objective==='advance'){
    const stance=t.deck>.25&&t.upright,live=t.stunTime===0&&t.bodyTime<.04;
    const grip=sat(t.active/.14)*sat(t.activeImpulse/12);
    const advance=6.5*sat(t.stride/.12)+2.2*sat(t.maxActiveRise/.095)+1.1*sat(t.maxPlant/.14)+.8*sat(t.maxActiveX/.13);
    const total=2*sat((t.pressDX+.055)/.17)+1.1*sat((t.pressDZ+.04)/.11);
    return (advance+total)*(stance?1:.45)+2*grip+1.7*sat(t.activeImpulse/37)+
      (stance?6.4+3.6*grip+3*Number(live)+1.8*Number(t.hit?.force>0):0)+
      2.8*sat(t.deck/.45)+2.2*Number(live)+.57*grade+1.1*stable+.33*travel+.36*assist-
      .5*strain-.28*Math.max(0,t.peak-24);
 }
 if(objective==='balance'){
    const finish=t.deck>.27&&t.upright;
    const useful=sat(t.active/.17)*sat(t.activeImpulse/10);
    const push=2*sat(t.stride/.075)+1.6*sat(t.maxActiveRise/.11)+1.15*sat(t.maxPlant/.14);
    const hold=2*sat((t.bestHead-.55)/.46)+4.8*sat((t.forwardZ-.82)/.68)+2*sat((t.healthyX+.28)/.7);
    return (finish?11+2*Number(t.hit?.force>0)+1.2*Number(t.hit?.part?.includes('hand')):0)+2.2*sat(t.deck/.5)+
      2.7*useful+push+hold+3.1*Number(!t.stunTime)+2.3*Number(t.bodyTime<.04)+1.1*Number(t.upright)+
      1.7*sat(t.above/.45)+.52*sat(t.after/.85)+.23*grade-strain-.16*Math.max(0,t.peak-27);
 }
 if(objective==='active'||objective==='athletic'){
    const summit=t.deck>.3&&t.upright,press=sat(t.active/.17)*sat(t.activeImpulse/8);
    const step=4.6*sat(t.stride/.08)+2.3*sat(t.maxActiveRise/.13)+1.6*sat(t.maxActiveX/.15)+1.8*sat(t.maxPlant/.20);
    const clean=2.4*Number(t.bodyTime<.06)+1.5*Number(!t.stunTime);
    const gained=1.7*sat(t.after/.64)+1.6*sat(t.above/.35)+.8*sat(t.duo/.11);
    const margin=objective==='athletic'?4.6*sat((t.minHead-.25)/.32)+3.4*sat((t.healthyX+.38)/.8)+
       2.3*sat(t.healthyRise/.31)+5.5*Number(!t.stunTime&&summit):0;
    return margin+(summit?10+2.6*Number(t.hit?.force>0)+1.3*Number(t.hit?.part?.includes('hand')):0)+2.7*sat(t.deck/.5)+
      2.6*press+step*(summit?.45+.55*press:.3)+gained+clean+.44*grade+stable*.55-strain-.2*Math.max(0,t.peak-25);
 }
 if(objective==='press'){
    const gain=8*sat(t.riseOnHand/.17)+3.5*sat(t.goOnHand/.19)+2.4*sat(t.pressDZ/.13)+1.2*sat(t.duo/.30);
    const success=t.upright&&t.bodyTime<.08&&t.deck>.32;
    const atTop=success?10+2.7*Number(t.hit?.force>0)+1.3*Number(t.hit?.part?.includes('hand')):0;
    return atTop+gain*(success?1:.42)+1.4*sat(t.braced/.35)+2.3*sat(t.above/.5)+1.7*sat(t.after/.68)+
      2.6*sat(t.deck/.54)+.36*grade+.38*stable-strain-.20*Math.max(0,t.peak-24);
 }
 if(recover)return G*grade+.68*assist+1.3*stable+1.65*summit+clean+discovery-strain+.8*brace+travel+
    3.6*sat(t.highRoot/t.height)+2.6*sat(1+t.maxUpX)+.9*sat(t.peakContact/.8)+.7*sat(Math.max(...t.held)/.15);
 return G*grade+A*assist+stable+summit+clean+discovery-strain+(reaction?1:.33)*(brace+travel);
}
const perf=t=>score(t)+2*sat(t.loaded/.18)*sat(t.vertical/.34)+2*sat(t.carry/.6)+.45*sat(t.stable/.08);
const record=async (file,g,weights,cfg,t,fitness)=>{
 const {quick:_,...rest}=cfg;
 const entry={...rest,...controller(weights),g,fitness,run:t};
 await save(folder+file,entry);return entry;
};
await mkdir(new URL(folder,root),{recursive:true});
await save(folder+'init',{opts:JSON.parse(opts),seed,state0});
const work=pool(workers);
let best=-100,film=-100,summit=-100,grip=-100,bridge=-100,steady=-100,high=-100,num=0;
try{
 for(let g=1;g<=gens;g++){
   const scenes=Array.from({length:reps},(_,j)=>scene(j));
   const candidates=[center],step=sigma*(noise+(1-noise)*(1-g/gens)**.82);
   const shelf=[...archive.values()].sort((a,b)=>b.fitness-a.fitness).slice(0,12);
   while(candidates.length<pop){
      const parent=shelf.length&&random()<stash?one(shelf).weights:center;
      const freq=.15+(1-sparse*.52)*random(),width=step*(.45+1.3*random());
      const mode=random(),index=Math.floor(outputs*random());
      const delta=parent.map((_,j)=>{
        if(j===policySize)return bell()*width*.31;
        const k=Math.floor(j/inputs);
        if(frozen.includes(k)||random()>freq)return 0;
        if(mode<.23&&index!==k||mode>=.23&&mode<.41&&k<6||mode>=.41&&mode<.58&&k>=6)return 0;
        const local=j%inputs;
        return width*bell()*(local===0?1.55:local>=8&&local<12?1.2:1);
      });
      for(const sign of [1,-1]){
        if(candidates.length===pop)break;
        candidates.push(parent.map((v,j)=>j===policySize?Math.max(.004,Math.min(recover?1.55:.64,v+sign*delta[j])):v+sign*delta[j]));
      }
   }
   const runs=await work.run(candidates.flatMap(weights=>scenes.map(s=>({...s,...controller(weights),branch:branch&&recover&&!elevated}))));
   const ranked=candidates.map((weights,i)=>{
     const rows=runs.slice(i*reps,(i+1)*reps);
     const values=rows.map(score);
     const fitness=.82*avg(values)+.13*Math.max(...values)+.05*Math.min(...values)-.33*avg(weights.map(v=>v*v));
     return {weights,fitness,rows};
   });
   const base=ranked[0].fitness;
   ranked.sort((a,b)=>b.fitness-a.fitness);
   for(const {weights,fitness,rows} of ranked)for(const [i,t] of rows.entries()){
     const scene=scenes[i],value=perf(t)+.10*fitness;
     if(t.loaded>.035&&t.carry>.02){
       const old=archive.get(key(t));
       if(!old||old.fitness<fitness)archive.set(key(t),{fitness,weights,count:(old?.count??0)+1});else old.count++;
     }
     const dex=2*t.carry+Math.min(.4,t.loaded)+1.75*t.vertical+.45*t.highestFoot+t.move+.58*(t.deck>.17)+.48*t.upright;
     if(t.loaded>.05&&dex>grip){grip=dex;await record('palm',g,weights,scene,t,fitness)}
     const follow=t.carry+t.vertical*.7+.27*sat(t.loaded/.10)+.28*t.move+.18*t.highestFoot;
     if(t.loaded>.015&&follow>bridge){bridge=follow;await record('bridge',g,weights,scene,t,fitness)}
     const balance=t.carry+1.1*t.vertical+t.highestFoot+.35*t.highRoot+.55*sat(t.loaded/.065)+.23*sat(t.stable/.041)+.5*(t.deck>.18);
     if(t.upright&&t.low<.04&&t.loaded>.008&&balance>steady){steady=balance;await record('steady',g,weights,scene,t,fitness)}
     if(t.highestFoot>high){high=t.highestFoot;await record('high',g,weights,scene,t,fitness)}
     const up=t.highestFoot+t.highRoot+.45*t.progress+.5*t.upright+.4*sat(t.deck/.45);
     if(up>summit){summit=up;await record('height',g,weights,scene,t,fitness)}
     if(value>film){
       film=value;const entry=await record('film',g,weights,scene,t,fitness);
       await appendFile(new URL(folder+'best.jsonl',root),JSON.stringify(entry)+'\n');
     }
     const won=objective==='motor'?t.motorPlant>.12&&t.motorImpulse>17&&t.motorStride>showWin&&t.deck>.3&&t.upright&&!t.stunTime&&!t.fall&&t.bodyTime<.03&&t.hit?.force>0:
       objective==='advance'?t.maxPlant>.055&&t.activeImpulse>9&&t.stride>showWin&&t.deck>.25&&t.upright&&!t.stunTime&&t.bodyTime<.04&&t.hit?.force>0:
       objective==='balance'?t.active>.12&&t.deck>.36&&t.upright&&!t.stunTime&&t.bodyTime<.08&&t.hit?.force>0:
       objective==='athletic'?t.active>.09&&t.maxActiveRise>.045&&t.deck>.35&&t.upright&&!t.stunTime&&t.bodyTime<.06&&t.hit?.force>0:
       objective==='active'?t.active>.12&&t.stride>.043&&t.deck>.36&&t.upright&&t.bodyTime<.08&&t.hit?.force>0:
       objective==='press'?t.riseOnHand>.075&&t.braced>.16&&t.deck>.36&&t.upright&&t.bodyTime<.08&&t.hit?.force>0:
       t.loaded>.085&&t.carry>.23&&t.deck>.22&&t.upright&&t.low<.1;
     if(won){
       if(++num<=6)await record('success'+num,g,weights,scene,t,fitness);
     }
   }
   if(ranked[0].fitness>best){
     best=ranked[0].fitness;await save(folder+'best',{g,scenes,...ranked[0]});
   }
   const n=Math.max(1,Math.ceil(pop*elite)),leaders=ranked.slice(0,n);
   center=center.map((v,j)=>carry*v+(1-carry)*leaders.reduce((s,a,k)=>s+(n-k)*a.weights[j],0)*2/(n*(n+1)));
   await save(folder+'center',{g,...controller(center)});
   if(g%12===0)await save(folder+'step'+g,{g,...controller(center)});
   const summary={g,base,fit:runs.filter(t=>!t.stunTime&&t.deck>.2&&t.upright).length,stride:Math.max(0,...runs.filter(t=>t.deck>.2&&t.upright).map(t=>t.stride)),win:ranked[0].fitness,loaded:avg(runs.map(t=>+(t.loaded>.04))),mean:avg(runs.map(t=>t.highestFoot)),ascent:Math.max(...runs.map(t=>t.highestFoot)),
    reach:Math.max(...runs.map(t=>t.carry)),deck:runs.filter(t=>t.deck>.20).length,push:Math.max(0,...runs.filter(t=>t.deck>.2&&t.upright).map(t=>t.riseOnHand)),stay:runs.filter(t=>t.upright).length,grip,summit,best,film,num,bridge,steady,high};
   await appendFile(new URL(folder+'scores.jsonl',root),JSON.stringify(summary)+'\n');
   console.log(JSON.stringify(summary,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
   if(early&&num)break;
 }
}finally{await work.close()}
