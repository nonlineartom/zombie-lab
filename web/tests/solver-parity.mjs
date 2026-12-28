// Bitwise trajectory audit of current controllers. Simulate each start twice.
// Check the real actuation, solved motion, constraint impulses and momentum at
// 200 Hz, then all policy observations and decision metadata at 50 Hz.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {Horde} from '../src/hordeWorld.ts';
import {mj,env,world,assets,student,settings,still,verify,summary,plain,norm3} from './solver-common.mjs';

const quick=process.argv.includes('quick'),single=process.argv.includes('single');
const [lift,platform,pressure]=await Promise.all(['lift','platform','pressure'].map(name=>readFile(new URL('../public/'+name+'.json',import.meta.url),'utf8').then(JSON.parse)));
const tests=quick?[[11,42,'static',3]]:single?[[11,972,'combat',8]]:[
 [11,42,'static',16],[17,713,'static',16],[23,42,'static',16],
 [11,972,'yard',16],[11,827,'contact',12],[23,7,'combat',20],[11,22133,'lift',12],[11,22133,'pressure',12],
];
const raw=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);
function setup(n,seed,mode,scheduledTouch=false){
 if(mode==='lift'||mode==='pressure')return new Horde(mj,assets,seed,mode==='lift'?lift:platform,false,0,false,undefined,false,false,{scheduledTouch,pressure:mode==='pressure'?pressure.weights:undefined});
 if(mode==='yard')return new Horde(mj,assets,seed,undefined,true,0,true,student,true,true,{autoDefense:true,scheduledTouch});
 if(mode==='contact')return new Horde(mj,assets,seed,undefined,true,0,false,undefined,false,false,{autoDefense:true,scheduledTouch});
 return world(n,seed,mode==='combat',scheduledTouch);
}
const measured=['qpos','qvel','qacc','qacc_warmstart','qfrc_constraint','efc_force','ctrl','actuator_force','actuator_velocity','xfrc_applied'];
const sim=([near,seed,mode,seconds])=>{
 const a=setup(near,seed,mode),b=setup(near,seed,mode,true),flag=mj.mjtDisableBit.mjDSBL_SENSOR.value;
 const opt=settings(b.pack.model),s=a.pack.sims[0],f6=new mj.DoubleBuffer(6);
 const record=[[],[],[],[]],mom1=new mj.DoubleBuffer(a.pack.model.nv),mom2=new mj.DoubleBuffer(b.pack.model.nv);
 const ref=a.pack.step.bind(a.pack),other=b.pack.step.bind(b.pack),dt=opt.timestep??.005;
 const loc=a.actors.map(()=>[0,0]),counts={steps:0,slots:0,sensors:0,positiveContacts:0,bodyContacts:0,playerContacts:0,fell:0,recovered:0};
 const travel=a.actors.map(()=>0),gait=a.actors.map(()=>({fallen:false,low:0,up:0,ok:0}));
 const roots=a.pack.sims.map(x=>x.rootV),depth=[],penetration=[],impulse=[],speed=[];
 let sub=0,sub2=0,peakMomentum=0;
 const momentum=(p,out)=>{mj.mj_mulM(p.model,p.data,out,p.data.qvel);return out.GetView()};
 const arrays=(p,mom,step)=>[...measured.map(k=>p.data[k]),p.model.actuator_forcerange,momentum(p,mom),...(step===3?[p.data.sensordata]:[])];
 try{
   b.reset(seed);
   b.pack.step=()=>{throw Error('interrupted step')};
   assert.throws(()=>b.tick(still),/interrupted step/);
   b.pack.step=other;
   assert.deepEqual(settings(b.pack.model),opt);
   a.reset(seed);b.reset(seed);
   a.actors.forEach((v,i)=>{loc[i]=[v.x,v.y]});
   const d=a.pack.data;
   a.pack.step=(...args)=>{
     ref(...args);
     const step=sub++%4;
     const vals=arrays(a.pack,mom1,step);
     for(let i=0;i<vals.length;i++)record[step][i]=Buffer.from(raw(vals[i]));
     const m=mom1.GetView();
     for(const k of roots)peakMomentum=Math.max(peakMomentum,norm3(m,k));
     const cs=d.contact;
     for(let k=0;k<d.ncon;k++){
       const c=cs.get(k);
       try{
         const b1=s.geomBody[c.geom1],b2=s.geomBody[c.geom2],r1=s.bodyRoot[b1],r2=s.bodyRoot[b2];
         if(r1===r2||c.dist>0)continue;
         mj.mj_contactForce(a.pack.model,d,k,f6);
         const force=f6.GetView()[0];
         if(force<=.001)continue;
         counts.positiveContacts++;
         depth.push(-c.dist);
         if(r1!==0&&r2!==0){
           counts.bodyContacts++;
           penetration.push(-c.dist);
           impulse.push(force*dt);
           if(b1===s.playerBody||b2===s.playerBody)counts.playerContacts++;
         }
       }finally{c.delete()}
     }
     cs.delete();
   };
   b.pack.step=(...args)=>{
     const step=sub2++%4;
     assert.equal(Boolean(b.pack.model.opt.disableflags&flag),step!==3);
     other(...args);
     const vals=arrays(b.pack,mom2,step);
     for(let i=0;i<vals.length;i++){
       const v=vals[i],bytes=raw(v);
       if(!record[step][i].equals(bytes))throw Error([near,seed,mode,sub2,measured[i]??i,'diverged'].join(' '));
       counts.slots+=v.length;
     }
     counts.steps++;if(step===3)counts.sensors+=b.pack.data.sensordata.length;
   };
   for(let k=0;k<seconds*50;k++){
     const manual=mode==='static'?still:null;
     a.tick(manual);b.tick(manual);
     assert.equal(sub,sub2);assert.equal(a.contacts,b.contacts);assert.equal(a.climbs.length,b.climbs.length);
     assert.deepEqual(a.fight?.stats(),b.fight?.stats());
     assert.deepEqual(a.student?.stats(),b.student?.stats());
     assert.deepEqual(a.trial?.stats(),b.trial?.stats());
     assert.equal(b.pack.model.opt.disableflags,0);
     a.actors.forEach((v,i)=>{
       if(v.crawler)return;
       const g=gait[i],pos=loc[i],p=a.pack.sims[i].posture();
       const step=Math.hypot(v.x-pos[0],v.y-pos[1]);pos[0]=v.x;pos[1]=v.y;
       travel[i]+=step;speed.push(step/.02);
       if(v.up)g.ok++;
       if(!g.fallen){
         g.low=p.low?g.low+1:0;
         if(g.low>=5){counts.fell++;g.fallen=true;g.up=0}
       }else{
         g.up=v.up?g.up+1:0;
         if(g.up>=12){counts.recovered++;g.fallen=false;g.low=0}
       }
     });
   }
   assert.equal(counts.steps,seconds*200);
   for(const h of [a,b]){
     verify(h.pack.data);assert.equal(h.pack.sims[0].warningCount(),0);
     assert.deepEqual(settings(h.pack.model),opt);
   }
   const depthStats=v=>v.length?summary(v):null;
   const active=a.actors.map((v,i)=>v.crawler?null:i).filter(v=>v!==null);
   return {near,seed,mode,seconds,...counts,peakMomentum,warnings:0,
     walkMetres:summary(active.map(i=>travel[i])),speed:summary(speed),
     upright:summary(active.map(i=>gait[i].ok/(seconds*50))),
     penetration:depthStats(penetration),allPenetration:depthStats(depth),impulse:depthStats(impulse),
     reached:a.reached.size,loads:a.loads,climbs:a.climbs.length,combat:a.fight?.stats(),onPlatform:a.trial?.assisted};
 }finally{mom1.delete();mom2.delete();f6.delete();a.dispose();b.dispose()}
};
for(const task of tests)console.log(JSON.stringify(sim(task),plain));
