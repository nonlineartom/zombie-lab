// Paired wall/CPU timing. Two worlds play the same input and exchange order
// every 10 ticks. Compare CPU within short windows to suppress host drift.
import {strict as assert} from 'node:assert';
import {env,world,settings,still,plain} from './solver-common.mjs';
const [sizes='11,17,23',seeds='42,713,27,81',seconds='16']=process.argv.slice(2);
const blocks=Math.round(+seconds*5),cpu=process.threadCpuUsage??process.cpuUsage;
const bytes=v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength);
function build(n,scheduledTouch) {
 const h=world(n,42,false,scheduledTouch),p=h.pack;
 return {
   h,p,
   reset(seed){h.reset(seed)},
   dispose(){h.dispose()},
   measure(){
     const frame=[],contacts=[];
     const starting=cpu(),start=performance.now();
     for(let i=0;i<10;i++){
       const t=performance.now();
       h.tick(still);
       frame.push(performance.now()-t);
       contacts.push(p.data.ncon);
     }
     const elapsed=performance.now()-start,used=cpu(starting);
     return {cpu:(used.user+used.system)/1e4,wall:elapsed/10,frame,contacts};
   }
 };
}
for(const n of sizes.split(',').map(Number)){
 const pair=[build(n,false),build(n,true)],initial=settings(pair[0].p.model);
 try{
   for(let k=0;k<2;k++){
     pair.forEach(w=>w.reset(-1));
     for(let j=0;j<10;j++)pair.forEach(w=>w.measure());
   }
   for(const [j,seed] of seeds.split(',').map(Number).entries()){
     const [a,b]=pair;
     a.reset(seed);b.reset(seed);
     const rows=[];
     for(let i=0;i<blocks;i++){
       const first=(i+j)%2===0;
       let ref,fast;
       if(first){ref=a.measure();fast=b.measure()}
       else{fast=b.measure();ref=a.measure()}
       for(const k of ['qpos','qvel','sensordata','qacc_warmstart','ctrl']){
         assert.ok(bytes(a.p.data[k]).equals(bytes(b.p.data[k])),[n,seed,i,k].join('/'));
       }
       assert.deepEqual(ref.contacts,fast.contacts);
       delete fast.contacts;
       for(const w of pair){
         assert.deepEqual(settings(w.p.model),initial);
         assert.equal(w.p.sims[0].warningCount(),0);
       }
       rows.push({i,first,phase:i<10?'approach':i>=blocks-25?'jam':'turn',ref,fast});
     }
     console.log(JSON.stringify({n,seed,env,initial,method:'scheduledTouch',rows},plain));
   }
 }finally{pair.forEach(w=>w.dispose())}
}
