import {initialize,workerOptions} from './startup.mjs';
// Climb curriculum. Only the teenager's residual is fitted. A branch can
// begin just before contact. Each export is tested again from the floor.
import assert from 'node:assert/strict';
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {laboratory,checkStart,checkEnd,encode} from './siege.mjs';
import {forkPack} from './fork-pack.mjs';
import {RaisedReach} from '../src/activeClimb.ts';
import {EXTRA,IN} from '../src/loadPolicy.ts';
import {handWeights,handFeatures} from '../src/handSupport.ts';
const home=new URL('../../evidence/siege/',import.meta.url);
const blank=()=>Array(handWeights).fill(0);
const sat=x=>Math.max(0,Math.min(1,x));
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
export async function trainer({seed,mode,assembly,policy='platform',brace=true,seconds=1.5,gate=.01,range=1.24,sensor='rise',pre=[],team=false,aid=[],press=false,senseFeet=false,goal='climb'}){
  const h=await(await laboratory())({mode,assembly,policy,brace,senseFeet,press,dense:true});
  const {pack:{sims,model,data},trial:p}=h,i=h.cast.findIndex(w=>w.id==='hoodie_teen'),s=sims[i],n=sims.length;
  assert.equal(i,5);
  const build=w=>new RaisedReach(s,w,()=>p.motorLoad(i,w.sensor));
  const layers=pre.map(build),newcomer=team?null:build({range,gate,sensor,weights:blank()});
  // The pack reflex senses another body's rise through the existing
  // social input in LoadPolicy. No clock or individual identity.
  const extra=aid.flatMap(a=>[...a.weights,-a.gate]);
  const weights0=[...p.options.weights,...extra];
  const install=w=>{
    if(team)p.weights=[...weights0,...w,-gate];
    else newcomer.reset(w);
  };
  function ready(){
    if(newcomer)return newcomer.activation(s)>0;
    for(const b of sims)if(data.qpos[b.rootQ+2]-model.qpos0[b.rootQ+2]>gate)return true;
    return false;
  }
  h.extraMotors={i,act:a=>{
    for(const l of layers)a=l.act(s,a);
    return newcomer?newcomer.act(s,a):a;
  },afterStep(){}};
  const toes=['l','r'].map(k=>3*h.pack.mj.mj_name2id(model,1,k+'_foot'+s.suffix));
  const shoulder=['l','r'].map(k=>3*h.pack.mj.mj_name2id(model,1,k+'_upper_arm'+s.suffix));
  const hands=p.tips[i].filter(t=>t.l>0);
  const start=weights=>{
    h.reset(seed,false,team?[...weights0,...weights,-gate]:weights0);checkStart(h);
    pre.forEach((c,j)=>layers[j].reset(c.weights));install(weights);
    for(let j=0;j<650;j++){
      if(ready())return h.ticks;
      h.tick();
    }
    throw Error('No sensory activation');
  };
  const from=start(team?Array(EXTRA).fill(0):blank()),resume=forkPack(h,layers);
  const end=from+Math.round(seconds*50);
  function roll(w,full=false,more=0){
    if(full)assert.equal(start(w),from);
    else {resume();install(w)}
    const q=data.qpos,x=data.xpos,G=data.geom_xpos,R=data.geom_xmat,a=h.actors[i],stack=p.stack;
    let max=-1,high=-1,solid=-1,goalGap=10,limbGap=10,reach=10,up=0,load=0,span=0,held=0,both=0;
    let power=0,rise=-1,point=0,score=-50,front=0,award=0,worked=0,ever=-1,at=0,footing=0;
    let palms=0,steadied=0,after=-1,started=0,fresh=-1,posture=0;
    const onto=new Set();let last=-1,contact=false;
    let highTime=0,work=0,climb=0,stability=0,recovery=0,rally=-1,confidence=0;
    // Track how much of a step is retained while another body takes load.
    // Multiple contacts on the same supporter count as one foothold.
    const steps=new Map();
    while(h.ticks<end+more){
      h.tick();
      const z=q[s.rootQ+2]-s.restPelvis;
      const lim=s.pelvisR()[8],hard=sat((lim-.36)/.47)*sat((z+.4)*4);
      if(s.out>0||lim<.05||z<-.59)break;
      const floor=h.trial.h+.15;
      const dist=(xx,yy,zz)=>Math.hypot(Math.max(0,Math.hypot(xx-h.player.x,yy-h.player.y)-.22),Math.max(0,floor-zz));
      const dx=h.player.x-a.x,dy=h.player.y-a.y;
      const gap=Math.hypot(dx,dy);
      const near=Math.min(...shoulder.map(j=>dist(x[j],x[j+1],x[j+2])));
      let hand=9;
      for(const {g,r,l} of hands)for(let sigma=-1;sigma<=1;sigma+=2){
        hand=Math.min(hand,dist(G[3*g]+sigma*R[g*9+2]*l,G[3*g+1]+sigma*R[g*9+5]*l,G[3*g+2]+sigma*R[g*9+8]*l)-r);
      }
      let sole=0,base=-1,edge=0,age=0,second=0;
      for(let j=0;j<n;j++){
        const k=i*n+j,v=stack.sole[k];
        if(v>sole){second=sole;sole=v;age=stack.age[k];base=j;edge=stack.z[k]}
        else if(v>second)second=v;
      }
      const raised=Math.min(x[toes[0]+2],x[toes[1]+2]);
      const standing=a.up&&s.out<=0;
      const supported=standing&&sole>=.15;
      const planted=supported&&age>=3;
      const weight=planted?sat(sole*2.8):0;
      if(standing){
        up+=.02;max=Math.max(max,z);front=Math.max(front,2-gap);
        limbGap=Math.min(limbGap,hand);reach=Math.min(reach,near);
      }
      if(goal==='palm'&&standing){
        const pressure=p.motorLoad(i,'palm');
        const supportedArm=sat(pressure*4);
        const v=data.qvel[s.rootV+2];
        if(pressure>.13){
          started=1;palms+=.02;
          steadied+=.02*sat(1.2-Math.abs(v))*sat(4*(z+.18));
        }
        if(started){
          after=Math.max(after,z);
          if(planted)fresh=Math.max(fresh,z);
          posture+=.02*sat((z+.17)*3.4)*sat(1.19-Math.abs(v))*(.53+.27*supportedArm+.30*weight);
        }
      }
      if(supported){
        if(last===base)span+=.02;else span=.02;
        held=Math.max(held,span);
        if(z>high){high=z;point=h.time}
        load+=.02;
        if(planted){
          onto.add(base);both+=.02*+(second>.1);
          if(z>solid){solid=z;at=h.time}
          goalGap=Math.min(goalGap,hand);
          footing=Math.max(footing,raised);
          if(z>.085&&a.supported)worked+=.02;
          if(goal==='balance'||goal==='regain'){
            const elevated=sat((z-.09)*4),steady=sat((lim-.64)*3);
            if(goal==='regain'){
              confidence+=.02*sat(sole*3)*steady*sat(5*z);
              const rise=sat((z-.09)*7)*steady;
              recovery+=.02*rise*(4*z+.61*sat(.92-Math.abs(data.qvel[s.rootV+2]))+.29*sat(second*3));
              rally=Math.max(rally,z+.2*edge+.17*rise+.07*sat(raised*2));
            }
            const u=.02*sat(sole*3)*steady;
            const credit=steps.get(base)??{time:0,z:-1};
            credit.time+=u;credit.z=Math.max(credit.z,z);steps.set(base,credit);
            highTime+=u*elevated;
            work+=u*(Math.max(.01,z)*3+Math.min(.8,edge)*1.3+sat((2.4-hand)*.64))*elevated;
            stability+=u*sat(1.2-Math.abs(data.qvel[s.rootV+2]))*elevated;
            climb=Math.max(climb,z+Math.min(.9,edge)*.46+.27*sat(raised*2));
          }
          ever=Math.max(ever,z+.28*edge);
        }
        last=base;
      }else{last=-1;span=0}
      if(h.ticks%3===0)power+=s.effort().power*.06;
      if(standing&&a.supported)rise=Math.max(rise,z);
      const catches=(3.6+z*7+1.9*sat(raised*4)+.88*sat(edge*3))*weight;
      const air=(p.pushOff?.i===i||p.assisted?.i===i)?5:0;
      let raw=hard*(Math.min(1.3,2.2-gap)*1.4+4*(2.05-near)+3.6*z+1.4*(2.05-hand)+.8*sat((raised-.05)*5));
      if(goal==='balance'||goal==='regain'){
        const v=Math.max(0,Math.min(2.7,data.qvel[s.rootV+2]));
        raw=hard*(6*(2.12-hand)+13*z+3.2*(2.1-near)+3.2*sat(raised*2)+4.3*v*v/19.62)
          +weight*(1.2+4.6*edge+3*z)+1.2*sat(span*4);
      }else if(goal==='palm'){
        const v=Math.max(0,Math.min(2.7,data.qvel[s.rootV+2]));
        raw=hard*(6*(2.12-hand)+13.5*z+4.2*(2.19-near)+5*sat(raised*2)+3.2*v*v/19.62)
           +weight*(3+5.8*edge+4*z)+2.4*sat(span*3);
      }else if(goal==='raise'){
        const v=Math.min(2.5,Math.max(0,data.qvel[s.rootV+2]));
        const projected=z+v*v/19.62;
        raw=hard*(4*(2.2-near)+12*z+10*projected+4.7*(2.06-hand)+4*sat(raised*1.6))
          +weight*(1.8+7*edge+1.9*projected)+1.25*sat(span*4)+2*sat(raised);
      }else if(goal==='mantle'){
        // A hand pointing up with the legs still dangling scores poorly.
        // Seek higher support and drive the trunk upward while carrying it.
        const v=Math.max(0,Math.min(3,data.qvel[s.rootV+2])),projected=z+.5*v*v/9.81;
        raw=hard*(8*(2.2-near)+12*z+8*projected+6*(2.12-hand)+3*sat(raised*1.28))
          +weight*(2+7*edge+2.5*projected+1.2*sat(raised*2))+3*sat(span*3);
      }else if(goal==='spring'){
        const v=Math.max(0,Math.min(3,data.qvel[s.rootV+2]));
        const proj=z+v*v/19.62;
        raw=hard*(10.2*(2.06-hand)+5*(2.15-near)+16*z+5*proj+1.7*sat(raised*3.4))*sat(load*7)+weight*(2.05+3*proj);
      }
      else if(goal==='vault'){
        // A load can culminate in a push-off. A high hand by itself is not
        // scored here, unless the teenager has carried weight on a foot.
        raw=hard*(7.5*(2.1-near)+10*z+3.5*sat((raised-.08)*4)+6.5*(2.05-hand))*sat(load*8)+1.32*catches;
      }
      else if(goal==='reach')raw+=hard*(5*(2.2-hand)+2*z)+.56*catches;
      else if(goal==='step')raw+=1.1*catches+hard*(3.2*sat(raised*3)+2.2*(1.6-gap));
      else raw+=catches;
      if(raw>score)score=raw;
      if(planted)award=Math.max(award,catches+2.8*(2.07-hand));
      if(p.strike?.i===i){contact=true;score=Math.max(score,40+air)}
    }
    checkEnd(h);
    score+=1.22*sat(held*2.6)+1.63*sat(worked*4)+.39*sat(up/seconds)+1.1*sat((high+.05)*3)
       +1.43*sat(Math.max(0,solid)*6)+.45*award+1.48*sat(both*4)+.51*onto.size-.022*power/Math.max(.4,up);
    if(goal==='balance'||goal==='regain'){
      const second=[...steps.values()].map(a=>sat(a.time*4.5)*sat((a.z-.035)*3)).sort((a,b)=>b-a);
      score+=6.5*max+8*solid+8*climb+3.8*work+3.6*highTime+4*stability+
        3.1*footing+5*sat(both*4)+1.2*up+.7*held+5.1*(second[1]??0)+1.6*(2.1-limbGap);
    }
    if(goal==='regain')score+=16*rally+16*solid+11*confidence+13*recovery+
      3.7*load+3.8*sat(held*.78)+2.7*up+4*sat(both*3)+1.8*sat(onto.size*.6);
    if(goal==='palm')score+=
      10*sat(palms*1.4)+8*steadied+12*posture+13*after+6.4*rise+
      11*sat((fresh+.12)*3.2)+3.7*load+4.1*sat(held*1.35)+2*up+4*sat(both*3)+.85*onto.size;
    if(goal==='raise')score+=9*max+4*high+4*solid+1.15*up+1.85*load+1.15*held+5.1*footing
      +2*(2-reach)+1.85*(2-limbGap)+1.7*sat(both*2.6)+1.08*onto.size;
    if(goal==='mantle')score+=11*max+5*high+6*solid+2.35*up+1.05*load+1.25*held+3.2*footing
      +3*(2-reach)+1.3*(2-limbGap)+1.7*sat(both*2.6)+.56*onto.size;
    if(goal==='spring')score+=11*sat((max+.02)*1.47)+3*sat((high+.02)*2.8)+.64*up+.7*sat(worked*4.1)+1.2*(2.05-limbGap);
    if(goal==='vault')score+=8*sat((max+.025)*2.5)+6*sat((solid+.025)*3.5)+1.5*sat(held*2.7)+.81*up+1.9*sat(worked*4.1);
    if(goal==='step')score+=1.86*sat(held)+1.31*onto.size+.85*sat(both*5)+.6*up;
    if(goal==='reach')score+=3.2*(2.15-limbGap);
    return {score,...goal==='palm'?{palms,steadied,after,fresh,posture}:{},...goal==='balance'||goal==='regain'?{highTime,work,climb,stability,recovery,rally,confidence}:{},max,high,point,solid,at,ever,goalGap,limbGap,reach,rise,footing,front,up,load,held,worked,both,onto:[...onto],contact,power};
  }
  return {roll,from,done:()=>h.dispose()};
}
if(workerData?.clutch){
  const sim=await initialize(()=>trainer(workerData.cfg));
  const b=workerData.cfg.team?Array(EXTRA).fill(0):blank(),first=sim.roll(b,true);
  assert.deepEqual(sim.roll(b),first);
  parentPort.on('message',task=>{
    if(!task){sim.done();parentPort.close();return}
    const {w,full}=task;
    parentPort.postMessage({result:sim.roll(w,full)});
  });
  parentPort.postMessage({initial:first,at:sim.from});
}else if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [name,args]=process.argv.slice(2),cfg=JSON.parse(args);
  assert(/^[a-zA-Z0-9-]+$/.test(name));
  if(cfg.source){
    const previous=JSON.parse(await readFile(new URL(cfg.source+'.json',home)));
    cfg.pre=previous.layers;cfg.aid=previous.aid??[];
  }
  const {threads=4,pop=18,gens=45,sigma=.53,gate=.01,range=1.24,sensor='rise'}=cfg;
  const random=rng(cfg.rng??51230),pick=a=>a[Math.floor(random()*a.length)];
  const normal=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  const queue=[],available=[],crew=[];
  const pump=()=>{while(queue.length&&available.length){
    const w=available.pop(),item=queue.shift();w.ok=item.ok;w.postMessage(item.task);
  }};
  const send=(w,full=false)=>new Promise(ok=>{queue.push({task:{w,full},ok});pump()});
  const start=Date.now();let base,from;
  for(let i=0;i<threads;i++){
    const w=new Worker(new URL(import.meta.url),workerOptions({clutch:true,cfg}));
    w.on('message',r=>{
      if(r.initial){if(!base){base=r.initial;from=r.at;console.log(encode({from:from*.02,base}))}}
      else w.ok(r.result);
      available.push(w);pump();
    });
    w.on('error',e=>{throw e});
    crew.push({w,done:new Promise(ok=>w.on('exit',ok))});
  }
  const {pre=[],...training}=cfg;
  let best,archive=new Map(),elite=[cfg.team?Array(EXTRA).fill(0):blank()];
  for(let g=1;g<=gens;g++){
    const weights=[elite[0]];
    while(weights.length<pop){
      const parent=archive.size>1&&random()<.27?pick([...archive.values()]).w:pick(elite);
      const mode=Math.floor(random()*6),block=Math.floor(random()*10);
      const sd=sigma*(.05+random()**2)*(1-.74*g/gens),p=.1+.73*random();
      const child=parent.map((x,j)=>{
        const k=Math.floor(j/(cfg.team?IN:handFeatures));
        if(mode===0&&k>3||mode===1&&k<4||mode===2&&k!==block||random()>p)return x;
        return x+normal()*sd;
      });
      weights.push(child);
    }
    const rows=(await Promise.all(weights.map(w=>send(w)))).map((r,i)=>({r,w:weights[i]}));
    for(const item of rows){
      const a=item.r,key=[a.onto.join('.'),Math.floor(a.held*3),Math.floor(a.solid*7),Math.floor(a.limbGap*4)].join('/');
      if(!archive.has(key)||archive.get(key).r.score<a.score)archive.set(key,item);
    }
    const rank=rows.sort((a,b)=>b.r.score-a.r.score);
    elite=rank.slice(0,5).map(x=>x.w);
    if(!best||best.r.score<rank[0].r.score){
      best=rank[0];
      const layers=cfg.team?pre:[...pre,{gate,sensor,range,weights:best.w}];
      const aid=[...cfg.aid??[],...(cfg.team?[{gate,weights:best.w}]:[])];
      await writeFile(new URL(name+'.json',home),JSON.stringify({name,g,from,training,layers,aid,base,best:best.r})+'\n');
    }
    console.log(encode({g,branches:g*pop,elapsed:(Date.now()-start)*.001,bins:archive.size,rank:rank[0].r}));
  }
  const replay=await send(best.w,true);
  assert.deepEqual(replay,best.r);console.log(encode({verified:true,replay}));
  for(const {w} of crew)w.postMessage(null);await Promise.all(crew.map(x=>x.done));
}
