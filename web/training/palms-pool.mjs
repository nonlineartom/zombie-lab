import {fork} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
export const rand=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
export const root=new URL('../../evidence/palms/',import.meta.url);
export const read=async name=>JSON.parse(await readFile(new URL(name+'.json',root),'utf8'));
export const save=async (name,d)=>writeFile(new URL(name+'.json',root),JSON.stringify(d));
export function pool(n=2){
 if(!Number.isInteger(n)||n>4||n<1)throw Error('Use 1-4 workers');
 const workers=Array.from({length:n},()=>fork(new URL(import.meta.url),[],{serialization:'advanced'}));
 return {
   async run(jobs){
     const rows=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
       const died=(code,signal)=>reject(Error('Worker failure '+code+' '+signal));
       w.once('exit',died);
       w.once('message',data=>{w.off('exit',died);resolve(data)});
       w.send(jobs.filter((_,k)=>k%n===i));
     })));
     return jobs.map((_,k)=>rows[k%n][Math.floor(k/n)]);
   },
   close:()=>Promise.all(workers.filter(w=>w.connected).map(w=>new Promise(done=>{w.once('exit',done);w.send(null)})))
 };
}
if(process.send&&process.argv[1]?.endsWith('palms-pool.mjs')){
 const {palmsLab}=await import('./palms-lab.mjs');
 const worlds=new Map();
 const branches=new WeakMap(),routeIds=new WeakMap();
 process.on('message',async tasks=>{
   if(!tasks){for(const lab of worlds.values())lab.dispose();process.disconnect();return}
   const runs=[];
   for(const cfg of tasks){
     const {id=5,grade='rough',scale=1,width=4.6,lip=0,rocks}=cfg,key=JSON.stringify({id,grade,scale,width,lip,rocks});
     if(!worlds.has(key)){
       if(worlds.size>=8){const first=worlds.keys().next().value;worlds.get(first).dispose();worlds.delete(first)}
       worlds.set(key,await palmsLab({id,grade,scale,width,lip,rocks}));
     }
     const lab=worlds.get(key);
     if(cfg.branch){
       const remove=cfg.branch==='flank'?'flank':'push';
       const {[remove]:candidate,route,...base}=cfg;
       if(route&&!routeIds.has(route))routeIds.set(route,JSON.stringify(route));
       const routeId=route&&routeIds.get(route);
       const signature=JSON.stringify(base);
       let b=branches.get(lab);
       if(!b||b.signature!==signature||routeId!==b.routeId){
         b={signature,routeId,run:lab.branch(cfg,cfg.seconds)};
         branches.set(lab,b);
       }
       runs.push(b.run(candidate,cfg.quick));
     }else{
       branches.delete(lab);
       runs.push(lab.run(cfg,cfg.seconds,cfg.quick));
     }
   }
   process.send(runs);
 });
}
