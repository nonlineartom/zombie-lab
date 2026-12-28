// Branching pressure curriculum. Each worker freezes a bank of naturally
// reached states immediately before the first elevated foot pressure. All
// candidates use the very same policy until that observation is nonzero.
// Recheck every selected candidate in an uninterrupted trial from reset.
import {strict as assert} from 'node:assert';
import {fork} from 'node:child_process';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {assistSize,braceSize,reactionSize} from '../src/assistPolicy.ts';
import {EXTRA,IN} from '../src/loadPolicy.ts';
import {footingWeights,footingSize as offset} from '../src/footing.ts';
import {lab,rng} from './assist-lab.mjs';
import {snapshot} from './resume.mjs';
const [name,source='foot']=process.argv.slice(2),E=process.env;
const path='../evidence/assists/'+name;
const init=source==='foot'?footingWeights:source==='-'?[]:JSON.parse(await readFile(source,'utf8')).weights;
const rise=+(E.RISE??0);
// Train one extra platform response after proprioceptive elevation. The
// learned foot-pressure policy stays frozen through the entire trial.
const initial=rise?JSON.parse(await readFile('../evidence/assists/launch.json','utf8')).weights:[];
if(rise)assert.ok(init.length===assistSize&&rise>0);
const original=rise?[...initial,...Array(EXTRA).fill(0),rise]:
 [...init.slice(0,assistSize),...Array(Math.max(0,assistSize-init.length)).fill(0)].map((x,j)=>E.BARE&&j<offset?0:x);
const brace=!rise&&(!!E.BRACE||init.length===braceSize);
if(brace)original.push(...(init.length===braceSize?init.slice(assistSize):Array(braceSize-assistSize).fill(0)));
else if(E.REACTION||init.length===reactionSize)original.push(+(E.REACTION??init[assistSize]));
const seed=+(E.SEED??817),base=E.BASE??'launch',generations=+(E.GENS??75),runs=+(E.N??180),depth=+(E.DEPTH??40),stages=E.STAGES?.split(',')??['line','line','wide'],ids=E.CAST?.split(',').map(Number)??[8,4];
const workers=+(E.JOBS??4),pop=+(E.POP??21),reps=+(E.REPS??3),alpha=+(E.ALPHA??.49),scale=+(E.SCALE??.34),search=+(E.SEARCH??4);
const reaction=original.length===reactionSize;
const outreach=!!E.ARMS;
const trainFrom=rise?initial.length:brace?assistSize:offset;
const frozen=j=>j<trainFrom+(outreach?rise?6*IN:5*16:0)||j>=(rise?initial.length+EXTRA:brace?braceSize:assistSize);
const observe=(h,i)=>rise?h.pack.data.qpos[h.pack.sims[i].rootQ+2]-h.trial.rest[i]>rise:
 h.footing.activation(i,0)>.0001||h.footing.activation(i,1)>.0001;
assert.ok(workers>=1&&workers<=4);
const cap=x=>Math.min(1,Math.max(0,x));
function saveStart(h){
  const restore=snapshot(h),random=h.random,urges=h.urges,nav=h.navigator,seed=h.seed;
  const walk=h.footing.walk,legs=walk.legs.flatMap(a=>a.map(l=>[l.out,l.out.slice()]));
  const state=[h.trial.force,h.trial.core,h.trial.heights].map(a=>[a,a.slice()]);
  const sims=h.pack.sims.map(a=>[a.ctx,a.ctx.slice()]);
  const trace=walk.pressure.slice(),sense=h.footing.snapshot();
  return weights=>{
    h.random=random;h.urges=urges;h.navigator=nav;h.seed=seed;
    restore();
    h.footing.reset(rise?init:weights);
    if(rise)h.trial.weights=weights;
    h.footing.restore(sense);
    walk.pressure.set(trace);
    for(const [a,s] of legs)a.set(s);
    for(const [a,s] of sims)a.set(s);
    for(const [a,s] of state)for(let j=0;j<a.length;j++)a[j]=s[j];
  };
}
function slice(h,n){
  const {pack:p,trial:t}=h,{sims:ss,data:d}=p;
  const walkers=ss.filter(s=>!s.crawler).length;
  const active=ss.map((_,i)=>observe(h,i));
  let top=-1,work=0,integral=0,flight=0,stability=0,brake=0;
  let sustained=0,linked=0,substantial=0,amount=0,peak=0,effort=0,highest=-1,duration=0,load=0,samples=0;
  let gap=5,reach=0,hand=5,highestHand=0;
  for(let j=0;j<n;j++){
    h.tick();
    let standing=false;
    for(let i=0;i<ss.length;i++){
      const s=ss[i];if(s.crawler&&!brace)continue;
      const a=h.actors[i],x=s.rootQ,hgt=d.qpos[x+2]-t.rest[i];
      const rate=s.effort().power;peak=Math.max(peak,rate);effort+=rate;
      if(active[i]){
        work=Math.max(work,rate);
        stability+=Number(a.up)/n;
        if(reaction||outreach||brace||rise){
          let pos=0;
          for(let j=0;j<s.nAct;j++)pos+=Math.max(0,d.actuator_force[s.firstMotor+j]*(rise?d.actuator_velocity[s.firstMotor+j]:d.qvel[s.jv[j]]));
          brake=Math.max(brake,pos/s.totalMass);
        }
      }
      if(s.crawler||!a.up)continue;
      samples++;
      const range=Math.hypot(a.x-h.player.x,a.y-h.player.y);
      let bearing=0,force=0;
      for(let k=0;k<ss.length;k++)if(i!==k){
        const q=i*ss.length+k;
        if(t.core[q]>.10&&t.heights[q]>.12){
          force=Math.max(force,t.core[q]);
          bearing=Math.max(bearing,t.history.reduce((u,v)=>u+v[q],0)*.02);
        }
      }
      if(bearing<.01)continue;
      const quality=cap(bearing/.053)*cap(force/.65)*cap((hgt+.13)*3.8);
      sustained+=quality*.02;
      if(active[i]){
        integral+=quality*.02;
        if(a.supported){
          top=Math.max(top,hgt);
          flight+=cap((hgt+.06)*7)*cap(1.95-range)*.02;
        }
      }
      if(!a.supported)continue;
      linked+=.02;highest=Math.max(highest,hgt);
      amount+=Math.max(0,hgt+.035)*.02;
      if(hgt<=.085)continue;
      substantial+=.02;
      standing=true;
      load+=cap(force)*.02;
      gap=Math.min(gap,range);
      reach=Math.max(reach,(1.7-range)*hgt);
      if(outreach||brace||rise){
        // Shaping distance on the real hand capsules. The independent
        // 200 Hz strike monitor is still the sole source of success.
        const x=d.geom_xpos,r=d.geom_xmat,bottom=d.xpos[s.playerBody*3+2]+.15;
        for(const {g,l,r:radius} of t.tips[i])if(l>0)for(const sign of [-1,1]){
          const dx=x[3*g]+sign*r[9*g+2]*l-h.player.x,dy=x[3*g+1]+sign*r[9*g+5]*l-h.player.y;
          const z=x[3*g+2]+sign*r[9*g+8]*l;
          hand=Math.min(hand,Math.hypot(Math.max(0,Math.hypot(dx,dy)-.22),Math.max(0,bottom-z))-radius);
          highestHand=Math.max(highestHand,z+radius);
        }
      }
    }
    duration=standing?duration+.02:0;
  }
  assert.equal(ss[0].warningCount(),0);
  assert.ok(!d.xfrc_applied.some(x=>x)&&!d.qfrc_applied.some(x=>x));
  return {seed:h.seed,sustained,linked,substantial,amount,peak,effort:effort/(n*(brace?ss.length:walkers)),highest,duration,load,gap,reach,top,integral,work,positive:brake,flight,stability,hand,highestHand,
    up:ss.reduce((sum,s,i)=>sum+Number(!s.crawler&&h.actors[i].up),0)/walkers,standing:samples/(n*walkers),t:t.bestLift.t,height:t.bestLift.lift,on:t.bestLift.on,support:t.bestAssisted.gap,
    near:t.best.gap,tip:t.best.height,contact:!!t.strike?.part?.includes('hand')&&t.strike.force>.001,assisted:!!t.assisted&&t.assisted.i===t.strike?.i,launch:!!t.pushOff};
}
if(process.send){
 const worker=+process.argv[4],r=rng(seed+811*worker),room=await lab(),bank=[];
 const zero=outreach||brace||rise?original:original.map((x,k)=>k<offset||k>=assistSize?x:0);
 let encountered=0;
 for(let i=0;i<Math.ceil(runs/workers);i++){
  const stage=stages[Math.floor(r()*stages.length)],scene={seed:Math.floor(1e8*r()),base:rise?zero:base,stage,ids,weights:rise?init:zero};
  const h=await room.setup(scene);
  while(h.time<search&&!h.pack.sims.some((_,i)=>observe(h,i)))h.tick();
  if(h.time>=search)continue;
  encountered++;
  const start=h.time,restore=saveStart(h);
  const baseline=slice(h,depth);
  restore(zero);assert.deepEqual(slice(h,depth),baseline);
  const selected=rise?baseline.highest>.01||baseline.sustained>.025||r()<.11:
    brace?baseline.highest>-.045||baseline.sustained>.03||r()<.08:
    outreach?baseline.highest>.055||baseline.linked>.18&&r()<.28:
    baseline.linked||baseline.sustained||r()<(reaction?.38:.11);
  if(selected)bank.push({scene,h,start,restore,baseline});
 }
 assert.ok(bank.length>reps);
 for(const a of bank){a.restore(zero);assert.deepEqual(slice(a.h,depth),a.baseline)}
 process.send({encountered,bank:bank.map(a=>({...a.baseline,stage:a.scene.stage,start:a.start}))});
 process.on('message',async query=>{
  if(!query){await room.close();process.disconnect();return}
  const rows=[];
  for(const weights of query.weights)for(const j of query.ids){
    const {restore,start,h,scene}=bank[j];
    restore(weights);
    rows.push({...slice(h,depth),stage:scene.stage,start});
  }
  process.send(rows);
 });
}else{
 const r=rng(seed),norm=()=>Math.sqrt(-2*Math.log(1-r()))*Math.sin(2*Math.PI*r());
 const save=(n,x)=>writeFile(path+'/'+n+'.json',JSON.stringify(x));
 await mkdir(path,{recursive:true});
 const pool=Array.from({length:workers},(_,i)=>fork(new URL(import.meta.url),[name,source,String(i)],{serialization:'advanced'}));
 const run=(w,q)=>new Promise((resolve,reject)=>{
  const end=(code,signal)=>reject(Error('Worker stopped '+code+' '+signal));
  const err=e=>reject(e);
  w.once('error',err);w.once('exit',end);
  w.once('message',row=>{w.off('error',err);w.off('exit',end);resolve(row)});
  if(q)w.send(q);
 });
 const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
 const R=(a)=>a[Math.floor(r()*a.length)];
 let center=original.slice(),high=0,best=-10,long=0,near=5;
 const novelty=new Map();
 const key=t=>[Math.floor(t.height*12),Math.floor(t.substantial*6),Math.floor(t.support*4)].join('/');
 const reward=t=>{
  const win=t.contact?(t.assisted?20:t.launch?16:0):0;
  const bonus=t.height?.55/Math.sqrt(1+(novelty.get(key(t))??0)):0;
  const gain=cap(t.highest+.17)*3+4.25*t.height+cap(t.sustained/.36)*1.05+cap(t.amount/.06)*1.15;
  const carry=cap(t.substantial/.36)*2.15+cap(t.load/.35)*1.65+cap(t.duration/.25)*.30;
  const stretch=(t.height?cap(1.8-t.support)*1.32:0)+.17*cap(1.6-t.near);
  const cost=(1-t.up)*.75+(1-t.standing)*1.4+.033*Math.max(0,t.peak-23)+.09*Math.max(0,t.effort-7);
  if(rise){
    const extension=cap((1.35-t.hand)*.8),height=cap((t.highestHand-1.95)*.92);
    const penalty=.10*Math.max(0,t.positive-17)+.024*Math.max(0,t.peak-22);
    return win+gain*.68+carry*.52+bonus+height*4.65+extension*5.2+
      cap((.65-t.hand)*2.8)*2.2-cost*.75-penalty;
  }
  if(brace){
    const balance=cap(t.substantial/.30)+cap(t.duration/.33)+cap(t.load/.27);
    return win+gain+balance+bonus+stretch+cap((1.55-t.hand)*.8)+2.85*cap((t.height-.1)*8)
      -cost-.07*Math.max(0,t.positive-16)-.021*Math.max(0,t.work-20);
  }
  if(outreach){
    const altitude=cap(t.highestHand-1.83),extension=cap((1.30-t.hand)/1.17);
    return win+gain*.3+carry*.19+bonus*.7+3.5*altitude+4.5*extension+2.2*cap((.53-t.hand)*2.8)
      -cost-.048*Math.max(0,t.positive-17)-.023*Math.max(0,t.peak-21);
  }
  if(reaction){
    const change=cap(t.top+.19)*6.35+cap(t.integral/.14)*1.05+cap(t.flight/.10)*1.05;
    const power=.022*Math.max(0,t.work-22)+.038*Math.max(0,t.positive-17);
    return win+gain*.87+carry*.83+stretch+bonus+change+Math.min(1,t.stability)*.55+
      Number(t.height>0)*1.37+cap(t.reach*12)-cost*.45-power;
  }
  return win+gain+carry+stretch+bonus-cost;
 };
 try{
  const data=await Promise.all(pool.map(w=>run(w)));
  await save('start',{seed,base,stages,ids,runs,depth,generations,workers,pop,reps,alpha,scale,search,source,original,data,outreach,reaction,brace,rise});
  const banks=data.map(a=>({all:a.bank.map((_,j)=>j),linked:a.bank.flatMap((t,j)=>(outreach||brace||rise?t.height>.085:t.linked>=.04)?[j]:[])}));
  console.log(JSON.stringify({sizes:banks.map(b=>[b.all.length,b.linked.length])}));
  for(let g=0;g<generations;g++){
    const genomes=[center];
    const sigma=scale*(.16+.84*(1-g/generations)**.72);
    while(genomes.length<pop){
      const size=sigma*(r()<.15?2.7:.5+r()),p=.19+.81*r(),mask=r();
      const masked=j=>rise?mask<.43&&j<trainFrom+6*IN||mask>.82&&j>=trainFrom+6*IN:
        (mask<.53&&j-offset>=5*16)||(mask>.85&&j-offset<5*16);
      const step=center.map((_,j)=>frozen(j)||!outreach&&!brace&&masked(j)||r()>p?0:norm()*size);
      genomes.push(center.map((x,j)=>x+step[j]));
      if(genomes.length<pop)genomes.push(center.map((x,j)=>x-step[j]));
    }
    const cohorts=banks.map(b=>Array.from({length:reps},(_,j)=>R(j===0&&b.linked.length?b.linked:b.all)));
    const res=await Promise.all(pool.map((w,i)=>run(w,{weights:genomes,ids:cohorts[i]})));
    const rows=genomes.map((weights,j)=>{
      const rr=res.flatMap(a=>a.slice(j*reps,(j+1)*reps));
      const score=mean(rr.map(reward))-.12*mean(weights.slice(trainFrom).map(x=>x*x));
      return {score,weights,rr};
    });
    const first=rows[0];rows.sort((a,b)=>b.score-a.score);
    for(const {score,weights,rr} of rows)for(const trial of rr){
      const k=key(trial);
      if(trial.height)novelty.set(k,1+(novelty.get(k)??0));
      const obj={g,score,base,trial,weights};
      if(trial.height>high){high=trial.height;await save('high',obj)}
      if(trial.support<near){near=trial.support;await save('near',obj)}
      if(trial.substantial>long){long=trial.substantial;await save('long',obj)}
      if(trial.contact)await appendFile(path+'/hits.jsonl',JSON.stringify(obj)+'\n');
    }
    if(rows[0].score>best){best=rows[0].score;await save('best',{g,...rows[0]})}
    const n=Math.ceil(pop*.23),elites=rows.slice(0,n);
    center=center.map((x,j)=>frozen(j)?x:(1-alpha)*x+alpha*elites.reduce((s,a,k)=>s+a.weights[j]*(n-k),0)*2/(n*(n+1)));
    if((g+1)%5===0)await save('step-'+(g+1),{g,weights:center});
    await save('center',{g,weights:center});
    const line={g,base:first.score,top:rows[0].score,success:mean(res.flat().map(t=>+!!t.height)),lift:mean(res.flat().map(t=>t.height)),high,near,long,novelty:novelty.size};
    await appendFile(path+'/records.jsonl',JSON.stringify({cohorts,champ:rows[0].weights,...line})+'\n');
    console.log(JSON.stringify(line,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
  }
 }finally{await Promise.all(pool.filter(w=>w.connected).map(w=>new Promise(res=>{w.once('exit',res);w.send(null)})))}
}
