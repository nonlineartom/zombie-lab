// Approximation stress test. Never change production solver settings.
// Timing records just drive + muscle limits + mj_step, excluding this audit.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {mj,env,world,assets,student,settings,still,verify,summary,plain,norm3,sum} from './solver-common.mjs';
const lift=JSON.parse(await readFile(new URL('../public/lift.json',import.meta.url),'utf8'));
const cases=[
 [11,42,'static',16],[17,713,'static',16],[23,42,'static',16],
 [11,972,'yard',16],[11,827,'contact',12],[23,7,'combat',20],[11,22133,'lift',12],
 [11,713,'static',16],[17,42,'static',16],[23,713,'static',16],
 [11,7,'yard',16],[11,27,'contact',12],[23,81,'combat',20],
];
function setup(n,seed,mode){
 if(mode==='lift')return new Horde(mj,assets,seed,lift);
 if(mode==='yard')return new Horde(mj,assets,seed,undefined,true,0,true,student,true,true,{autoDefense:true});
 if(mode==='contact')return new Horde(mj,assets,seed,undefined,true,0,false,undefined,false,false,{autoDefense:true});
 return world(n,seed,mode==='combat');
}
const cpu=process.threadCpuUsage??process.cpuUsage;
const detail=a=>a.length?summary(a):null;
function run([near,seed,mode,seconds],variant){
 const h=setup(near,seed,mode),{pack:p}=h,{data:d,model:m,sims}=p,s=sims[0];
 const f6=new mj.DoubleBuffer(6),mom=new mj.DoubleBuffer(m.nv),step=p.step.bind(p);
 const roots=sims.map(x=>x.rootV),orig=settings(m),opt=m.opt;
 const counts={steps:0,positiveContacts:0,bodyContacts:0,playerContacts:0,fell:0,recovered:0};
 const impulse=[],allDepth=[],bodyDepth=[],speed=[],wall=[],load=[],packed=[],later=[];
 let peakMomentum=0,first=null;
 try{
   h.reset(seed);
   if(variant==='cg12'){opt.solver=mj.mjtSolver.mjSOL_CG.value;opt.iterations=12}
   const gait=h.actors.map(v=>({x:v.x,y:v.y,fallen:false,low:0,up:0,ok:0,travel:0}));
   p.step=(x,y,cap)=>{
     const start=cpu(),t=performance.now();
     step(x,y,cap);
     const ms=performance.now()-t,used=cpu(start),dt=(used.user+used.system)/1000;
     wall.push(ms);load.push(dt);counts.steps++;
     if(d.time>=seconds-5){packed.push(dt);later.push(ms)}
     mj.mj_mulM(m,d,mom,d.qvel);
     const momentum=mom.GetView();
     for(const k of roots)peakMomentum=Math.max(peakMomentum,norm3(momentum,k));
     const cs=d.contact;
     for(let k=0;k<d.ncon;k++){
       const c=cs.get(k);
       try{
         const b1=s.geomBody[c.geom1],b2=s.geomBody[c.geom2],r1=s.bodyRoot[b1],r2=s.bodyRoot[b2];
         if(r1===r2||c.dist>0)continue;
         mj.mj_contactForce(m,d,k,f6);const force=f6.GetView()[0];
         if(force<=.001)continue;
         counts.positiveContacts++;
         allDepth.push(-c.dist);
         if(r1!==0&&r2!==0){
           counts.bodyContacts++;
           bodyDepth.push(-c.dist);impulse.push(force*orig.timestep);
           if(b1===s.playerBody||b2===s.playerBody){counts.playerContacts++;first??=d.time}
         }
       }finally{c.delete()}
     }
     cs.delete();
   };
   for(let j=0;j<seconds*50;j++){
     h.tick(mode==='static'?still:null);
     h.actors.forEach((v,i)=>{
       if(v.crawler)return;
       const g=gait[i],posture=sims[i].posture(),ds=Math.hypot(v.x-g.x,v.y-g.y);
       g.x=v.x;g.y=v.y;g.travel+=ds;speed.push(ds/.02);
       if(v.up)g.ok++;
       if(!g.fallen){
         g.low=posture.low?g.low+1:0;
         if(g.low>=5){counts.fell++;g.fallen=true;g.up=0}
       }else{
         g.up=v.up?g.up+1:0;
         if(g.up>=12){counts.recovered++;g.fallen=false;g.low=0}
       }
     });
   }
   assert.equal(counts.steps,seconds*200);
   verify(d);
   const active=gait.filter((_,i)=>!h.actors[i].crawler);
   return {near,seed,mode,seconds,variant,...counts,peakMomentum,warnings:s.warningCount(),first,
     walkMetres:summary(active.map(g=>g.travel)),speed:summary(speed),upright:summary(active.map(g=>g.ok/(seconds*50))),
     penetration:detail(bodyDepth),allPenetration:detail(allDepth),impulse:detail(impulse),totalImpulse:sum(impulse),
     reached:h.reached.size,loads:h.loads,climbs:h.climbs.length,combat:h.fight?.stats(),onPlatform:h.trial?.assisted,
     cpu:summary(load),wall:summary(wall),last5cpu:summary(packed),last5wall:summary(later)};
 }finally{Object.assign(opt,orig);mom.delete();f6.delete();h.dispose()}
}
for(const [i,test] of cases.slice(0,Number(process.argv[2]??cases.length)).entries()){
 const row={env};
 for(const variant of i%2?['cg12','newton']:['newton','cg12'])row[variant]=run(test,variant);
 console.log(JSON.stringify(row,plain));
}
