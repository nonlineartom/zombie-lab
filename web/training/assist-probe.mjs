// A post-evaluation, single-start search. Its examples are excluded from
// generalization measurements. Only an extra native LoadPolicy is learned.
// The goal is physical hand contact while rising on another actor.
import {strict as assert} from 'node:assert';
import {fork} from 'node:child_process';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {lab,rng} from './assist-lab.mjs';
import {snapshot} from './resume.mjs';
import {EXTRA,IN,OUT} from '../src/loadPolicy.ts';

const [name='giant',aux='brace1/center',initial='launch']=process.argv.slice(2),env=process.env;
const root='../evidence/assists/',out=root+name;
const read=async key=>JSON.parse(await readFile(root+key+'.json','utf8')).weights;
const [pressure,prior]=await Promise.all([read(aux),read(initial)]);
const seed=+(env.START??89344232),gate=+(env.GATE??.065),stop=+(env.STOP??6.1),depth=+(env.DEPTH??33);
const offset=env.TAIL?prior.length-EXTRA-1:prior.length;
const init=env.TAIL?prior:[...prior,...Array(EXTRA).fill(0),env.SOCIAL?-gate:gate];
if(env.TAIL)assert.equal(Math.abs(init.at(-1)),gate);
const jobs=+(env.JOBS??4),generations=+(env.GENS??125),pop=+(env.POP??20);
assert.ok(jobs<=4&&jobs>0&&pop>=jobs&&gate>0);
const ids=Array.from({length:11},(_,i)=>i);
const scene={stage:'field',ids,weights:pressure,base:init,seed};
const elevated=(h,t)=>h.pack.sims.findIndex((s,i)=>h.pack.data.qpos[s.rootQ+2]-h.trial.rest[i]>t);
function observeLoad(h){
 const p=h.pack,{model:m,data:d,mj,sims:ss}=p,s=ss[0],n=ss.length;
 const parts=Array.from({length:m.nbody},(_,id)=>{
   const part=mj.mj_id2name(m,1,id)??'';
   return {id,i:ss.findIndex(z=>s.bodyRoot[id]===z.pelvis),leg:/foot|shin|thigh|pelvis/.test(part),solid:/head|pelvis|chest|upper_arm|thigh|shin/.test(part)};
 });
 const spans=new Int32Array(n*n),floor=new Float64Array(n),force=new Float64Array(n*n);
 const elevated=new Uint8Array(n),forward=p.step.bind(p),dt=m.opt.timestep;
 const state={longest:0,seconds:0};
 p.step=(...args)=>{
   forward(...args);
   floor.fill(0);force.fill(0);
   for(let i=0;i<n;i++){
     const z=ss[i];
     elevated[i]=Number(!z.crawler&&d.qpos[z.rootQ+2]-h.trial.rest[i]>.085&&z.posture().up);
   }
   if(!elevated.some(x=>x)){spans.fill(0);return}
   const contacts=d.contact;
   for(let j=0;j<d.ncon;j++){
     const c=contacts.get(j);
     try{
       if(c.dist>0)continue;
       const a=parts[s.geomBody[c.geom1]],b=parts[s.geomBody[c.geom2]];
       if(a.i===b.i||!elevated[a.i]&&!elevated[b.i])continue;
       const r=c.frame;
       mj.mj_contactForce(m,d,j,h.f6);
       const f=h.f6.GetView(),up=r[2]*f[0]+r[5]*f[1]+r[8]*f[2];
       if(a.i<0||b.i<0){
         const actor=a.i<0?b:a,world=a.i<0?a:b;
         if(world.id!==s.playerBody)floor[actor.i]+=Math.max(0,a.i<0?up:-up);
       }else if(c.pos[2]>.12&&Math.abs(r[2])>.35){
         const upper=r[2]>0?b:a,base=r[2]>0?a:b;
         if(upper.leg&&base.solid)force[upper.i*n+base.i]+=Math.max(0,r[2]>0?up:-up);
       }
     }finally{c.delete()}
   }
   contacts.delete();
   let held=false;
   for(let i=0;i<n;i++){
     const weight=ss[i].totalMass*9.81,ok=elevated[i]&&floor[i]<.08*weight;
     for(let j=i*n;j<i*n+n;j++){
       if(ok&&force[j]>.10*weight){held=true;state.longest=Math.max(state.longest,++spans[j]*dt)}
       else spans[j]=0;
     }
   }
   if(held)state.seconds+=dt;
 };
 h.observedLoad={state,reset(){spans.fill(0);state.longest=state.seconds=0}};
}
function save(h){
  const base=snapshot(h),f=h.footing,t=h.trial,record=f.snapshot();
  const buffers=[f.walk.pressure,...f.walk.legs.flatMap(a=>a.map(l=>l.out)),...h.pack.sims.map(s=>s.ctx),
    t.force,t.core,t.heights,t.hitForce,t.cx,t.cy].filter(Boolean).map(a=>[a,a.slice()]);
  return w=>{
    base();f.reset(pressure);f.restore(record);t.weights=w;
    for(const [a,b] of buffers)if(a.set)a.set(b);else for(let i=0;i<a.length;i++)a[i]=b[i];
  };
}
function play(h,steps){
 const {trial:t,pack:p}=h,{sims:ss,data:d}=p;
 h.observedLoad?.reset();
 const memory=ss.map(()=>null);
 let upGap=4,carryGap=4,either=4,hold=0,high=0,peak=0,at=0,who=-1,hand=0,maxLift=0,power=0,energy=0,samples=0;
 for(let n=0;n<steps;n++){
   h.tick();
   const xyz=d.geom_xpos,rot=d.geom_xmat,bottom=d.xpos[ss[0].playerBody*3+2]+.15;
   for(let i=0;i<ss.length;i++){
     const a=h.actors[i],s=ss[i];
     if(s.crawler)continue;
     const z=d.qpos[s.rootQ+2]-t.rest[i];
     const loaded=a.up&&a.supported&&z>.085;
     if(loaded){
       memory[i]={t:h.time,z};hold+=.02;high=Math.max(high,z);
     }
     const recent=memory[i]&&h.time-memory[i].t<=.200001&&z>=memory[i].z;
     if(z>gate||recent){
       let positive=0;
       for(let k=0;k<s.nAct;k++)positive+=Math.max(0,d.actuator_force[s.firstMotor+k]*d.actuator_velocity[s.firstMotor+k]);
       positive/=s.totalMass;
       peak=Math.max(peak,positive);power=Math.max(power,s.effort().power);
       energy+=positive;samples++;
     }
     if(!recent&&!loaded&&z<gate)continue;
     let gap=5,top=0;
     for(const {g,l,r} of t.tips[i])if(l>0)for(const sign of [-1,1]){
       const dx=xyz[3*g]+sign*rot[9*g+2]*l-h.player.x,dy=xyz[3*g+1]+sign*rot[9*g+5]*l-h.player.y;
       const hgt=xyz[3*g+2]+sign*rot[9*g+8]*l;
       gap=Math.min(gap,Math.hypot(Math.max(0,Math.hypot(dx,dy)-.22),Math.max(0,bottom-hgt))-r);
       top=Math.max(top,hgt+r);
     }
     either=Math.min(either,gap);
     if(loaded)carryGap=Math.min(carryGap,gap);
     if(!loaded&&!recent)continue;
     if(gap<upGap){at=h.time;who=i;upGap=gap}
     hand=Math.max(hand,top);
     maxLift=Math.max(maxLift,z);
   }
 }
 assert.equal(ss[0].warningCount(),0);
 assert.ok(!d.xfrc_applied.some(x=>x)&&!d.qfrc_applied.some(x=>x));
 const hit=!!t.strike?.part?.includes('hand')&&t.strike.force>.001;
 const together=hit&&t.assisted?.i===t.strike.i&&Math.abs(t.strike.t-t.assisted.t)<=.020001;
 return {upGap,carryGap,either,at,who,hand,peak,power,mean:energy/Math.max(1,samples),hold,high,maxLift,...h.observedLoad?.state,
   hit,together,launch:hit&&!!t.pushOff,strike:t.strike,lift:t.bestLift,supported:t.bestAssisted};
}
if(env.LEVELS){
 const room=await lab();
 try{
  const h=await room.setup(scene),obs=new Map(),levels=[.01,.025,.035,.045,.055,.065,.075,.085,.10,.125];
  while(h.time<stop){
   for(const threshold of levels)if(!obs.has(threshold)){
     const i=elevated(h,threshold);
     if(i>=0)obs.set(threshold,{i,t:h.time});
   }
   h.tick();
  }
  console.log(JSON.stringify({seed,aux,obs:Object.fromEntries(obs),lift:h.trial.bestLift}));
 }finally{await room.close()}
}else if(process.send){
 const room=await lab(),h=await room.setup(scene);
 while(elevated(h,gate)<0&&h.time<stop)h.tick();
 assert.ok(h.time<stop,'No activation');
 if(env.STRICT)observeLoad(h);
 const start=h.time,restore=save(h),baseline=play(h,depth);
 restore(init);assert.deepEqual(play(h,depth),baseline);
 process.on('message',async query=>{
   if(!query){await room.close();process.disconnect();return}
   if(query==='ready'){process.send({start,baseline});return}
   const result=query.map(w=>{restore(w);return play(h,depth)});
   process.send(result);
 });
}else{
 const random=+(env.SEED??69271),r=rng(random),normal=()=>Math.sqrt(-2*Math.log(1-r()))*Math.sin(2*Math.PI*r());
 const write=(k,x)=>writeFile(out+'/'+k+'.json',JSON.stringify(x));
 await mkdir(out,{recursive:true});
 const team=Array.from({length:jobs},()=>fork(new URL(import.meta.url),[name,aux,initial],{serialization:'advanced'}));
 const ask=(w,q)=>new Promise((resolve,reject)=>{
   const failed=(code,signal)=>reject(Error('Worker exited '+code+' '+signal));
   w.once('exit',failed);
   w.once('message',reply=>{w.off('exit',failed);resolve(reply)});w.send(q);
 });
 const cells=new Map(),pick=a=>a[Math.floor(r()**3*a.length)];
 const cost=t=>.02*Math.max(0,t.peak-18)+.006*Math.max(0,t.power-30)+.018*Math.max(0,t.mean-8);
 const score=t=>{
   const win=t.together?25:t.launch?15:0;
   if(env.STRICT)return win+8*t.longest+1.5*t.seconds+1.3*t.high+.5*t.hand-
     1.8*Math.min(1.7,t.upGap)-.6*Math.min(1.7,t.carryGap)-cost(t);
   if(env.CARRY)return win+Math.min(.7,t.hold)*1.35+t.maxLift*3.85+t.high*3.55+
     Math.min(3.2,t.hand)*.62-4.25*Math.min(1.7,t.upGap)-.90*Math.min(1.7,t.carryGap)-cost(t);
   if(env.REACH)return win+Math.min(.6,t.hold)*.55+t.maxLift*1.8+t.high*1.5+
     Math.min(3.2,t.hand)*1.45-7.9*Math.min(1.7,t.upGap)-1.5*Math.min(1.7,t.carryGap)-cost(t);
   return win+Math.min(.6,t.hold)*.7+t.maxLift*1.8+t.high*1.7+Math.min(3.2,t.hand)*.75-
     4.75*Math.min(1.7,t.upGap)-1.65*Math.min(1.7,t.carryGap)-.65*Math.min(1.7,t.either)-cost(t);
 };
 try{
  const starts=await Promise.all(team.map(w=>ask(w,'ready')));
  starts.forEach(s=>assert.deepEqual(s,starts[0]));
  await write('run',{name,seed,gate,social:init.at(-1)<0,objective:env.STRICT?'strict':env.CARRY?'carry':env.REACH?'reach':'mixed',
    depth,stop,jobs,pop,generations,aux,initial,random,offset,...starts[0]});
  console.log(JSON.stringify(starts[0]));
  let center=init.slice(),best=-1000,near=5,lift=0,long=0;
  for(let g=0;g<generations;g++){
    const bank=Array.from(cells.values()).sort((a,b)=>b.score-a.score).slice(0,18);
    const genomes=[center];
    while(genomes.length<pop){
      const parent=bank.length&&r()<.78?pick(bank).weights:center,child=parent.slice();
      const mask=r(),scale=(env.TAIL?.28:.8)*(r()**2+.018)*(.36+.64*(1-g/generations)),p=.07+r()*.84;
      for(let j=0;j<OUT;j++){
        if(mask<.22&&j<6||mask>.81&&j>=6)continue;
        for(let k=0;k<IN;k++)if(r()<p)child[offset+j*IN+k]+=scale*normal();
      }
      genomes.push(child);
    }
    const chunks=await Promise.all(team.map((w,k)=>ask(w,genomes.filter((_,j)=>j%jobs===k))));
    const ranked=genomes.map((weights,j)=>{
      const trial=chunks[j%jobs][Math.floor(j/jobs)];
      return {g,weights,trial,score:score(trial)};
    }).sort((a,b)=>b.score-a.score);
    for(const x of ranked){
      const t=x.trial,key=[t.who,Math.floor(20*t.upGap),Math.floor(20*t.maxLift),Math.floor(7*t.at),Math.floor(8*t.hold)].join('/');
      if(!cells.has(key)||cells.get(key).score<x.score)cells.set(key,x);
      if(x.score>best){best=x.score;await write('best',x)}
      if(t.upGap<near){near=t.upGap;await write('near',x)}
      if(t.maxLift>lift){lift=t.maxLift;await write('high',x)}
      const duration=env.STRICT?t.longest:t.hold;
      if(duration>long){long=duration;await write('long',x)}
      if(t.hit&&(t.together||t.launch))await appendFile(out+'/hits.jsonl',JSON.stringify(x)+'\n');
    }
    const top=ranked.slice(0,4);
    center=center.map((x,j)=>j<offset||j>=offset+EXTRA?x:top.reduce((s,a,k)=>s+(4-k)*a.weights[j],0)/10);
    console.log(JSON.stringify({g,best,near,lift,long,cells:cells.size},(k,v)=>typeof v==='number'?+v.toFixed(5):v));
  }
 }finally{await Promise.all(team.filter(w=>w.connected).map(w=>new Promise(resolve=>{w.once('exit',resolve);w.send(null)})))}
}
